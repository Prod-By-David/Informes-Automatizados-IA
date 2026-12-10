#!/usr/bin/env node
// Comprobaciones automáticas sobre los PDF generados (Fase 4).
//   node scripts/validar_pdfs.js [carpeta]   (por defecto salida/pdf)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const RAIZ = path.resolve(__dirname, '..');
const { calcularDatos } = require(path.join(RAIZ, 'src/lib_calculo.js'));

const norm = t => String(t).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

function validarPdf(rutaPdf, cliente, analisis) {
  const checks = [];
  const add = (nombre, ok, detalle) => checks.push({ nombre, ok: !!ok, detalle: detalle || '' });

  const info = execFileSync('pdfinfo', [rutaPdf]).toString();
  const paginas = parseInt((info.match(/Pages:\s+(\d+)/) || [])[1], 10);
  const kb = Math.round(fs.statSync(rutaPdf).size / 1024);
  add('Entre 2 y 4 páginas A4', paginas >= 2 && paginas <= 4 && /A4/.test(info), paginas + ' páginas · ' + ((info.match(/Page size:\s+(.*)/) || [])[1] || ''));
  add('Tamaño < 600 KB', kb < 600, kb + ' KB');

  const fuentes = execFileSync('pdffonts', [rutaPdf]).toString().split('\n').slice(2).filter(l => l.trim());
  // Columnas de pdffonts: name type encoding emb sub uni object-ID → "emb" es la primera de las tres yes/no finales.
  const sinIncrustar = fuentes.filter(l => {
    const m = l.match(/\s(yes|no)\s+(yes|no)\s+(yes|no)\s+\d+\s+\d+\s*$/);
    return !m || m[1] !== 'yes';
  });
  add('Fuentes incrustadas', fuentes.length > 0 && sinIncrustar.length === 0,
    sinIncrustar.length ? 'NO incrustadas: ' + sinIncrustar.map(l => l.split(/\s+/)[0]).join(', ') : fuentes.length + ' fuentes');

  const texto = norm(execFileSync('pdftotext', ['-layout', rutaPdf, '-']).toString());
  const pies = (texto.match(/Análisis redactado con IA/g) || []).length;
  add('Pie legal en todas las páginas', pies === paginas, pies + ' pies / ' + paginas + ' páginas');
  const datos = calcularDatos(cliente.datos);

  add('Nombre del cliente y periodo', texto.includes(norm(cliente.nombre)) && texto.includes(datos.periodo.etiqueta));
  add('Titular del análisis', texto.includes(norm(analisis.titular)));
  const faltanKpi = datos.kpis.filter(k => !texto.includes(norm(k.nombre)) || !texto.includes(norm(k.valor_txt)));
  add('Todos los KPI (nombre y valor)', faltanKpi.length === 0, faltanKpi.map(k => k.nombre).join(', '));
  const faltanH = analisis.hallazgos.filter(h => !texto.includes(norm(h.titulo)));
  add('Hallazgos presentes', faltanH.length === 0, faltanH.map(h => h.titulo).join(' | '));
  const faltanR = analisis.recomendaciones.filter(r => !texto.includes(norm(r.accion)));
  add('Recomendaciones presentes', faltanR.length === 0, faltanR.map(r => r.accion).join(' | '));
  const basura = (texto.match(/undefined|\bNaN\b|\[object|\bnull\b|\{\{|\}\}/g) || []);
  add('Sin marcadores rotos (undefined, NaN, null…)', basura.length === 0, basura.join(', '));
  if (cliente.demo) add('Marca «DATOS DE EJEMPLO»', /DATOS DE EJEMPLO/.test(texto));
  return { fichero: path.basename(rutaPdf), ok: checks.every(c => c.ok), checks };
}

module.exports = { validarPdf };

if (require.main === module) {
  const carpeta = path.resolve(process.argv[2] || path.join(RAIZ, 'salida/pdf'));
  const clientes = JSON.parse(fs.readFileSync(path.join(RAIZ, 'src/datos/clientes.json'), 'utf8'));
  let todoOk = true;
  clientes.forEach(c => {
    const pdf = fs.readdirSync(carpeta).find(f => f.startsWith('Informe_' + c.id) && f.endsWith('.pdf'));
    if (!pdf) { console.log('✗ ' + c.id + ': no hay PDF en ' + carpeta); todoOk = false; return; }
    const analisis = JSON.parse(fs.readFileSync(path.join(RAIZ, 'src/analisis_ejemplo', c.id + '.json'), 'utf8'));
    const r = validarPdf(path.join(carpeta, pdf), c, analisis);
    todoOk = todoOk && r.ok;
    console.log((r.ok ? '✓ ' : '✗ ') + r.fichero);
    r.checks.forEach(k => console.log('    ' + (k.ok ? '✓' : '✗') + ' ' + k.nombre + (k.detalle ? ' — ' + k.detalle : '')));
  });
  process.exit(todoOk ? 0 : 1);
}
