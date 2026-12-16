// ⚖️ Decisiones de un cliente (ver public/js/decisiones.js): se guardan en «lsd_decisiones» y su impacto se mide con
// los datos de AlquimIA — Meta (CPL, CTR, CPM, registros, inversión) de las campañas del embudo, visitantes únicos de sus
// páginas y ventas reales (de todo el cliente) — en los días de antes frente a los de después.
import { leerJSON, guardarJSON, reintentando, cacheCompartida } from './store.js';
import { getConfig } from './config-store.js';
import { adSpend, metaConfigured } from './meta.js';
import { campanasDeEmbudo } from './publicidad.js';
import { resumenVistas } from './visitas-paginas.js';
import { todasLasVentas, ventasDelPeriodo } from './ventas-reales.js';
import { urlsDeEmbudo } from './analisis-fases.js';
import { pasosDeEmbudo } from '../public/js/visitas.js';
import { dayInMadrid } from '../public/js/scoring.js';
import { sanitizeDecision, metrica, periodos, valorMetrica, veredicto, impactoManual, MAX_DECISIONES } from '../public/js/decisiones.js';

const CLAVE = 'lsd_decisiones';
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status, publicMessage: msg });
export const hoyMadrid = () => dayInMadrid(new Date().toISOString());

export const leerDecisiones = async () => ((await leerJSON(CLAVE, () => ({ decisiones: [] }))) || { decisiones: [] }).decisiones || [];

// Crea o cambia una decisión (con `id` existente, la cambia conservando quién y cuándo la creó).
export async function guardarDecision(d, por) {
  const config = await getConfig();
  if (d.embudo && !config.embudos?.some((e) => e.id === d.embudo)) throw bad('Ese embudo no existe');
  return reintentando(async () => {
    const dato = (await leerJSON(CLAVE, () => ({ decisiones: [] }))) || { decisiones: [] };
    const lista = dato.decisiones || [];
    const previa = lista.find((x) => x.id === d.id);
    const limpia = sanitizeDecision({ ...previa, ...d, por: previa?.por || por, creado: previa?.creado }, { hoy: hoyMadrid() });
    const nueva = [...lista.filter((x) => x.id !== limpia.id), limpia].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado - a.creado).slice(0, MAX_DECISIONES);
    await guardarJSON(CLAVE, { decisiones: nueva }, { motivo: `Decisión «${limpia.titulo}»` });
    return limpia;
  });
}
export async function borrarDecision(id) {
  return reintentando(async () => {
    const dato = (await leerJSON(CLAVE, () => ({ decisiones: [] }))) || { decisiones: [] };
    await guardarJSON(CLAVE, { decisiones: (dato.decisiones || []).filter((x) => x.id !== id) }, { motivo: 'Decisión borrada' });
  });
}

// Datos crudos de un periodo para la fuente de la métrica.
async function crudoDe(fuente, { config, d, desde, hasta }) {
  if (fuente === 'meta') {
    if (!metaConfigured()) return null;
    let filtro = '';
    if (d.embudo) {
      const info = campanasDeEmbudo(config, d.embudo, d.code);
      if (info.sinFiltro) return null;
      filtro = info.filtro || '';
    }
    const r = await adSpend({ since: desde, until: hasta, filter: filtro });
    const st = r?.stats || {};
    return { gasto: Number(r?.total) || 0, impresiones: st.impresiones || 0, clics: st.clics || 0, registrosMeta: st.registrosMeta || 0 };
  }
  if (fuente === 'visitas') {
    const e = d.embudo ? config.embudos.find((x) => x.id === d.embudo) : null;
    const obj = !e ? {} : e.tipo === 'lanzamientos' ? config.launches?.[d.code] || {} : e.tipo === 'vsl' ? config.vsls?.[e.id] || {} : e.tipo === 'directa' ? config.directas?.[e.id] || {} : {};
    const pasos = e ? pasosDeEmbudo(urlsDeEmbudo(e.tipo, obj)).map((p) => p.urls) : [];
    const r = await resumenVistas({ desde, hasta, pasos });
    // Con páginas del embudo, sus visitantes únicos; sin ellas, la suma de los únicos de cada día en todas las páginas.
    return { visitantes: pasos.length ? r.total.unicos : r.serie.reduce((t, x) => t + x.n, 0) };
  }
  if (fuente === 'ventas') {
    const vs = ventasDelPeriodo(await todasLasVentas(), desde, hasta);
    return { ventas: vs.filter((v) => v.tipo === 'directa' && !v.reembolso).length, facturacion: Math.round(vs.reduce((t, v) => t + v.importe, 0)) };
  }
  return null;
}

// El impacto de una decisión: { periodos, antes, despues, muestraAntes, muestraDespues, veredicto, nota }.
export async function impactoDecision(d) {
  const hoy = hoyMadrid();
  const p = periodos(d.fecha, d.ventana, hoy);
  const m = metrica(d.metrica);
  if (m.fuente === 'manual') return { periodos: p, ...impactoManual(d), manual: true };
  if (p.estado === 'futura') return { periodos: p, antes: null, despues: null, veredicto: { id: 'futura', label: 'Aún no ha empezado', ico: '🗓️', cambio: null } };
  const clave = `decision|${d.id}|${d.fecha}|${d.ventana}|${d.metrica}|${d.embudo}|${d.code}|${p.estado === 'lista' ? 'lista' : hoy}`;
  return cacheCompartida(clave, p.estado === 'lista' ? 6 * 3600_000 : 30 * 60_000, async () => {
    const config = await getConfig();
    const [a, b] = await Promise.all([crudoDe(m.fuente, { config, d, ...p.antes }), crudoDe(m.fuente, { config, d, ...p.despues })]);
    if (!a || !b) return { periodos: p, antes: null, despues: null, veredicto: { id: 'sin-datos', label: m.fuente === 'meta' ? 'Sin datos de Meta para este embudo' : 'Sin datos para medir', ico: '❔', cambio: null } };
    const va = valorMetrica(m.id, a, p.antes.dias);
    const vb = valorMetrica(m.id, b, p.despues.dias);
    const poca = m.min > 0 && ((va.muestra ?? 0) < m.min || (vb.muestra ?? 0) < m.min);
    return {
      periodos: p, antes: va.valor, despues: vb.valor, muestraAntes: va.muestra, muestraDespues: vb.muestra,
      veredicto: veredicto({ antes: va.valor, despues: vb.valor, mejor: m.mejor, poca }),
      ...(m.fuente === 'ventas' ? { nota: 'Ventas de todo el cliente (no solo de este embudo).' } : {}),
    };
  });
}
