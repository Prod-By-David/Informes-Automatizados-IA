// Simulador mínimo del entorno de n8n para ejecutar el código REAL de los nodos Code del workflow JSON.
// No sustituye a una prueba en n8n (no valida parámetros de nodos HTTP/Email ni credenciales), pero sí
// comprueba que el código incrustado se ejecuta, encadena sus datos y produce un PDF válido.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const RAIZ = path.resolve(__dirname, '..');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function cargarWorkflow(ruta) {
  return JSON.parse(fs.readFileSync(ruta || path.join(RAIZ, 'n8n/workflow-informes-ia.json'), 'utf8'));
}

async function ejecutarCode(nodo, item, contexto, todos) {
  const modoUno = nodo.parameters.mode === 'runOnceForEachItem';
  const entrada = item ? [item] : [];
  const $ = nombre => {
    const lista = contexto[nombre];
    if (!lista) throw new Error('Nodo "' + nombre + '" sin datos en este punto del flujo');
    const actual = lista[lista.length - 1];
    return { item: actual, first: () => (nombre === 'Clientes activos' ? lista[0] : actual), all: () => lista };
  };
  const $input = { item: item, first: () => item, all: () => entrada };
  const yo = { helpers: {
    prepareBinaryData: async (buf, fileName, mimeType) => ({ data: Buffer.from(buf).toString('base64'), fileName, mimeType })
  } };
  const fn = new AsyncFunction('$input', '$', '$json', '$items', nodo.parameters.jsCode);
  const res = await fn.call(yo, $input, $, item ? item.json : undefined, () => entrada);
  if (modoUno) return res;
  return res;
}

async function aPdf(navegador, itemBinarioHtml) {
  const html = Buffer.from(itemBinarioHtml.data, 'base64').toString('utf8');
  const p = await navegador.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  const buf = await p.pdf({ preferCSSPageSize: true, printBackground: true });
  await p.close();
  return buf;
}

// respuestaOpenAI(cliente, peticion) -> objeto { choices:[{message:{content}, finish_reason}], usage } o lanza error (API caída)
async function simular({ respuestaOpenAI, modificarDatos, workflow, carpetaSalida }) {
  const wf = workflow || cargarWorkflow();
  const por = nombre => wf.nodes.find(n => n.name === nombre);
  const navegador = await chromium.launch();
  const resultados = [];
  const ctx = {};

  try {
    const clientes = await ejecutarCode(por('Clientes activos'), null, ctx);
    ctx['Clientes activos'] = clientes;

    for (const cli of clientes) {
      const r = { cliente: cli.json.cliente.id, ruta: [], ok: false, aviso: null, pdf: null, email: null };
      const local = Object.assign({}, ctx);
      const paso = async (nombre, item) => {
        const out = await ejecutarCode(por(nombre), item, local);
        local[nombre] = [out];
        r.ruta.push(nombre);
        return out;
      };
      try {
        let it = await paso('Obtener datos del periodo', cli);
        if (modificarDatos) it = { json: modificarDatos(it.json) };
        local['Obtener datos del periodo'] = [it];
        const pet = await paso('Preparar petición a OpenAI', it);

        // --- Nodo HTTP de OpenAI (simulado) ---
        let resp;
        try {
          resp = await respuestaOpenAI(pet.json.cliente, pet.json.peticion);
          local['OpenAI: analizar y redactar'] = [{ json: resp }];
          r.ruta.push('OpenAI: analizar y redactar');
        } catch (e) {
          r.ruta.push('OpenAI: analizar y redactar [ERROR]');
          const fallo = await ejecutarCode(por('Preparar aviso de fallo'), { json: { error: { message: e.message } } }, local);
          r.ruta.push('Preparar aviso de fallo');
          r.aviso = fallo.json;
          resultados.push(r);
          continue;
        }

        const val = await ejecutarCode(por('Validar respuesta de OpenAI'), { json: resp }, local);
        local['Validar respuesta de OpenAI'] = [val];
        r.ruta.push('Validar respuesta de OpenAI');
        r.validacion = { ok: val.json.ok, errores: val.json.errores, avisos: val.json.avisos, notas: val.json.notas };

        if (!val.json.ok) {
          r.ruta.push('¿Respuesta válida? → NO');
          const fallo = await ejecutarCode(por('Preparar aviso de fallo'), val, local);
          r.ruta.push('Preparar aviso de fallo');
          r.aviso = fallo.json;
          resultados.push(r);
          continue;
        }
        r.ruta.push('¿Respuesta válida? → SÍ');

        const maq = await paso('Maquetar informe PDF', val);
        const pdf = await aPdf(navegador, maq.binary.html); // equivale al nodo Gotenberg
        r.ruta.push('Gotenberg: HTML a PDF (simulado con Chromium)');
        const itemPdf = { json: {}, binary: { data: { data: pdf.toString('base64'), fileName: 'index.pdf', mimeType: 'application/pdf' } } };
        const ent = await paso('Preparar entrega', itemPdf);
        r.ruta.push('Entregar informe por email (no se envía en la simulación)');
        r.email = { destinatario: ent.json.destinatario, asunto: ent.json.asunto, modo: ent.json.modo, cuerpo_html: ent.json.cuerpo_html };
        const nombre = ent.binary.pdf.fileName;
        r.pdf = { nombre, bytes: pdf.length };
        if (carpetaSalida) {
          fs.mkdirSync(carpetaSalida, { recursive: true });
          fs.writeFileSync(path.join(carpetaSalida, nombre), pdf);
          r.pdf.ruta = path.join(carpetaSalida, nombre);
        }
        r.ok = true;
      } catch (e) {
        r.error_simulador = e.message;
      }
      resultados.push(r);
    }
  } finally {
    await navegador.close();
  }
  return resultados;
}

module.exports = { simular, cargarWorkflow, RAIZ };
