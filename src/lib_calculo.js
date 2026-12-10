// lib_calculo.js — formato numérico (es-ES) y cálculo de variaciones.
// Las variaciones se calculan AQUÍ, en código, y se le entregan ya hechas a la IA:
// así el modelo redacta y no hace aritmética.

const NBSP = ' ';
const MINUS = '−';

function redondear(n, d) {
  const f = Math.pow(10, d);
  return Math.round((n + Number.EPSILON) * f) / f;
}

// 'de-DE' agrupa siempre los miles con punto (es-ES no agrupa los de 4 cifras).
function nf(valor, min, max) {
  return new Intl.NumberFormat('de-DE', { minimumFractionDigits: min, maximumFractionDigits: max }).format(valor);
}

function signoTxt(n) {
  return n > 0 ? '+' : (n < 0 ? MINUS : '');
}

// unidades: num | eur | pct | h | nota | x
function fmtValor(v, unidad) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  v = Number(v);
  const ent = Number.isInteger(v);
  switch (unidad) {
    case 'eur':  return nf(v, ent ? 0 : 2, 2) + NBSP + '€';
    case 'pct':  return nf(v, 0, 2) + NBSP + '%';
    case 'h':    return nf(v, 0, 1) + NBSP + 'h';
    case 'nota': return nf(v, 0, 1) + NBSP + '/' + NBSP + '5';
    case 'x':    return nf(v, 0, 2) + NBSP + '×';
    default:     return nf(v, 0, ent ? 0 : 2);
  }
}

function calcularKpi(k) {
  const v = Number(k.valor);
  const a = (k.anterior === null || k.anterior === undefined) ? NaN : Number(k.anterior);
  const r = Object.assign({}, k, { valor: v, anterior: Number.isFinite(a) ? a : null });
  r.valor_txt = fmtValor(v, k.unidad);
  r.anterior_txt = Number.isFinite(a) ? fmtValor(a, k.unidad) : '—';
  r.variacion = null;
  r.variacion_tipo = 'pct';
  r.variacion_txt = 'n/d';
  r.diferencia_abs = null;

  if (Number.isFinite(a)) {
    r.diferencia_abs = redondear(Math.abs(v - a), 2);
    if (k.unidad === 'pct') {
      r.variacion = redondear(v - a, 2);
      r.variacion_tipo = 'pp';
      r.variacion_txt = signoTxt(r.variacion) + nf(Math.abs(r.variacion), 0, 2) + NBSP + 'p.' + NBSP + 'p.';
    } else if (k.unidad === 'nota') {
      r.variacion = redondear(v - a, 1);
      r.variacion_tipo = 'pts';
      r.variacion_txt = signoTxt(r.variacion) + nf(Math.abs(r.variacion), 0, 1) + NBSP + 'pts';
    } else if (a !== 0) {
      r.variacion = redondear(((v - a) / Math.abs(a)) * 100, 1);
      r.variacion_tipo = 'pct';
      r.variacion_txt = signoTxt(r.variacion) + nf(Math.abs(r.variacion), 1, 1) + NBSP + '%';
    }
  }

  const umbral = r.variacion_tipo === 'pct' ? 1 : 0.05;
  if (r.variacion === null) r.direccion = 'n/d';
  else if (Math.abs(r.variacion) < umbral) r.direccion = 'estable';
  else r.direccion = r.variacion > 0 ? 'sube' : 'baja';

  const mejor = k.mejor || 'neutral';
  if (r.direccion === 'n/d') r.evaluacion = 'sin_comparativa';
  else if (r.direccion === 'estable') r.evaluacion = 'estable';
  else if (mejor === 'neutral') r.evaluacion = 'neutral';
  else if ((r.direccion === 'sube' && mejor === 'alto') || (r.direccion === 'baja' && mejor === 'bajo')) r.evaluacion = 'mejora';
  else r.evaluacion = 'empeora';

  if (k.objetivo !== undefined && k.objetivo !== null && Number(k.objetivo) > 0) {
    r.objetivo_txt = fmtValor(k.objetivo, k.unidad);
    r.cumplimiento = redondear((v / Number(k.objetivo)) * 100, 0);
  }
  return r;
}

function calcularDatos(datos) {
  const kpis = (datos.kpis || []).map(calcularKpi);
  let canales = null;
  const c = datos.canales;
  if (c && Array.isArray(c.filas) && Array.isArray(c.columnas) && c.columnas.length) {
    const totales = {};
    c.columnas.forEach(col => {
      totales[col.clave] = c.filas.reduce((s, f) => s + Number(f[col.clave] || 0), 0);
    });
    const gcol = c.columna_grafico || c.columnas[0].clave;
    const filas = c.filas.map(f => Object.assign({}, f, {
      cuota: totales[gcol] ? redondear((Number(f[gcol]) / totales[gcol]) * 100, 1) : 0
    }));
    canales = Object.assign({}, c, { filas, totales, columna_grafico: gcol });
  }
  return Object.assign({}, datos, { kpis, canales });
}

// Referencia a un KPI (por id) o al total de una columna de canales ("col:clave").
function valorRef(ref, d) {
  if (typeof ref === 'string' && ref.indexOf('col:') === 0) {
    return d.canales && d.canales.totales ? d.canales.totales[ref.slice(4)] : NaN;
  }
  const k = (d.kpis || []).find(x => x.id === ref);
  return k ? k.valor : NaN;
}

// Controles de coherencia de los datos de entrada (antes de gastar una llamada a la IA).
function controlesCoherencia(d) {
  const avisos = [];
  (d.controles || []).forEach(c => {
    if (c.tipo === 'suma') {
      const esperado = valorRef(c.kpi, d);
      const real = valorRef('col:' + c.columna, d);
      if (!(Math.abs(esperado - real) <= (c.tolerancia || 0))) {
        avisos.push('La suma de «' + c.columna + '» por canal (' + real + ') no coincide con el KPI «' + c.kpi + '» (' + esperado + ').');
      }
    } else if (c.tipo === 'ratio') {
      const num = valorRef(c.num, d);
      const den = valorRef(c.den, d);
      const calc = den ? (num / den) * (c.factor || 1) : NaN;
      const kpi = valorRef(c.kpi, d);
      if (!(Math.abs(calc - kpi) <= (c.tolerancia || 0.01))) {
        avisos.push('El KPI «' + c.kpi + '» (' + kpi + ') no coincide con ' + c.num + '/' + c.den + ' (' + (Number.isFinite(calc) ? redondear(calc, 2) : 'n/d') + ').');
      }
    }
  });
  return avisos;
}

//#EXPORTS
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { NBSP, MINUS, redondear, nf, signoTxt, fmtValor, calcularKpi, calcularDatos, valorRef, controlesCoherencia };
}
