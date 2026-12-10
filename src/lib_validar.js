// lib_validar.js — comprueba la respuesta de OpenAI ANTES de maquetar el PDF.
// Errores = el informe no se genera. Avisos = el informe se genera pero se avisa al responsable.

//#REQUIRES-START
const { redondear } = require('./lib_calculo.js');
//#REQUIRES-END

const TIPOS_HALLAZGO = ['positivo', 'neutro', 'alerta'];
const PRIORIDADES = ['alta', 'media', 'baja'];
const PLAZOS = ['esta semana', 'este mes', 'próximo trimestre'];

// Admite que el modelo envuelva el JSON en ```json ... ``` o añada texto alrededor.
function extraerJSON(texto) {
  if (typeof texto !== 'string' || !texto.trim()) throw new Error('La respuesta de OpenAI está vacía.');
  let t = texto.trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const i = t.indexOf('{');
  const j = t.lastIndexOf('}');
  if (i === -1 || j === -1 || j < i) throw new Error('La respuesta de OpenAI no contiene un objeto JSON.');
  try {
    return JSON.parse(t.slice(i, j + 1));
  } catch (e) {
    throw new Error('JSON inválido o truncado: ' + e.message);
  }
}

// Extrae del texto los números en formato español (1.234,5 / 12,3 / 2350).
function numerosDe(texto) {
  const res = [];
  const re = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g;
  let m;
  while ((m = re.exec(String(texto || ''))) !== null) {
    const crudo = m[0];
    const decs = crudo.indexOf(',') === -1 ? 0 : crudo.length - crudo.indexOf(',') - 1;
    res.push({ crudo, valor: parseFloat(crudo.replace(/\./g, '').replace(',', '.')), decs });
  }
  return res;
}

function numerosPermitidos(d) {
  const set = [];
  const add = n => { if (n !== null && n !== undefined && Number.isFinite(Number(n))) set.push(Math.abs(Number(n))); };
  (d.kpis || []).forEach(k => {
    [k.valor, k.anterior, k.diferencia_abs, k.variacion, k.objetivo, k.cumplimiento].forEach(add);
  });
  if (d.serie_mensual) (d.serie_mensual.valores || []).forEach(add);
  if (d.canales) {
    (d.canales.filas || []).forEach(f => {
      (d.canales.columnas || []).forEach(c => add(f[c.clave]));
      add(f.cuota);
    });
    Object.keys(d.canales.totales || {}).forEach(k => add(d.canales.totales[k]));
  }
  numerosDe(d.notas_equipo).forEach(n => add(n.valor));
  return set;
}

function esAnio(v, decs) { return decs === 0 && v >= 1990 && v <= 2100; }

function numerosNoRespaldados(texto, permitidos) {
  const raros = [];
  numerosDe(texto).forEach(n => {
    if (esAnio(n.valor, n.decs)) return;
    if (n.decs === 0 && n.valor <= 12) return; // cantidades pequeñas ("3 canales", "6 meses")
    const ok = permitidos.some(p => Math.abs(redondear(p, n.decs) - n.valor) < 1e-9);
    if (!ok) raros.push(n.crudo);
  });
  return raros;
}

function palabras(t) {
  return String(t || '').trim().split(/\s+/).filter(Boolean).length;
}

function validarAnalisis(a, d) {
  const errores = [];
  const avisos = [];
  const notas = [];

  if (!a || typeof a !== 'object' || Array.isArray(a)) {
    return { ok: false, errores: ['La respuesta no es un objeto JSON.'], avisos, notas };
  }

  const texto = (campo, min, max) => {
    const v = a[campo];
    if (typeof v !== 'string') { errores.push('Falta «' + campo + '» o no es texto.'); return; }
    if (v.trim().length < min || v.trim().length > max) {
      errores.push('«' + campo + '» debe tener entre ' + min + ' y ' + max + ' caracteres (tiene ' + v.trim().length + ').');
    }
  };
  texto('titular', 10, 110);

  if (typeof a.resumen_ejecutivo !== 'string') {
    errores.push('Falta «resumen_ejecutivo» o no es texto.');
  } else {
    const n = palabras(a.resumen_ejecutivo);
    if (n < 45 || n > 130) errores.push('«resumen_ejecutivo» debe tener entre 45 y 130 palabras (tiene ' + n + ').');
  }

  const nombresKpi = (d.kpis || []).map(k => k.nombre);

  if (!Array.isArray(a.hallazgos)) {
    errores.push('Falta «hallazgos» o no es una lista.');
  } else {
    if (a.hallazgos.length < 3 || a.hallazgos.length > 5) errores.push('«hallazgos» debe tener entre 3 y 5 elementos (tiene ' + a.hallazgos.length + ').');
    a.hallazgos.forEach((h, i) => {
      const p = 'hallazgos[' + i + ']';
      if (!h || typeof h !== 'object') { errores.push(p + ' no es un objeto.'); return; }
      if (typeof h.titulo !== 'string' || !h.titulo.trim() || h.titulo.length > 80) errores.push(p + '.titulo ausente o de más de 80 caracteres.');
      if (typeof h.detalle !== 'string' || h.detalle.length < 20 || h.detalle.length > 350) errores.push(p + '.detalle debe tener entre 20 y 350 caracteres.');
      if (TIPOS_HALLAZGO.indexOf(h.tipo) === -1) errores.push(p + '.tipo debe ser positivo, neutro o alerta.');
      if (nombresKpi.indexOf(h.metrica) === -1) errores.push(p + '.metrica «' + h.metrica + '» no coincide con ningún KPI recibido.');
    });
  }

  if (!Array.isArray(a.recomendaciones)) {
    errores.push('Falta «recomendaciones» o no es una lista.');
  } else {
    if (a.recomendaciones.length < 3 || a.recomendaciones.length > 4) errores.push('«recomendaciones» debe tener entre 3 y 4 elementos (tiene ' + a.recomendaciones.length + ').');
    a.recomendaciones.forEach((r, i) => {
      const p = 'recomendaciones[' + i + ']';
      if (!r || typeof r !== 'object') { errores.push(p + ' no es un objeto.'); return; }
      if (typeof r.accion !== 'string' || !r.accion.trim() || r.accion.length > 120) errores.push(p + '.accion ausente o de más de 120 caracteres.');
      if (typeof r.motivo !== 'string' || r.motivo.length < 20 || r.motivo.length > 350) errores.push(p + '.motivo debe tener entre 20 y 350 caracteres.');
      if (PRIORIDADES.indexOf(r.prioridad) === -1) errores.push(p + '.prioridad debe ser alta, media o baja.');
      if (PLAZOS.indexOf(r.plazo) === -1) errores.push(p + '.plazo debe ser: ' + PLAZOS.join(' | ') + '.');
    });
  }

  if (typeof a.notas_para_el_responsable !== 'string') errores.push('Falta «notas_para_el_responsable» (cadena, vacía si no hay).');
  if (typeof a.datos_suficientes !== 'boolean') errores.push('Falta «datos_suficientes» (true/false).');

  if (errores.length) return { ok: false, errores, avisos, notas };

  // ---- Comprobaciones de calidad (no bloquean; avisan al responsable) ----
  const todo = [a.titular, a.resumen_ejecutivo]
    .concat(a.hallazgos.map(h => h.titulo + ' ' + h.detalle))
    .concat(a.recomendaciones.map(r => r.accion + ' ' + r.motivo))
    .join('\n');

  // Sensible a mayúsculas a propósito: "todo" es una palabra normal en español ("sobre todo").
  if (/\b(undefined|NaN|null|TODO|XXX)\b|\{\{|\}\}/.test(todo) || /lorem ipsum/i.test(todo)) {
    errores.push('El texto contiene marcadores sin resolver (undefined, NaN, null, TODO, {{ }}).');
  }
  if ((todo.match(/\b(the|and|with|which|your)\b/gi) || []).length >= 3) {
    avisos.push('El texto parece contener inglés; revisar el idioma.');
  }

  const permitidos = numerosPermitidos(d);
  const textoCifras = [a.titular, a.resumen_ejecutivo]
    .concat(a.hallazgos.map(h => h.titulo + ' ' + h.detalle))
    .concat(a.recomendaciones.map(r => r.accion + ' ' + r.motivo))
    .join('\n');
  const raros = numerosNoRespaldados(textoCifras, permitidos);
  if (raros.length) {
    avisos.push('Cifras del texto que no aparecen en los datos de entrada (verificar): ' + Array.from(new Set(raros)).join(', ') + '.');
  }

  if (a.datos_suficientes === false) avisos.push('La IA indica que los datos son insuficientes: revisar antes de enviar.');
  if (a.notas_para_el_responsable.trim()) notas.push(a.notas_para_el_responsable.trim());

  return { ok: errores.length === 0, errores, avisos, notas };
}

//#EXPORTS
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { extraerJSON, numerosDe, numerosPermitidos, numerosNoRespaldados, validarAnalisis, TIPOS_HALLAZGO, PRIORIDADES, PLAZOS };
}
