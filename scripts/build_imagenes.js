#!/usr/bin/env node
// Genera la portada y las 4 imágenes de muestra (PNG 1600×900) a partir de los PDF reales de salida/pdf.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const RAIZ = path.resolve(__dirname, '..');
const oferta = JSON.parse(fs.readFileSync(path.join(RAIZ, 'src/datos/oferta.json'), 'utf8'));
const src = path.join(RAIZ, 'salida/img_src');
const out = path.join(RAIZ, 'salida/img');
fs.mkdirSync(src, { recursive: true });
fs.mkdirSync(out, { recursive: true });

// Rasteriza las páginas necesarias de los informes reales (150 ppp).
function pagina(id, n) {
  const base = path.join(src, id + '-p' + n);
  execFileSync('pdftoppm', ['-r', '150', '-png', '-f', String(n), '-l', String(n), '-singlefile',
    path.join(RAIZ, 'salida/pdf/Informe_' + id + '_2026-11.pdf'), base]);
  return 'file://' + base + '.png';
}
const P = {
  tienda1: pagina('tienda-cumbres', 1), tienda2: pagina('tienda-cumbres', 2), tienda3: pagina('tienda-cumbres', 3),
  sonrisa1: pagina('sonrisa-norte', 1), gestoria1: pagina('gestoria-alcazar', 1)
};

const CSS = `
*{box-sizing:border-box}html,body{margin:0;padding:0}
body{font-family:'Inter','Helvetica Neue',Arial,sans-serif;color:#191919;-webkit-font-smoothing:antialiased}
.lienzo{width:1600px;height:900px;position:relative;overflow:hidden}
.claro{background:#f5f7fa}.oscuro{background:linear-gradient(135deg,#0e3d7e 0%,#0a2c5c 100%);color:#fff}
.etq{font-size:20px;letter-spacing:.14em;text-transform:uppercase;font-weight:600}
h1{margin:0;font-weight:800;letter-spacing:-.025em;line-height:1.04}
.hoja{position:absolute;border-radius:6px;box-shadow:0 30px 70px rgba(5,20,50,.35),0 4px 14px rgba(5,20,50,.2);background:#fff}
.hoja img{display:block;width:100%;border-radius:6px}
.nota{position:absolute;left:90px;bottom:44px;font-size:19px;opacity:.7}
.lista{list-style:none;padding:0;margin:34px 0 0}
.lista li{display:flex;gap:16px;align-items:flex-start;font-size:29px;line-height:1.3;margin-bottom:22px}
.lista .v{flex:0 0 38px;height:38px;border-radius:50%;background:#e6f4e8;display:flex;align-items:center;justify-content:center;margin-top:2px}
`;
const CHECK = '<svg width="20" height="20" viewBox="0 0 12 12"><path d="M2.2 6.4 L5 9 L9.8 3.2" fill="none" stroke="#006c10" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const html = (cuerpo) => '<!doctype html><html lang="es"><head><meta charset="utf-8"><style>' + CSS + '</style></head><body>' + cuerpo + '</body></html>';
const li = t => '<li><span class="v">' + CHECK + '</span><span>' + t + '</span></li>';

const imagenes = {
  'portada': html(`
<div class="lienzo oscuro">
  <div style="position:absolute;left:90px;top:96px;width:760px">
    <div class="etq" style="opacity:.75">SaaS B2B · Informes recurrentes</div>
    <h1 style="font-size:92px;margin-top:26px">${oferta.producto.replace('automatizados', 'automatizados<br>')}</h1>
    <p style="font-size:34px;line-height:1.35;opacity:.9;margin:34px 0 0">Cada cliente, su informe ejecutivo en PDF.<br>Sin recopilar datos ni redactar a mano.</p>
    <div style="margin-top:52px;display:flex;align-items:center;gap:22px">
      <div style="background:#fff;color:#0e3d7e;border-radius:99px;padding:16px 34px;font-size:40px;font-weight:800">${oferta.precio_mes}&nbsp;€<span style="font-size:24px;font-weight:600">/mes</span></div>
      <div style="font-size:26px;opacity:.9;line-height:1.3">Prueba gratuita<br>de ${oferta.prueba_dias} días</div>
    </div>
  </div>
  <div class="hoja" style="left:900px;top:92px;width:470px;transform:rotate(4.5deg)"><img src="${P.tienda1}"></div>
  <div class="hoja" style="left:1040px;top:150px;width:470px;transform:rotate(-3deg)"><img src="${P.sonrisa1}"></div>
  <div class="nota">Informes de ejemplo con datos ficticios</div>
</div>`),

  'muestra-1-informe-ejecutivo': html(`
<div class="lienzo claro">
  <div style="position:absolute;left:90px;top:130px;width:760px">
    <div class="etq" style="color:#257de0">El resultado</div>
    <h1 style="font-size:70px;margin-top:20px;color:#0e3d7e">Un informe ejecutivo listo para enviar</h1>
    <ul class="lista">
      ${li('<b>Titular y resumen</b> con lo esencial del periodo')}
      ${li('<b>Indicadores clave</b> con variación y cumplimiento de objetivo')}
      ${li('<b>Valoración clara</b>: mejora, empeora o estable')}
    </ul>
  </div>
  <div class="hoja" style="left:960px;top:36px;width:610px"><img src="${P.gestoria1}"></div>
  <div class="nota" style="color:#5b6068">Informe de ejemplo con datos ficticios</div>
</div>`),

  'muestra-2-hallazgos-recomendaciones': html(`
<div class="lienzo claro">
  <div style="position:absolute;left:90px;top:200px;width:520px">
    <div class="etq" style="color:#257de0">El análisis</div>
    <h1 style="font-size:58px;margin-top:20px;color:#0e3d7e">Hallazgos claros. Recomendaciones accionables.</h1>
    <ul class="lista">
      ${li('Qué ha pasado y <b>por qué importa</b>')}
      ${li('<b>Prioridad y plazo</b> en cada recomendación')}
      ${li('Cifras <b>verificadas</b> contra los datos')}
    </ul>
  </div>
  <div class="hoja" style="left:650px;top:150px;width:435px;height:480px;overflow:hidden"><img src="${P.tienda2}"></div>
  <div class="hoja" style="left:1107px;top:150px;width:435px;height:480px;overflow:hidden"><img src="${P.tienda3}"></div>
  <div class="nota" style="color:#5b6068">Informe de ejemplo con datos ficticios</div>
</div>`),

  'muestra-3-como-funciona': (() => {
    const paso = (n, t, d, c) => `<div style="flex:1;background:#fff;border-radius:18px;padding:30px 26px;box-shadow:0 8px 30px rgba(14,61,126,.10);border-top:6px solid ${c}">
      <div style="width:46px;height:46px;border-radius:50%;background:${c};color:#fff;font-size:24px;font-weight:800;display:flex;align-items:center;justify-content:center">${n}</div>
      <div style="font-size:30px;font-weight:800;margin:20px 0 10px;color:#0e3d7e">${t}</div>
      <div style="font-size:21px;line-height:1.4;color:#4a4f57">${d}</div></div>`;
    const flecha = '<div style="flex:0 0 34px;display:flex;align-items:center;justify-content:center"><svg width="26" height="26" viewBox="0 0 26 26"><path d="M8 4 L18 13 L8 22" fill="none" stroke="#257de0" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>';
    return html(`
<div class="lienzo claro">
  <div style="position:absolute;left:90px;top:84px;right:90px">
    <div class="etq" style="color:#257de0">Cómo funciona</div>
    <h1 style="font-size:66px;margin-top:18px;color:#0e3d7e">Del dato al PDF, sin trabajo manual</h1>
  </div>
  <div style="position:absolute;left:90px;right:90px;top:300px;display:flex;align-items:stretch">
    ${paso(1, 'Datos', 'Se recogen las métricas de cada cliente: hojas de cálculo, analítica, CRM o API.', '#5b6068')}${flecha}
    ${paso(2, 'Orquestación', 'n8n lanza el proceso cada mes o cada semana, cliente a cliente.', '#257de0')}${flecha}
    ${paso(3, 'OpenAI', 'Analiza las métricas y redacta resumen, hallazgos y recomendaciones.', '#0e3d7e')}${flecha}
    ${paso(4, 'Control de calidad', 'Valida formato, cifras y coherencia antes de maquetar.', '#0aac23')}${flecha}
    ${paso(5, 'PDF listo', 'Llega a tu revisión o directamente al cliente.', '#257de0')}
  </div>
  <div style="position:absolute;left:90px;right:90px;bottom:84px;background:#e6f4e8;border-radius:16px;padding:24px 32px;font-size:25px;color:#00500b;display:flex;gap:16px;align-items:center">
    <span style="flex:0 0 34px;height:34px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center">${CHECK}</span>
    <span><b>Un fallo en un cliente no detiene a los demás</b> y el responsable recibe un aviso con el motivo.</span>
  </div>
</div>`);
  })(),

  'muestra-4-suscripcion': (() => {
    const paso = (n, t) => `<div style="display:flex;gap:18px;align-items:center;margin-bottom:22px"><div style="flex:0 0 44px;height:44px;border-radius:50%;background:rgba(255,255,255,.16);border:2px solid rgba(255,255,255,.5);font-weight:800;font-size:22px;display:flex;align-items:center;justify-content:center">${n}</div><div style="font-size:26px;line-height:1.25">${t}</div></div>`;
    return html(`
<div class="lienzo claro">
  <div style="position:absolute;left:90px;top:130px;width:690px;height:640px;background:#fff;border-radius:26px;box-shadow:0 20px 60px rgba(14,61,126,.14);padding:48px 52px">
    <div class="etq" style="color:#257de0">Suscripción mensual</div>
    <div style="font-size:112px;font-weight:800;letter-spacing:-.03em;color:#0e3d7e;margin-top:10px;line-height:1">${oferta.precio_mes}&nbsp;€<span style="font-size:36px;font-weight:600;color:#5b6068;letter-spacing:0">/mes</span></div>
    <ul class="lista" style="margin-top:34px">
      ${li('Hasta <b>' + oferta.clientes_incluidos + ' clientes</b> con informe recurrente')}
      ${li('Informes <b>' + oferta.periodicidad + '</b> en PDF')}
      ${li('Análisis, hallazgos y recomendaciones <b>redactados con IA</b>')}
      ${li('<b>Control de calidad</b> automático y modo revisión')}
    </ul>
  </div>
  <div style="position:absolute;left:840px;top:130px;width:670px;height:640px;background:linear-gradient(135deg,#0e3d7e,#0a2c5c);border-radius:26px;color:#fff;padding:48px 56px">
    <div class="etq" style="opacity:.75">Pruébalo sin riesgo</div>
    <h1 style="font-size:56px;margin:18px 0 40px">${oferta.prueba_dias} días gratis con tus clientes reales</h1>
    ${paso(1, 'Elige 1 o 2 de tus clientes')}
    ${paso(2, 'Generamos sus informes durante ' + oferta.prueba_dias + ' días')}
    ${paso(3, 'Mides el tiempo que te ahorras')}
    ${paso(4, 'Decides si activas la suscripción')}
  </div>
</div>`);
  })()
};

(async () => {
  const navegador = await chromium.launch();
  for (const nombre of Object.keys(imagenes)) {
    const f = path.join(src, nombre + '.html');
    fs.writeFileSync(f, imagenes[nombre]);
    const p = await navegador.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
    await p.goto('file://' + f, { waitUntil: 'load' });
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(out, nombre + '.png') });
    await p.close();
    console.log('✓ ' + nombre + '.png  (' + Math.round(fs.statSync(path.join(out, nombre + '.png')).size / 1024) + ' KB)');
  }
  await navegador.close();
})();
