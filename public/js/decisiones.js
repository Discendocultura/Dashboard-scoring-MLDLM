// ⚖️ Decisiones: el registro de las decisiones que se toman en cada cliente (qué, por qué, en qué embudo, qué número
// debería mover y cuánto) y su impacto, que AlquimIA mide sola: el número en los días de antes frente a los de después.
// Lo común al panel (decisiones-panel.js), al servidor (handlers/decisiones.js, lib/decisiones.js) y al conector.

const txt = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const largo = (v, max = 2000) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);
const esDia = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

export const TIPOS = [
  { id: 'anuncios', label: 'Anuncios', ico: '📣', color: '#ea580c' },
  { id: 'pagina', label: 'Páginas', ico: '🧩', color: '#2563eb' },
  { id: 'oferta', label: 'Oferta y precio', ico: '🏷️', color: '#db2777' },
  { id: 'mensajes', label: 'Emails y WhatsApp', ico: '💬', color: '#16a34a' },
  { id: 'equipo', label: 'Equipo y proceso', ico: '👥', color: '#0d9488' },
  { id: 'otro', label: 'Otra', ico: '✨', color: '#7c3aed' },
];
export const ESTADOS = [
  { id: 'probando', label: 'Probando', ico: '🧪' },
  { id: 'funciona', label: 'Funciona', ico: '✅' },
  { id: 'no-funciona', label: 'No funciona', ico: '❌' },
  { id: 'descartada', label: 'Descartada', ico: '🗑️' },
];
// Lo que AlquimIA puede medir sola. tipo: «dia» = media por día (cantidades); «tasa» = el valor del periodo.
// mejor: hacia dónde es bueno que vaya. min: muestra mínima (en `base`) para fiarse.
export const METRICAS = [
  { id: 'cpl', label: 'CPL de Meta', unidad: '€', fuente: 'meta', tipo: 'tasa', mejor: 'baja', base: 'registros de Meta', min: 15 },
  { id: 'ctr', label: 'CTR de los anuncios', unidad: '%', fuente: 'meta', tipo: 'tasa', mejor: 'sube', base: 'impresiones', min: 1000 },
  { id: 'cpm', label: 'CPM', unidad: '€', fuente: 'meta', tipo: 'tasa', mejor: 'baja', base: 'impresiones', min: 1000 },
  { id: 'registrosMeta', label: 'Registros de Meta al día', unidad: '', fuente: 'meta', tipo: 'dia', mejor: 'sube', base: 'registros de Meta', min: 15 },
  { id: 'gasto', label: 'Inversión al día', unidad: '€', fuente: 'meta', tipo: 'dia', mejor: '', base: '', min: 0 },
  { id: 'visitantes', label: 'Visitantes únicos al día', unidad: '', fuente: 'visitas', tipo: 'dia', mejor: 'sube', base: 'visitantes', min: 30 },
  { id: 'ventas', label: 'Ventas al día', unidad: '', fuente: 'ventas', tipo: 'dia', mejor: 'sube', base: 'ventas', min: 3 },
  { id: 'facturacion', label: 'Facturación al día', unidad: '€', fuente: 'ventas', tipo: 'dia', mejor: 'sube', base: 'ventas', min: 3 },
  { id: 'manual', label: 'Otro número (lo pongo yo)', unidad: '', fuente: 'manual', tipo: 'tasa', mejor: 'sube', base: '', min: 0 },
];
export const metrica = (id) => METRICAS.find((m) => m.id === id) || METRICAS.at(-1);

export const MAX_DECISIONES = 500;
const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return v === '' || v == null || !Number.isFinite(n) ? null : n; };

export function sanitizeDecision(d = {}, { ahora = Date.now(), hoy = new Date(ahora).toISOString().slice(0, 10) } = {}) {
  const m = metrica(d.metrica);
  return {
    id: /^d[a-z0-9]{6,20}$/.test(String(d.id || '')) ? d.id : `d${ahora.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    titulo: txt(d.titulo, 200) || 'Decisión sin título',
    porque: largo(d.porque, 1500),
    tipo: TIPOS.some((t) => t.id === d.tipo) ? d.tipo : 'otro',
    embudo: txt(d.embudo, 40).replace(/[^\w-]/g, ''),
    code: txt(d.code, 40).replace(/[^\w-]/g, ''),
    metrica: m.id,
    esperado: txt(d.esperado, 80),
    fecha: esDia(d.fecha) ? d.fecha : hoy,
    ventana: Math.min(Math.max(Math.round(Number(d.ventana) || 7), 3), 60),
    estado: ESTADOS.some((e) => e.id === d.estado) ? d.estado : 'probando',
    ...(m.id === 'manual' ? { manual: { nombre: txt(d.manual?.nombre, 60), antes: num(d.manual?.antes), despues: num(d.manual?.despues), mejor: d.manual?.mejor === 'baja' ? 'baja' : 'sube' } } : {}),
    aprendizaje: largo(d.aprendizaje, 1500),
    origen: d.origen === 'claude' ? 'claude' : 'equipo',
    por: txt(d.por, 60),
    creado: Number(d.creado) || ahora,
    actualizado: ahora,
  };
}

// Los dos periodos que se comparan: los `ventana` días antes de la decisión y los `ventana` días desde ella (hasta hoy).
//   → { antes: { desde, hasta, dias }, despues: { desde, hasta, dias }, estado: 'futura' | 'midiendo' | 'lista' }
const sumar = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export function periodos(fecha, ventana, hoy) {
  const antes = { desde: sumar(fecha, -ventana), hasta: sumar(fecha, -1), dias: ventana };
  const finDespues = sumar(fecha, ventana - 1);
  const hasta = finDespues < hoy ? finDespues : hoy;
  const dias = fecha > hoy ? 0 : Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${fecha}T12:00:00Z`)) / 86_400_000) + 1;
  return { antes, despues: { desde: fecha, hasta, dias }, estado: fecha > hoy ? 'futura' : finDespues < hoy ? 'lista' : 'midiendo' };
}

// Valor de la métrica en un periodo a partir de sus datos crudos ({ gasto, impresiones, clics, registrosMeta, visitantes,
// ventas, facturacion }) y su muestra.
export function valorMetrica(id, crudo = {}, dias = 1) {
  const m = metrica(id);
  const d = Math.max(1, dias);
  const v = {
    cpl: crudo.registrosMeta ? crudo.gasto / crudo.registrosMeta : null,
    ctr: crudo.impresiones ? (crudo.clics / crudo.impresiones) * 100 : null,
    cpm: crudo.impresiones ? (crudo.gasto / crudo.impresiones) * 1000 : null,
    registrosMeta: crudo.registrosMeta != null ? crudo.registrosMeta / d : null,
    gasto: crudo.gasto != null ? crudo.gasto / d : null,
    visitantes: crudo.visitantes != null ? crudo.visitantes / d : null,
    ventas: crudo.ventas != null ? crudo.ventas / d : null,
    facturacion: crudo.facturacion != null ? crudo.facturacion / d : null,
  }[m.id];
  const muestra = { 'registros de Meta': crudo.registrosMeta, impresiones: crudo.impresiones, visitantes: crudo.visitantes, ventas: crudo.ventas }[m.base];
  return { valor: v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100, muestra: muestra ?? null };
}

// El veredicto: cuánto cambió y si es para bien. Por debajo del 5 % de cambio, «sin cambio claro»; con poca muestra, se avisa.
export function veredicto({ antes, despues, mejor, poca = false }) {
  if (antes == null || despues == null) return { id: 'sin-datos', label: 'Sin datos para medir', ico: '❔', cambio: null };
  const cambio = antes ? (despues - antes) / Math.abs(antes) : despues ? 1 : 0;
  const pctTxt = `${cambio > 0 ? '+' : ''}${Math.round(cambio * 1000) / 10} %`.replace('.', ',');
  if (poca) return { id: 'poca', label: 'Poca muestra para juzgar', ico: '🔍', cambio, pctTxt };
  if (Math.abs(cambio) < 0.05 || !mejor) return { id: 'igual', label: mejor ? 'Sin cambio claro' : 'Cambio', ico: '⚖️', cambio, pctTxt };
  const bien = mejor === 'sube' ? cambio > 0 : cambio < 0;
  return bien ? { id: 'mejor', label: 'Ha mejorado', ico: '✅', cambio, pctTxt } : { id: 'peor', label: 'Ha empeorado', ico: '❌', cambio, pctTxt };
}

// El impacto de una decisión con sus números manuales (las automáticas las mide el servidor).
export function impactoManual(d) {
  const m = d.manual || {};
  return { antes: m.antes, despues: m.despues, veredicto: veredicto({ antes: m.antes, despues: m.despues, mejor: m.mejor }) };
}

// Resumen para la cabecera: cuántas hay, cuántas en prueba, cuántas funcionan y cuántas no (por su estado).
export function resumen(lista = []) {
  const c = (id) => lista.filter((d) => d.estado === id).length;
  const cerradas = c('funciona') + c('no-funciona');
  return { total: lista.length, probando: c('probando'), funciona: c('funciona'), noFunciona: c('no-funciona'), descartadas: c('descartada'), acierto: cerradas ? Math.round((c('funciona') / cerradas) * 100) : null };
}

// Formato del valor de una métrica: «3,42 €», «1,8 %», «12,5».
export function formatoValor(id, v) {
  if (v == null) return '–';
  const m = metrica(id);
  const n = Number(v).toLocaleString('es-ES', { maximumFractionDigits: m.unidad === '€' && Math.abs(v) >= 100 ? 0 : 2 });
  return m.unidad ? `${n} ${m.unidad}` : n;
}
