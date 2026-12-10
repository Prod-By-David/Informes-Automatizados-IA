#!/usr/bin/env node
// Validación ESTÁTICA de los workflows n8n generados (estructura + que el código de los nodos compila).
// No sustituye a importarlos en n8n: no comprueba parámetros internos de los nodos HTTP/Email ni credenciales.
const fs = require('fs');
const path = require('path');
const RAIZ = path.resolve(__dirname, '..');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function validar(ruta) {
  const r = [];
  const ok = (n, c, d) => r.push({ n, ok: !!c, d: d || '' });
  let wf;
  try { wf = JSON.parse(fs.readFileSync(ruta, 'utf8')); ok('JSON válido', true); } catch (e) { ok('JSON válido', false, e.message); return r; }

  const nodos = wf.nodes || [];
  const nombres = nodos.map(n => n.name);
  const ids = nodos.map(n => n.id);
  ok('Nombres de nodo únicos', new Set(nombres).size === nombres.length);
  ok('IDs de nodo únicos', new Set(ids).size === ids.length);
  const incompletos = nodos.filter(n => !n.type || typeof n.typeVersion !== 'number' || !Array.isArray(n.position) || n.parameters === undefined);
  ok('Todos los nodos con type, typeVersion, position y parameters', incompletos.length === 0, incompletos.map(n => n.name).join(', '));

  const con = wf.connections || {};
  const rotas = [];
  Object.keys(con).forEach(de => {
    if (!nombres.includes(de)) rotas.push('origen «' + de + '»');
    (con[de].main || []).forEach(sal => (sal || []).forEach(d => { if (!nombres.includes(d.node)) rotas.push('destino «' + d.node + '»'); }));
  });
  ok('Todas las conexiones apuntan a nodos existentes', rotas.length === 0, rotas.join(', '));

  const operativos = nodos.filter(n => !/stickyNote$/.test(n.type));
  const disparadores = operativos.filter(n => /Trigger$/.test(n.type));
  ok('Hay al menos un disparador', disparadores.length >= 1, disparadores.map(n => n.name).join(', '));

  const vistos = new Set();
  const cola = disparadores.map(n => n.name);
  while (cola.length) {
    const x = cola.shift();
    if (vistos.has(x)) continue;
    vistos.add(x);
    ((con[x] || {}).main || []).forEach(sal => (sal || []).forEach(d => cola.push(d.node)));
  }
  const inalcanzables = operativos.filter(n => !vistos.has(n.name)).map(n => n.name);
  ok('Todos los nodos son alcanzables desde un disparador', inalcanzables.length === 0, inalcanzables.join(', '));

  const fallos = [];
  nodos.filter(n => /\.code$/.test(n.type)).forEach(n => {
    try { new AsyncFunction('$input', '$', '$json', '$items', n.parameters.jsCode); } catch (e) { fallos.push(n.name + ': ' + e.message); }
  });
  ok('El código de todos los nodos Code compila', fallos.length === 0, fallos.join(' | '));

  const bucle = nodos.find(n => /splitInBatches$/.test(n.type));
  if (bucle) {
    const salidaLoop = ((con[bucle.name] || {}).main || [])[1] || [];
    ok('Bucle: la salida «loop» (1) está conectada', salidaLoop.length === 1, salidaLoop.map(d => d.node).join(','));
    const vuelven = nombres.filter(x => ((con[x] || {}).main || []).some(sal => (sal || []).some(d => d.node === bucle.name)));
    ok('Las ramas finales (entrega y aviso de fallo) vuelven al bucle', ['Entregar informe por email', 'Avisar al responsable'].every(x => vuelven.includes(x)), vuelven.join(', '));
    const openai = con['OpenAI: analizar y redactar'];
    ok('OpenAI y Gotenberg tienen salida de error conectada al aviso', !!(openai && openai.main[1]) && !!((con['Gotenberg: HTML a PDF'] || {}).main || [])[1]);
    const nodoOpenAI = nodos.find(n => n.name === 'OpenAI: analizar y redactar');
    ok('Nodo OpenAI: POST a api.openai.com/v1/chat/completions', nodoOpenAI && nodoOpenAI.parameters.url === 'https://api.openai.com/v1/chat/completions' && nodoOpenAI.parameters.method === 'POST', nodoOpenAI ? nodoOpenAI.parameters.url : 'sin nodo');
    ok('Nodo OpenAI: usa la credencial OpenAI existente (openAiApi)', !!(nodoOpenAI && nodoOpenAI.credentials && nodoOpenAI.credentials.openAiApi && nodoOpenAI.credentials.openAiApi.name === 'OpenAI'), JSON.stringify((nodoOpenAI && nodoOpenAI.credentials) || {}));
    ok('Nodo OpenAI: sin cabecera de autenticación manual (la pone la credencial)', !(nodoOpenAI && nodoOpenAI.parameters.sendHeaders), '');
    const emails = nodos.filter(n => n.type === 'n8n-nodes-base.emailSend');
    const esperados = /Alerta/.test(wf.name) ? 1 : 2; // 2 en el flujo principal + 1 en el de alertas
    ok('Los nodos de email usan la credencial SMTP de Brevo (BREVO HORECARENTABLE)', emails.length === esperados && emails.every(n => n.credentials && n.credentials.smtp && n.credentials.smtp.name === 'BREVO HORECARENTABLE'), emails.map(n => n.name + ' → ' + ((n.credentials || {}).smtp || {}).name).join(', '));
    const entrega = nodos.find(n => n.name === 'Entregar informe por email');
    ok('El email de entrega adjunta el PDF (attachments es parámetro de primer nivel)', entrega && entrega.parameters.attachments === 'pdf', entrega ? JSON.stringify(entrega.parameters.options) : 'sin nodo');
    const peticion = nodos.find(n => n.name === 'Preparar petición a OpenAI');
    ok('La petición usa el formato de OpenAI (messages + response_format json_object)', !!(peticion && /response_format/.test(peticion.parameters.jsCode) && /role: 'system'/.test(peticion.parameters.jsCode)));
  }

  const cred = {};
  nodos.forEach(n => Object.keys(n.credentials || {}).forEach(t => { cred[t + ' → «' + n.credentials[t].name + '»'] = true; }));
  r.push({ n: 'Credenciales que debes crear/seleccionar tras importar', ok: true, d: Object.keys(cred).join(' · ') || 'ninguna' });
  return r;
}

if (require.main === module) {
  let todo = true;
  ['n8n/workflow-informes-ia.json', 'n8n/workflow-alertas-error.json'].forEach(f => {
    console.log('\n' + f);
    validar(path.join(RAIZ, f)).forEach(x => { todo = todo && x.ok; console.log('  ' + (x.ok ? '✓' : '✗') + ' ' + x.n + (x.d ? ' — ' + x.d : '')); });
  });
  process.exit(todo ? 0 : 1);
}
module.exports = { validar };
