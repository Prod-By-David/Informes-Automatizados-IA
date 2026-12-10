#!/usr/bin/env node
// Genera los informes PDF de los clientes de ejemplo con las MISMAS librerías que usa el flujo n8n.
//   node scripts/generar_pdfs.js                      -> usa los análisis de muestra (src/analisis_ejemplo)
//   OPENAI_API_KEY=sk-... node scripts/generar_pdfs.js --api   -> llama a OpenAI de verdad
//   --fuente-reserva   renderiza con Liberation Sans (simula el contenedor de Gotenberg sin Inter)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const RAIZ = path.resolve(__dirname, '..');
const { calcularDatos, controlesCoherencia } = require(path.join(RAIZ, 'src/lib_calculo.js'));
const { construirPeticion } = require(path.join(RAIZ, 'src/lib_prompt.js'));
const { extraerJSON, validarAnalisis } = require(path.join(RAIZ, 'src/lib_validar.js'));
const { renderInforme } = require(path.join(RAIZ, 'src/lib_render.js'));

const args = process.argv.slice(2);
const usarApi = args.includes('--api');
const fuenteReserva = args.includes('--fuente-reserva');
const salida = path.join(RAIZ, 'salida', fuenteReserva ? 'pdf_fuente_reserva' : 'pdf');

const config = JSON.parse(fs.readFileSync(path.join(RAIZ, 'src/datos/config.json'), 'utf8'));
const clientes = JSON.parse(fs.readFileSync(path.join(RAIZ, 'src/datos/clientes.json'), 'utf8'));

async function llamarOpenAI(peticion) {
  const clave = process.env.OPENAI_API_KEY;
  if (!clave) throw new Error('Falta OPENAI_API_KEY para usar --api.');
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + clave, 'content-type': 'application/json' },
    body: JSON.stringify(peticion)
  });
  const j = await r.json();
  if (!r.ok) throw new Error('API OpenAI ' + r.status + ': ' + JSON.stringify(j));
  const c = (j.choices || [])[0];
  if (!c || !c.message || typeof c.message.content !== 'string') throw new Error('Respuesta de OpenAI sin contenido: ' + JSON.stringify(j));
  return c.message.content;
}

(async () => {
  fs.mkdirSync(salida, { recursive: true });
  const navegador = await chromium.launch();
  const resumen = [];

  for (const c of clientes.filter(x => x.activo !== false)) {
    const t0 = Date.now();
    const datos = calcularDatos(c.datos);
    const avisosDatos = controlesCoherencia(datos);
    let origen = 'muestra';
    let texto;
    if (usarApi) {
      texto = await llamarOpenAI(construirPeticion(config, c, datos, avisosDatos));
      origen = 'api';
    } else {
      texto = fs.readFileSync(path.join(RAIZ, 'src/analisis_ejemplo', c.id + '.json'), 'utf8');
    }
    const analisis = extraerJSON(texto);
    const val = validarAnalisis(analisis, datos);
    if (!val.ok) {
      console.error('✗ ' + c.nombre + ': análisis inválido\n  - ' + val.errores.join('\n  - '));
      resumen.push({ cliente: c.id, ok: false, errores: val.errores });
      continue;
    }
    const opciones = fuenteReserva ? { fuente: "'Liberation Sans',Arial,sans-serif" } : {};
    const html = renderInforme({ agencia: config.agencia, cliente: c, datos, analisis }, opciones);
    const base = 'Informe_' + c.id + '_2026-11';
    fs.writeFileSync(path.join(salida, base + '.html'), html);

    const pagina = await navegador.newPage();
    await pagina.setContent(html, { waitUntil: 'load' });
    await pagina.pdf({ path: path.join(salida, base + '.pdf'), preferCSSPageSize: true, printBackground: true });
    await pagina.close();

    resumen.push({ cliente: c.id, ok: true, origen, avisos_datos: avisosDatos, avisos_ia: val.avisos, notas: val.notas, ms: Date.now() - t0 });
    console.log('✓ ' + c.nombre + ' [' + origen + '] → ' + base + '.pdf' +
      (avisosDatos.length ? '\n   avisos de datos: ' + avisosDatos.join(' | ') : '') +
      (val.avisos.length ? '\n   avisos de IA: ' + val.avisos.join(' | ') : ''));
  }
  await navegador.close();
  fs.writeFileSync(path.join(salida, 'resumen.json'), JSON.stringify(resumen, null, 2));
})().catch(e => { console.error(e); process.exit(1); });
