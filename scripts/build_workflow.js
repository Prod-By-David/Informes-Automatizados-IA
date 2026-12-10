#!/usr/bin/env node
// Genera n8n/workflow-informes-ia.json a partir de las librerías de src/ (una sola fuente de verdad:
// el código que se prueba en local es el mismo que se incrusta en los nodos Code de n8n).
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const leer = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const config = JSON.parse(leer('src/datos/config.json'));
const clientes = JSON.parse(leer('src/datos/clientes.json'));

// Quita los bloques de require/exports para poder pegar la librería dentro de un nodo Code.
function lib(f) {
  return leer(f)
    .replace(/\/\/#REQUIRES-START[\s\S]*?\/\/#REQUIRES-END\n?/g, '')
    .replace(/\/\/#EXPORTS[\s\S]*$/, '')
    .trim();
}

const LIB_CALCULO = lib('src/lib_calculo.js');
const LIB_PROMPT = lib('src/lib_prompt.js');
const LIB_VALIDAR = lib('src/lib_validar.js');
const LIB_RENDER = lib('src/lib_render.js');

// ---------- Código de cada nodo ----------
const codClientes = `// ⚙️ CONFIGURACIÓN GENERAL — edita aquí (una sola vez) y añade/quita clientes en la lista.
// modo_entrega: "revision" = el PDF llega SOLO al responsable de la agencia para validarlo.
//               "cliente"  = el PDF se envía directamente al email_destino de cada cliente.
const CONFIG = ${JSON.stringify(config, null, 2)};

// 👥 CLIENTES ACTIVOS (alta de un cliente nuevo = añadir un bloque; baja = activo: false)
const CLIENTES = ${JSON.stringify(clientes.map(c => ({ id: c.id, nombre: c.nombre, sector: c.sector, demo: c.demo, activo: c.activo, email_destino: c.email_destino })), null, 2)};

// 🎯 Para lanzar UN solo cliente (p. ej. repetir un informe que falló) escribe aquí su id. Vacío = todos los activos.
const SOLO_CLIENTE = '';

return CLIENTES
  .filter(c => c.activo !== false && (!SOLO_CLIENTE || c.id === SOLO_CLIENTE))
  .map(c => ({ json: { config: CONFIG, cliente: c } }));`;

const datosPorId = {};
clientes.forEach(c => { datosPorId[c.id] = c.datos; });

const codDatos = `// 📥 CAPTURA DE DATOS DEL PERIODO (por cliente)
// En la demo los datos van incrustados (ficticios). En producción SUSTITUYE este nodo por la fuente real
// (Google Sheets, Google Analytics 4, HTTP Request a una API, CRM...) y conserva este mismo formato de salida:
//   { periodo, fuentes, kpis[], serie_mensual, canales, controles[], notas_equipo }
const DATOS_DEMO = ${JSON.stringify(datosPorId, null, 2)};

const entrada = $input.item.json;
const datos = DATOS_DEMO[entrada.cliente.id];
if (!datos) throw new Error('No hay datos para el cliente ' + entrada.cliente.id);
return { json: Object.assign({}, entrada, { datos }) };`;

const codPeticion = `${LIB_CALCULO}

${LIB_PROMPT}

// ===== Nodo: calcula variaciones, comprueba coherencia y construye la petición a OpenAI =====
const e = $input.item.json;
const datos = calcularDatos(e.datos);
const avisosDatos = controlesCoherencia(datos);
const peticion = construirPeticion(e.config, e.cliente, datos, avisosDatos);
return { json: { config: e.config, cliente: e.cliente, datos, avisosDatos, peticion } };`;

const codValidar = `${LIB_CALCULO}

${LIB_VALIDAR}

// ===== Nodo: valida la respuesta de OpenAI =====
// La API de OpenAI (Chat Completions) devuelve { choices: [{ message: { content }, finish_reason }], usage }.
// finish_reason 'length' = respuesta cortada por max_tokens; 'stop' = completa.
const ctx = $('Preparar petición a OpenAI').item.json;
const respuesta = $input.item.json;
const choice = (respuesta.choices || [])[0] || {};
const texto = choice.message && typeof choice.message.content === 'string' ? choice.message.content : '';
let analisis = null, errores = [], avisos = [], notas = [];
try {
  analisis = extraerJSON(texto);
  const v = validarAnalisis(analisis, ctx.datos);
  errores = v.errores; avisos = v.avisos; notas = v.notas;
} catch (e) {
  errores = [e.message];
}
if (choice.finish_reason === 'length') errores.push('La respuesta se cortó por límite de tokens (max_tokens).');
else if (choice.finish_reason && choice.finish_reason !== 'stop') errores.push('OpenAI detuvo la respuesta antes de terminar (finish_reason: ' + choice.finish_reason + ').');
avisos = (ctx.avisosDatos || []).concat(avisos);
return { json: { ok: errores.length === 0, errores, avisos, notas, analisis,
  cliente: ctx.cliente.nombre, uso_tokens: respuesta.usage || null } };`;

const codMaquetar = `${LIB_CALCULO}

${LIB_RENDER}

// ===== Nodo: maqueta el informe (HTML A4) y lo prepara como archivo binario para Gotenberg =====
const ctx = $('Preparar petición a OpenAI').item.json;
const v = $input.item.json;
const html = renderInforme({ agencia: ctx.config.agencia, cliente: ctx.cliente, datos: ctx.datos, analisis: v.analisis });
const periodo = ctx.datos.periodo.etiqueta;
const slug = ctx.cliente.id + '_' + periodo.toLowerCase().replace(/\\s+/g, '-');
const binario = await this.helpers.prepareBinaryData(Buffer.from(html, 'utf8'), 'index.html', 'text/html');
return {
  json: { cliente: ctx.cliente, config: ctx.config, periodo, avisos: v.avisos, notas: v.notas,
    titular: v.analisis.titular, nombre_archivo: 'Informe_' + slug + '.pdf' },
  binary: { html: binario }
};`;

const codEntrega = `// ===== Nodo: prepara el email de entrega (modo revisión o directo al cliente) =====
const esc = t => String(t == null ? '' : t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const m = $('Maquetar informe PDF').item.json;
const directo = m.config.modo_entrega === 'cliente' && m.cliente.email_destino;
const destinatario = directo ? m.cliente.email_destino : m.config.agencia.email_responsable;
const lista = arr => arr.length ? '<ul>' + arr.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '';

let cuerpo;
if (directo) {
  cuerpo = '<p>Hola,</p><p>Adjuntamos el informe de <b>' + esc(m.periodo) + '</b> de ' + esc(m.cliente.nombre) + '.</p><p><b>' + esc(m.titular) + '</b></p><p>Quedamos a tu disposición para comentarlo.</p><p>' + esc(m.config.agencia.nombre) + '</p>';
} else {
  cuerpo = '<p><b>Borrador para revisión</b> — no se ha enviado al cliente.</p><p>Informe de ' + esc(m.periodo) + ' de <b>' + esc(m.cliente.nombre) + '</b>: ' + esc(m.titular) + '</p>' +
    (m.avisos.length ? '<p><b>Avisos automáticos (revisar antes de enviar):</b></p>' + lista(m.avisos) : '<p>Sin avisos automáticos.</p>') +
    (m.notas.length ? '<p><b>Notas de la IA para el responsable:</b></p>' + lista(m.notas) : '') +
    '<p>Para enviarlo al cliente, reenvía este PDF o cambia <code>modo_entrega</code> a "cliente".</p>';
}
const asunto = (directo ? '' : '[REVISIÓN] ') + 'Informe ' + m.periodo + ' · ' + m.cliente.nombre;
const pdf = $input.item.binary.data;
pdf.fileName = m.nombre_archivo;
pdf.mimeType = 'application/pdf';
return { json: { destinatario, remitente: m.config.agencia.remitente, asunto, cuerpo_html: cuerpo, modo: directo ? 'cliente' : 'revision' },
  binary: { pdf } };`;

const codFallo = `// ===== Nodo: arma el aviso de fallo para el responsable =====
// El motivo puede venir de tres sitios: errores de validación (v.errores), el error del
// item que falla en n8n ($input.item.error, p. ej. un 401/429 de OpenAI o de Gotenberg)
// o el error en el JSON (v.error). El cliente puede ser un objeto (error de un nodo HTTP)
// o un texto (salida del nodo de validación).
const ctxPrev = $('Clientes activos').first().json;
const v = $input.item.json;
const itemError = $input.item.error;
const nombreCliente = typeof v.cliente === 'string' ? v.cliente : (v.cliente && v.cliente.nombre) || '';
const motivo = (v.errores && v.errores.length) ? v.errores
  : itemError ? [itemError.message || JSON.stringify(itemError)]
  : (v.error && (v.error.message || JSON.stringify(v.error))) ? [v.error.message || JSON.stringify(v.error)]
  : ['Error desconocido'];
const esc = t => String(t == null ? '' : t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
return { json: {
  destinatario: ctxPrev.config.agencia.email_responsable,
  remitente: ctxPrev.config.agencia.remitente,
  asunto: '⚠️ Informe NO generado' + (nombreCliente ? ' · ' + nombreCliente : ''),
  cuerpo_html: '<p>No se ha podido generar el informe' + (nombreCliente ? ' de <b>' + esc(nombreCliente) + '</b>' : '') + '.</p><ul>' + motivo.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><p>Revisa la ejecución en n8n y vuelve a lanzar el informe manualmente.</p>'
} };`;

// ---------- Nodos ----------
let n = 0;
const id = () => 'nodo-' + String(++n).padStart(2, '0');
const nodos = [];
const nodo = (nombre, tipo, version, pos, parametros, extra) => {
  const o = Object.assign({ parameters: parametros, id: id(), name: nombre, type: tipo, typeVersion: version, position: pos }, extra || {});
  nodos.push(o);
  return o;
};

const Y = 300;
nodo('Disparador mensual', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, Y - 120],
  { rule: { interval: [{ field: 'months', triggerAtDayOfMonth: 1, triggerAtHour: 8, triggerAtMinute: 0 }] } });
nodo('Lanzar informes manualmente', 'n8n-nodes-base.manualTrigger', 1, [0, Y + 80], {});
nodo('Clientes activos', 'n8n-nodes-base.code', 2, [240, Y - 20], { jsCode: codClientes });
nodo('Procesar cliente a cliente', 'n8n-nodes-base.splitInBatches', 3, [480, Y - 20], { batchSize: 1, options: {} });
nodo('Obtener datos del periodo', 'n8n-nodes-base.code', 2, [720, Y + 40], { mode: 'runOnceForEachItem', jsCode: codDatos });
nodo('Preparar petición a OpenAI', 'n8n-nodes-base.code', 2, [960, Y + 40], { mode: 'runOnceForEachItem', jsCode: codPeticion });
nodo('OpenAI: analizar y redactar', 'n8n-nodes-base.httpRequest', 4.2, [1200, Y + 40], {
  method: 'POST',
  url: 'https://api.openai.com/v1/chat/completions',
  authentication: 'predefinedCredentialType',
  nodeCredentialType: 'openAiApi',
  sendBody: true,
  specifyBody: 'json',
  jsonBody: '={{ JSON.stringify($json.peticion) }}',
  options: { timeout: 120000 }
}, {
  // La credencial OpenAI ya existe en n8n (tipo "OpenAI", API Key). n8n añade
  // automáticamente la cabecera Authorization: Bearer <clave>; no hace falta
  // ninguna cabecera manual. Al importar, selecciona tu credencial OpenAI.
  credentials: { openAiApi: { id: '', name: 'OpenAI' } },
  retryOnFail: true, maxTries: 3, waitBetweenTries: 5000, onError: 'continueErrorOutput'
});
nodo('Validar respuesta de OpenAI', 'n8n-nodes-base.code', 2, [1440, Y + 40], { mode: 'runOnceForEachItem', jsCode: codValidar });
nodo('¿Respuesta válida?', 'n8n-nodes-base.if', 2, [1680, Y + 40], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
    conditions: [{ id: 'cond-ok', leftValue: '={{ $json.ok }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and'
  },
  options: {}
});
nodo('Maquetar informe PDF', 'n8n-nodes-base.code', 2, [1920, Y - 40], { mode: 'runOnceForEachItem', jsCode: codMaquetar });
nodo('Gotenberg: HTML a PDF', 'n8n-nodes-base.httpRequest', 4.2, [2160, Y - 40], {
  method: 'POST',
  url: 'http://gotenberg:3000/forms/chromium/convert/html',
  sendBody: true,
  contentType: 'multipart-form-data',
  bodyParameters: { parameters: [
    { parameterType: 'formBinaryData', name: 'files', inputDataFieldName: 'html' },
    { name: 'preferCssPageSize', value: 'true' },
    { name: 'printBackground', value: 'true' },
    { name: 'waitDelay', value: '500ms' }
  ] },
  options: { timeout: 60000, response: { response: { responseFormat: 'file', outputPropertyName: 'data' } } }
}, { retryOnFail: true, maxTries: 2, waitBetweenTries: 3000, onError: 'continueErrorOutput' });
nodo('Preparar entrega', 'n8n-nodes-base.code', 2, [2400, Y - 40], { mode: 'runOnceForEachItem', jsCode: codEntrega });
nodo('Entregar informe por email', 'n8n-nodes-base.emailSend', 2.1, [2640, Y - 40], {
  fromEmail: '={{ $json.remitente }}',
  toEmail: '={{ $json.destinatario }}',
  subject: '={{ $json.asunto }}',
  emailFormat: 'html',
  html: '={{ $json.cuerpo_html }}',
  attachments: 'pdf',
  options: {}
}, { credentials: { smtp: { id: '', name: 'BREVO HORECARENTABLE' } } });
nodo('Preparar aviso de fallo', 'n8n-nodes-base.code', 2, [1920, Y + 220], { mode: 'runOnceForEachItem', jsCode: codFallo });
nodo('Avisar al responsable', 'n8n-nodes-base.emailSend', 2.1, [2160, Y + 220], {
  fromEmail: '={{ $json.remitente }}',
  toEmail: '={{ $json.destinatario }}',
  subject: '={{ $json.asunto }}',
  emailFormat: 'html',
  html: '={{ $json.cuerpo_html }}',
  options: {}
}, { credentials: { smtp: { id: '', name: 'BREVO HORECARENTABLE' } } });

// Notas adhesivas con instrucciones
const nota = (titulo, texto, pos, w, h, color) => nodo(titulo, 'n8n-nodes-base.stickyNote', 1, pos, { content: texto, height: h, width: w, color: color || 4 });
nota('Nota 1 · Configuración', '## ① Configuración\nEdita **Clientes activos**: datos de la agencia, `modo_entrega` y la lista de clientes.\n\nEmpieza en `revision`: los PDFs llegan solo a ti para validarlos.', [200, Y - 300], 300, 200);
nota('Nota 2 · Datos', '## ② Datos\nSustituye **Obtener datos del periodo** por tu fuente real (Google Sheets, GA4, API, CRM) manteniendo el mismo formato de salida.', [680, Y + 140], 300, 170, 5);
nota('Nota 3 · Credenciales', '## ③ Credenciales\n- **OpenAI**: credencial *OpenAI* ya creada en n8n (API Key). Selecciónala en **OpenAI: analizar y redactar**.\n- **Brevo**: credencial SMTP *BREVO HORECARENTABLE* ya creada en n8n (smtp-relay.brevo.com:587). Selecciónala en los 3 nodos de email. El remitente debe ser un remitente verificado en Brevo.\n- **Gotenberg**: contenedor `gotenberg/gotenberg:8` accesible como `http://gotenberg:3000`.', [1160, Y - 300], 360, 220, 6);

// ---------- Conexiones ----------
const con = {};
const unir = (de, a, salida) => {
  con[de] = con[de] || { main: [] };
  const i = salida || 0;
  while (con[de].main.length <= i) con[de].main.push([]);
  con[de].main[i].push({ node: a, type: 'main', index: 0 });
};
unir('Disparador mensual', 'Clientes activos');
unir('Lanzar informes manualmente', 'Clientes activos');
unir('Clientes activos', 'Procesar cliente a cliente');
unir('Procesar cliente a cliente', 'Obtener datos del periodo', 1); // salida 1 = "loop"
unir('Obtener datos del periodo', 'Preparar petición a OpenAI');
unir('Preparar petición a OpenAI', 'OpenAI: analizar y redactar');
unir('OpenAI: analizar y redactar', 'Validar respuesta de OpenAI', 0);
unir('OpenAI: analizar y redactar', 'Preparar aviso de fallo', 1); // salida de error
unir('Validar respuesta de OpenAI', '¿Respuesta válida?');
unir('¿Respuesta válida?', 'Maquetar informe PDF', 0);
unir('¿Respuesta válida?', 'Preparar aviso de fallo', 1);
unir('Maquetar informe PDF', 'Gotenberg: HTML a PDF');
unir('Gotenberg: HTML a PDF', 'Preparar entrega', 0);
unir('Gotenberg: HTML a PDF', 'Preparar aviso de fallo', 1);
unir('Preparar entrega', 'Entregar informe por email');
unir('Entregar informe por email', 'Procesar cliente a cliente');
unir('Preparar aviso de fallo', 'Avisar al responsable');
unir('Avisar al responsable', 'Procesar cliente a cliente');

const workflow = {
  name: 'Informes automatizados con IA — informe recurrente por cliente',
  nodes: nodos,
  connections: con,
  active: false,
  settings: { executionOrder: 'v1', timezone: 'Europe/Madrid' },
  pinData: {},
  meta: { templateCredsSetupCompleted: false }
};

// Workflow auxiliar: alerta de errores globales
const wfError = {
  name: 'Alerta de errores — Informes IA',
  nodes: [
    { parameters: {}, id: 'err-01', name: 'Error Trigger', type: 'n8n-nodes-base.errorTrigger', typeVersion: 1, position: [0, 0] },
    { parameters: {
        fromEmail: config.agencia.remitente,
        toEmail: config.agencia.email_responsable,
        subject: '=⚠️ Fallo en n8n: {{ $json.workflow.name }}',
        emailFormat: 'html',
        html: '=<p>El flujo <b>{{ $json.workflow.name }}</b> ha fallado en el nodo <b>{{ $json.execution.lastNodeExecuted }}</b>.</p><p>{{ $json.execution.error.message }}</p><p><a href="{{ $json.execution.url }}">Ver ejecución</a></p>',
        options: {}
      }, id: 'err-02', name: 'Avisar por email', type: 'n8n-nodes-base.emailSend', typeVersion: 2.1, position: [240, 0],
      credentials: { smtp: { id: '', name: 'BREVO HORECARENTABLE' } } }
  ],
  connections: { 'Error Trigger': { main: [[{ node: 'Avisar por email', type: 'main', index: 0 }]] } },
  active: false,
  settings: { executionOrder: 'v1', timezone: 'Europe/Madrid' },
  pinData: {}
};

fs.mkdirSync(path.join(RAIZ, 'n8n'), { recursive: true });
fs.writeFileSync(path.join(RAIZ, 'n8n/workflow-informes-ia.json'), JSON.stringify(workflow, null, 2));
fs.writeFileSync(path.join(RAIZ, 'n8n/workflow-alertas-error.json'), JSON.stringify(wfError, null, 2));
console.log('✓ n8n/workflow-informes-ia.json  (' + nodos.length + ' nodos, ' + Math.round(fs.statSync(path.join(RAIZ, 'n8n/workflow-informes-ia.json')).size / 1024) + ' KB)');
console.log('✓ n8n/workflow-alertas-error.json');
