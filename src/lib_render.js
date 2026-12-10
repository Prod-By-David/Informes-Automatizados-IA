// lib_render.js — maqueta el informe en HTML (A4) listo para convertir a PDF.
// Sin dependencias: los gráficos son SVG en línea. El mismo código se ejecuta en n8n y en local.

//#REQUIRES-START
const { fmtValor, NBSP } = require('./lib_calculo.js');
//#REQUIRES-END

const C = {
  tinta: '#191919', secundario: '#5b6068', borde: '#e3e6ea', fondo: '#f5f7fa',
  marca: '#0e3d7e', serie: '#257de0', rejilla: '#e6e9ee', eje: '#c4c9d1',
  buenoTxt: '#006c10', buenoBg: '#e6f4e8', buenoIcono: '#0aac23',
  maloTxt: '#a82224', maloBg: '#fbeaea', maloIcono: '#dc3c3d',
  neutroTxt: '#4a4f57', neutroBg: '#eceef1'
};

function esc(t) {
  return String(t === null || t === undefined ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function recortar(t, n) {
  t = String(t || '');
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
}

function pasoLimpio(max, marcas) {
  const bruto = max / marcas;
  const exp = Math.pow(10, Math.floor(Math.log10(bruto || 1)));
  const f = bruto / exp;
  const m = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return m * exp;
}

function numCorto(v) {
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(v);
}

// ---- Gráfico de línea (una serie, 6 puntos) ----
function svgLinea(serie) {
  const W = 520, H = 200, L = 44, R = 28, T = 26, B = 30;
  const v = serie.valores.map(Number);
  const maxV = Math.max.apply(null, v);
  const paso = pasoLimpio(maxV, 4);
  const tope = Math.ceil(maxV / paso) * paso || 1;
  const x = i => L + (v.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (v.length - 1));
  const y = val => T + (H - T - B) * (1 - val / tope);

  let g = '';
  for (let t = 0; t <= tope + 1e-9; t += paso) {
    g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '" stroke="' + (t === 0 ? C.eje : C.rejilla) + '" stroke-width="1"/>';
    g += '<text x="' + (L - 8) + '" y="' + (y(t) + 4) + '" text-anchor="end" font-size="10.5" fill="' + C.secundario + '">' + esc(numCorto(t)) + '</text>';
  }
  serie.etiquetas.forEach((e, i) => {
    g += '<text x="' + x(i) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="10.5" fill="' + C.secundario + '">' + esc(e) + '</text>';
  });

  const puntos = v.map((val, i) => x(i) + ',' + y(val)).join(' ');
  g += '<polyline points="' + puntos + '" fill="none" stroke="' + C.serie + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';

  const idxMax = v.indexOf(maxV);
  const etiquetar = new Set([0, v.length - 1, idxMax]);
  v.forEach((val, i) => {
    const ultimo = i === v.length - 1;
    g += '<circle cx="' + x(i) + '" cy="' + y(val) + '" r="' + (ultimo ? 5 : 4) + '" fill="' + C.serie + '" stroke="#ffffff" stroke-width="2"/>';
    if (etiquetar.has(i)) {
      g += '<text x="' + x(i) + '" y="' + (y(val) - 11) + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + C.tinta + '">' + esc(numCorto(val)) + '</text>';
    }
  });
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + esc('Evolución de ' + serie.nombre) + '">' + g + '</svg>';
}

// ---- Barras horizontales (una serie, valor al final de cada barra) ----
function svgBarras(canales) {
  const col = canales.columnas.find(c => c.clave === canales.columna_grafico) || canales.columnas[0];
  const filas = canales.filas.slice().sort((a, b) => Number(b[col.clave]) - Number(a[col.clave])).slice(0, 8);
  const W = 520, L = 150, R = 110, fila = 30, alto = 18, T = 4;
  const H = T + filas.length * fila + 4;
  const maxV = Math.max.apply(null, filas.map(f => Number(f[col.clave]))) || 1;
  const ancho = W - L - R;
  let g = '';
  filas.forEach((f, i) => {
    const yy = T + i * fila;
    const w = Math.max(3, (Number(f[col.clave]) / maxV) * ancho);
    const r = Math.min(4, w / 2);
    g += '<text x="' + (L - 10) + '" y="' + (yy + alto / 2 + 4) + '" text-anchor="end" font-size="11.5" fill="' + C.tinta + '">' + esc(recortar(f.nombre, 24)) + '</text>';
    g += '<path d="M' + L + ',' + yy + ' H' + (L + w - r) + ' Q' + (L + w) + ',' + yy + ' ' + (L + w) + ',' + (yy + r) +
         ' V' + (yy + alto - r) + ' Q' + (L + w) + ',' + (yy + alto) + ' ' + (L + w - r) + ',' + (yy + alto) +
         ' H' + L + ' Z" fill="' + C.serie + '"/>';
    g += '<text x="' + (L + w + 8) + '" y="' + (yy + alto / 2 + 4) + '" font-size="11.5" fill="' + C.tinta + '"><tspan font-weight="700">' +
         esc(fmtValor(Number(f[col.clave]), col.unidad)) + '</tspan><tspan fill="' + C.secundario + '"> · ' + esc(numCorto(f.cuota)) + NBSP + '%</tspan></text>';
  });
  g = '<line x1="' + L + '" x2="' + L + '" y1="0" y2="' + (H - 4) + '" stroke="' + C.eje + '" stroke-width="1"/>' + g;
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + esc(canales.titulo) + '">' + g + '</svg>';
}

function iconoFlecha(dir, color) {
  if (dir === 'sube') return '<svg width="9" height="9" viewBox="0 0 9 9" aria-hidden="true"><path d="M4.5 1 L8.2 7.6 H0.8 Z" fill="' + color + '"/></svg>';
  if (dir === 'baja') return '<svg width="9" height="9" viewBox="0 0 9 9" aria-hidden="true"><path d="M4.5 8 L8.2 1.4 H0.8 Z" fill="' + color + '"/></svg>';
  return '<svg width="9" height="9" viewBox="0 0 9 9" aria-hidden="true"><rect x="1" y="3.6" width="7" height="1.8" rx="0.9" fill="' + color + '"/></svg>';
}

function chipKpi(k) {
  let bg = C.neutroBg, txt = C.neutroTxt, ico = '#7a808a', etiqueta = '';
  if (k.evaluacion === 'mejora') { bg = C.buenoBg; txt = C.buenoTxt; ico = C.buenoIcono; etiqueta = 'mejora'; }
  else if (k.evaluacion === 'empeora') { bg = C.maloBg; txt = C.maloTxt; ico = C.maloIcono; etiqueta = 'empeora'; }
  else if (k.evaluacion === 'estable') { etiqueta = 'estable'; }
  const texto = k.evaluacion === 'sin_comparativa' ? 'sin comparativa' : k.variacion_txt;
  return '<span class="chip" style="background:' + bg + ';color:' + txt + '">' + iconoFlecha(k.direccion, ico) +
         '<b>' + esc(texto) + '</b>' + (etiqueta ? '<i>' + etiqueta + '</i>' : '') + '</span>';
}

function tarjetaKpi(k, comparativaCorta) {
  const obj = k.cumplimiento !== undefined
    ? '<div class="kpi-obj">Objetivo ' + esc(k.objetivo_txt) + ' · <b>' + esc(k.cumplimiento) + NBSP + '%</b> cumplido</div>'
    : '';
  const prev = k.anterior !== null
    ? '<div class="kpi-prev">' + esc(comparativaCorta) + ': ' + esc(k.anterior_txt) + '</div>'
    : '';
  return '<div class="kpi"><div class="kpi-nombre">' + esc(k.nombre) + '</div><div class="kpi-valor">' + esc(k.valor_txt) +
         '</div><div class="kpi-delta">' + chipKpi(k) + '</div>' + prev + obj + '</div>';
}

function tablaCanales(c) {
  const cab = '<th>' + esc(c.etiqueta_filas || 'Canal') + '</th>' + c.columnas.map(col => '<th class="n">' + esc(col.etiqueta) + '</th>').join('') +
              '<th class="n">% ' + esc((c.columnas.find(x => x.clave === c.columna_grafico) || {}).etiqueta || '') + '</th>';
  const filas = c.filas.map(f => '<tr><td>' + esc(f.nombre) + '</td>' +
    c.columnas.map(col => '<td class="n">' + esc(fmtValor(Number(f[col.clave]), col.unidad)) + '</td>').join('') +
    '<td class="n">' + esc(numCorto(f.cuota)) + NBSP + '%</td></tr>').join('');
  const tot = '<tr class="tot"><td>Total</td>' + c.columnas.map(col => '<td class="n">' + esc(fmtValor(c.totales[col.clave], col.unidad)) + '</td>').join('') + '<td class="n">100' + NBSP + '%</td></tr>';
  return '<table class="dato"><thead><tr>' + cab + '</tr></thead><tbody>' + filas + tot + '</tbody></table>';
}

function iconoHallazgo(tipo) {
  if (tipo === 'positivo') return '<span class="ico" style="background:' + C.buenoBg + '"><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.2 6.4 L5 9 L9.8 3.2" fill="none" stroke="' + C.buenoTxt + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
  if (tipo === 'alerta') return '<span class="ico" style="background:' + C.maloBg + '"><svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 2 V6.8" stroke="' + C.maloTxt + '" stroke-width="2" stroke-linecap="round"/><circle cx="6" cy="9.4" r="1.1" fill="' + C.maloTxt + '"/></svg></span>';
  return '<span class="ico" style="background:' + C.neutroBg + '"><svg width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="2" fill="' + C.neutroTxt + '"/></svg></span>';
}

const ETIQUETA_TIPO = { positivo: 'Positivo', alerta: 'Atención', neutro: 'Neutro' };

function renderInforme(ctx, opciones) {
  opciones = opciones || {};
  const fuente = opciones.fuente || "'Inter','Helvetica Neue',Arial,'Liberation Sans',sans-serif";
  const { agencia, cliente, datos, analisis } = ctx;
  const p = datos.periodo;
  const kpis = datos.kpis;
  const cols = kpis.length > 6 ? 4 : 3;

  const hallazgos = analisis.hallazgos.map(h =>
    '<div class="hallazgo">' + iconoHallazgo(h.tipo) + '<div><div class="h-tit">' + esc(h.titulo) +
    ' <span class="etq ' + esc(h.tipo) + '">' + ETIQUETA_TIPO[h.tipo] + '</span></div><div class="h-det">' + esc(h.detalle) +
    '</div><div class="h-met">' + esc(h.metrica) + '</div></div></div>').join('');

  const recomendaciones = analisis.recomendaciones.map((r, i) =>
    '<div class="reco"><div class="reco-n">' + (i + 1) + '</div><div class="reco-c"><div class="reco-a">' + esc(r.accion) +
    '</div><div class="reco-m">' + esc(r.motivo) + '</div><div class="reco-p"><span class="prio ' + esc(r.prioridad) + '">Prioridad ' + esc(r.prioridad) +
    '</span><span class="plazo">' + esc(r.plazo) + '</span></div></div></div>').join('');

  const fuentes = datos.fuentes ? 'Fuentes de datos: ' + esc(datos.fuentes) + '. ' : '';
  const demo = cliente.demo ? ' <b>DATOS DE EJEMPLO (ficticios).</b>' : '';
  const legal = fuentes + 'Análisis redactado con IA a partir de los datos del periodo' + (opciones.revisado ? ' y revisado por el equipo de ' + esc(agencia.nombre) : '') + '.' + demo;

  const serieHtml = datos.serie_mensual
    ? '<section class="bloque grafico"><h3>' + esc(datos.serie_mensual.nombre) + ' · últimos ' + datos.serie_mensual.valores.length + ' meses</h3><div class="graf">' + svgLinea(datos.serie_mensual) + '</div></section>'
    : '';
  const canalesHtml = datos.canales
    ? '<section class="bloque grafico"><div><h3>' + esc(datos.canales.titulo) + '</h3><div class="graf">' + svgBarras(datos.canales) + '</div></div>' + tablaCanales(datos.canales) + '</section>'
    : '';

  const css = `
@page { size: A4; margin: 13mm 15mm 13mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: ${fuente}; color: ${C.tinta}; font-size: 10.5pt; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
table.doc { width: 100%; border-collapse: collapse; }
table.doc > thead > tr > td, table.doc > tbody > tr > td, table.doc > tfoot > tr > td { padding: 0; vertical-align: top; }
.cab { display: flex; justify-content: space-between; align-items: center; font-size: 8pt; letter-spacing: .08em; text-transform: uppercase; color: ${C.secundario}; border-bottom: 1px solid ${C.borde}; padding-bottom: 5px; margin-bottom: 12px; }
.cab b { color: ${C.marca}; }
.pie { border-top: 1px solid ${C.borde}; padding-top: 6px; margin-top: 10px; font-size: 7.6pt; color: ${C.secundario}; line-height: 1.35; }
.portada { background: ${C.marca}; color: #fff; border-radius: 10px; padding: 12mm 12mm 9mm; margin-bottom: 14px; break-inside: avoid; }
.portada .ag { font-size: 8.5pt; letter-spacing: .12em; text-transform: uppercase; opacity: .8; }
.portada h1 { font-size: 23pt; line-height: 1.15; margin: 8px 0 2px; font-weight: 700; letter-spacing: -.01em; }
.portada .sub { font-size: 11pt; opacity: .88; }
.portada .per { display: inline-block; margin-top: 12px; padding: 3px 10px; border: 1px solid rgba(255,255,255,.55); border-radius: 99px; font-size: 9.5pt; }
.titular { font-size: 15pt; line-height: 1.25; font-weight: 700; margin: 4px 0 10px; color: ${C.marca}; letter-spacing: -.005em; break-inside: avoid; }
.resumen { background: ${C.fondo}; border-left: 4px solid ${C.serie}; padding: 10px 14px; border-radius: 0 6px 6px 0; margin-bottom: 16px; break-inside: avoid; }
h3 { font-size: 10pt; letter-spacing: .06em; text-transform: uppercase; color: ${C.secundario}; margin: 0 0 8px; font-weight: 700; break-after: avoid; }
.kpis { display: grid; grid-template-columns: repeat(${cols}, 1fr); gap: 8px; margin-bottom: 16px; }
.kpi { border: 1px solid ${C.borde}; border-radius: 8px; padding: 9px 11px 8px; break-inside: avoid; }
.kpi-nombre { font-size: 8.8pt; color: ${C.secundario}; min-height: 2.5em; line-height: 1.25; }
.kpi-valor { font-size: ${cols === 4 ? '17pt' : '20pt'}; font-weight: 700; letter-spacing: -.02em; line-height: 1.1; margin: 2px 0 6px; white-space: nowrap; }
.chip { display: inline-flex; align-items: center; gap: 5px; border-radius: 99px; padding: 2px 8px 2px 7px; font-size: 8.6pt; white-space: nowrap; }
.chip b { font-weight: 700; }
.chip i { font-style: normal; opacity: .85; font-size: 7.8pt; }
.kpi-prev { font-size: 8.2pt; color: ${C.secundario}; margin-top: 5px; }
.kpi-obj { font-size: 8.2pt; color: ${C.secundario}; margin-top: 2px; }
.kpi-obj b { color: ${C.tinta}; }
.bloque { margin-bottom: 16px; }
.grafico { break-inside: avoid; }
.graf { width: 100%; }
table.dato { width: 100%; border-collapse: collapse; font-size: 9pt; margin-top: 8px; }
table.dato th { text-align: left; font-weight: 600; color: ${C.secundario}; font-size: 8.3pt; border-bottom: 1px solid ${C.eje}; padding: 4px 6px; }
table.dato td { padding: 4px 6px; border-bottom: 1px solid ${C.borde}; }
table.dato tr { break-inside: avoid; }
.n { text-align: right; white-space: nowrap; }
tr.tot td { font-weight: 700; border-bottom: none; border-top: 1px solid ${C.eje}; }
.hallazgo { display: flex; gap: 10px; padding: 8px 0; border-bottom: 1px solid ${C.borde}; break-inside: avoid; }
.hallazgo:last-child { border-bottom: none; }
.ico { flex: 0 0 22px; height: 22px; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin-top: 1px; }
.h-tit { font-weight: 700; font-size: 10.5pt; }
.etq { font-size: 7.6pt; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; padding: 1px 6px; border-radius: 99px; margin-left: 4px; vertical-align: 1px; }
.etq.positivo { background: ${C.buenoBg}; color: ${C.buenoTxt}; }
.etq.alerta { background: ${C.maloBg}; color: ${C.maloTxt}; }
.etq.neutro { background: ${C.neutroBg}; color: ${C.neutroTxt}; }
.h-det { font-size: 9.8pt; margin-top: 2px; }
.h-met { font-size: 8pt; color: ${C.secundario}; margin-top: 2px; }
.reco { display: flex; gap: 11px; padding: 9px 0; border-bottom: 1px solid ${C.borde}; break-inside: avoid; }
.reco:last-child { border-bottom: none; }
.reco-n { flex: 0 0 24px; height: 24px; border-radius: 50%; background: ${C.marca}; color: #fff; font-weight: 700; font-size: 10pt; display: flex; align-items: center; justify-content: center; }
.reco-a { font-weight: 700; font-size: 10.5pt; }
.reco-m { font-size: 9.8pt; margin-top: 2px; }
.reco-p { margin-top: 5px; font-size: 8.3pt; display: flex; gap: 10px; align-items: center; color: ${C.secundario}; }
.prio { padding: 1px 8px; border-radius: 99px; font-weight: 600; border: 1px solid ${C.eje}; }
.prio.alta { background: ${C.marca}; color: #fff; border-color: ${C.marca}; }
.prio.media { background: #dce8f7; color: ${C.marca}; border-color: #dce8f7; }
.nota { font-size: 8.3pt; color: ${C.secundario}; margin: 0; break-before: avoid; break-inside: avoid; }
`;

  const cuerpo = `
  <div class="portada">
    <div class="ag">${esc(agencia.nombre)} · Informe mensual</div>
    <h1>${esc(cliente.nombre)}</h1>
    <div class="sub">${esc(cliente.sector)}</div>
    <div class="per">${esc(p.etiqueta)} · comparado con ${esc(p.comparativa)}</div>
  </div>
  <div class="titular">${esc(analisis.titular)}</div>
  <div class="resumen">${esc(analisis.resumen_ejecutivo)}</div>
  <h3>Indicadores clave</h3>
  <div class="kpis">${kpis.map(k => tarjetaKpi(k, p.comparativa_corta || p.comparativa)).join('')}</div>
  <section class="bloque"><h3>Hallazgos del periodo</h3>${hallazgos}</section>
  ${serieHtml}
  ${canalesHtml}
  <section class="bloque"><h3>Recomendaciones</h3>${recomendaciones}</section>
  <p class="nota">Variaciones calculadas frente a ${esc(p.comparativa)}. En porcentajes, la variación se expresa en puntos porcentuales (p.${NBSP}p.). «Mejora» y «empeora» indican si el cambio es favorable según el indicador${kpis.some(k => k.evaluacion === 'neutral') ? '; la inversión no se valora' : ''}.</p>`;

  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>' + esc('Informe ' + p.etiqueta + ' — ' + cliente.nombre) +
    '</title><style>' + css + '</style></head><body><table class="doc">' +
    '<thead><tr><td><div class="cab"><span><b>' + esc(cliente.nombre) + '</b></span><span>' + esc(agencia.nombre) + ' · ' + esc(p.etiqueta) + '</span></div></td></tr></thead>' +
    '<tbody><tr><td>' + cuerpo + '</td></tr></tbody>' +
    '<tfoot><tr><td><div class="pie">' + legal + '</div></td></tr></tfoot>' +
    '</table></body></html>';
}

//#EXPORTS
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { renderInforme, esc, svgLinea, svgBarras };
}
