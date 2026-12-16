// Datos de un embudo FASE A FASE para el análisis con Claude (herramienta «analisis_por_fases» del conector): lo que
// AlquimIA sabe y sirve para decidir, con sus tasas de paso y cuánto más compra quien hace cada cosa (lift). Sin datos
// personales. Lanzamientos: captación → comunidad (WhatsApp, encuesta) → calentamiento (clases, VIP) → evento (directo,
// grabación) → carrito (página de venta, pago, llamadas, setter). VSL, venta directa y meteóricos: su embudo y sus páginas.
// En todos: visitas de cada página, recorrido de una a otra y mapa de calor (hasta dónde bajan, qué miran, dónde hacen clic).
import { db, cacheCompartida, leerCompartida } from './store.js';
import { getConfig } from './config-store.js';
import { metricasLanzamiento, resumenEmbudo, estadoLanzamiento } from './resumen.js';
import { contarVisitas, visitasDe } from './entradas.js';
import { resumenVistas, visitasMapa } from './visitas-paginas.js';
import { gruposSendflow, sendflowConfigurado } from './sendflow.js';
import { pasosDeEmbudo, agregarMapa, ORIGENES } from '../public/js/visitas.js';
import { clasesDe, conVip } from '../public/js/videos.js';

const pct = (a, b) => (b ? `${(Math.round((a / b) * 1000) / 10).toString().replace('.', ',')} %` : '–');
const eur = (n) => (n == null || !Number.isFinite(Number(n)) ? '–' : `${Math.round(Number(n)).toLocaleString('es-ES')} €`);
const num = (n) => Number(n || 0).toLocaleString('es-ES');
const x = (n) => (n == null || !Number.isFinite(n) ? '–' : `${String(Math.round(n * 100) / 100).replace('.', ',')}x`);
// Fila «quién hizo X · cuántos compraron · conversión · lift frente a la media».
// Sin personas en ese grupo, la fila no sirve para decidir: no sale (null).
const conv = (label, n, compras, base) => (n ? `| ${label} | ${num(n)} | ${num(compras)} | ${pct(compras, n)} | ${base ? x((compras / n) / base) : '–'} |` : null);
const solo = (label, n) => (n ? `| ${label} | ${num(n)} | – | – | – |` : null);
const CAB_CONV = '| Grupo | Personas | Compraron | Conversión | Lift vs. media |\n|---|---|---|---|---|';
const tabla = (cab, filas, vacio = '(sin datos)') => { const f = filas.filter(Boolean); return f.length ? `${cab}\n${f.join('\n')}` : vacio; };
const ESTADO = { captacion: 'en captación', carrito: 'en el carrito', cerrado: 'cerrado' };

// Páginas configuradas de cada tipo de embudo ({ nombre: url }), en el orden del recorrido.
export function urlsDeEmbudo(tipo, obj = {}) {
  if (tipo === 'lanzamientos') return { 'Página de registro': obj.registroUrl, 'Página de registro (publicidad)': obj.registroAdsUrl, 'Página de gracias': obj.graciasUrl, 'Segunda página de gracias': obj.gracias2Url, 'Página preclase': obj.recursosUrl, 'Página de acceso (login)': obj.loginUrl, 'Página de la grabación (replay)': obj.replayUrl, 'Página de venta': obj.raicesUrl || obj.ventaUrl, 'Página de pago': obj.paginaPagoUrl };
  if (tipo === 'vsl') return { 'Página del vídeo (VSL)': obj.vslUrl, 'Compra': obj.ventaUrl, 'Agendar llamada': obj.llamadaUrl };
  if (tipo === 'meteorico') return { 'Página de la oferta': obj.ofertaUrl, 'Pago de la oferta': obj.pagoUrl };
  return { 'Página de venta': obj.ventaUrl, 'Pago': obj.paginaPagoUrl || obj.checkoutUrl };
}

// ---- Bloque de páginas: visitas, recorrido y mapa de calor (común a todos los tipos) ----
export function bloquePaginas({ pasos = [], vistas = null, mapas = [] }) {
  if (!pasos.length) return '## Páginas\n(El embudo no tiene los enlaces de sus páginas en su configuración: sin visitas por página.)';
  const deUrl = new Map((vistas?.paginas || []).map((p) => [p.url, p]));
  const t = vistas?.total || { unicos: 0, identificados: 0, movil: 0 };
  if (!t.unicos && !mapas.length) return `## Páginas: visitas, recorrido y mapa de calor\nSin visitas registradas en el periodo en ninguna página del embudo (${pasos.flatMap((p) => p.urls).join(', ')}). Falta el código de AlquimIA (tracker.js) en las páginas o aún no hay tráfico: sin esto no se puede analizar el recorrido ni el mapa de calor.`;
  const out = ['## Páginas: visitas, recorrido y mapa de calor',
    `Visitantes únicos en las páginas del embudo: ${num(t.unicos)} (leads reconocidos: ${num(t.identificados)}; desde el móvil: ${pct(t.movil, t.unicos)}). Cada navegador cuenta una vez; solo páginas con el código de AlquimIA.`,
    '', '### Recorrido (personas distintas en cada paso y cuántas pasan al siguiente)',
    tabla('| Paso | Página | Visitantes únicos | Pasan al siguiente | % que pasa | % del inicio |\n|---|---|---|---|---|---|',
      pasos.map((p, i) => { const r = vistas?.pasos?.[i] || { unicos: 0, siguen: 0 }; return `| ${i + 1} | ${p.nombre} | ${num(r.unicos)} | ${i < pasos.length - 1 ? num(r.siguen) : '–'} | ${i < pasos.length - 1 ? pct(r.siguen, r.unicos) : '–'} | ${pct(r.unicos, vistas?.pasos?.[0]?.unicos)} |`; })),
    '', '### Cada página: de dónde llegan y dispositivo',
    tabla(`| Página | Únicos | Leads | Móvil | ${ORIGENES.map(([, l]) => l).join(' | ')} |\n|---|---|---|---|${ORIGENES.map(() => '---').join('|')}|`,
      pasos.flatMap((p) => p.urls.map((u) => { const d = deUrl.get(u); return d ? `| ${p.nombre} (${u}) | ${num(d.unicos)} | ${num(d.identificados)} | ${pct(d.movil, d.visitas)} | ${ORIGENES.map(([k]) => pct(d.origenes[k], Object.values(d.origenes).reduce((a, b) => a + b, 0))).join(' | ')} |` : `| ${p.nombre} (${u}) | sin visitas registradas (¿tiene el código de AlquimIA?) | | | ${ORIGENES.map(() => '').join(' | ')} |`; }))),
  ];
  if (mapas.length) {
    out.push('', '### Mapa de calor (hasta dónde bajan, qué miran y dónde hacen clic)',
      tabla('| Página | Dispositivo | Visitas | Bajan de media | Llegan al final (≥90 %) | Zona más mirada | Clics | Compradores: bajan / al final | No compradores: bajan / al final |\n|---|---|---|---|---|---|---|---|---|',
        mapas.map((m) => `| ${m.nombre} | ${m.disp === 'm' ? 'Móvil' : 'Ordenador'} | ${num(m.todos.n)} | ${m.todos.medio} % | ${m.todos.final} % | ${m.zona} | ${num(m.todos.clics.length)}${m.clicsArriba != null ? ` (${m.clicsArriba} % en el primer tercio)` : ''} | ${m.compran?.n ? `${m.compran.medio} % / ${m.compran.final} % (${m.compran.n})` : '–'} | ${m.no?.n ? `${m.no.medio} % / ${m.no.final} % (${m.no.n})` : '–'} |`)),
      'Lectura: «bajan de media» = qué % de la página ven de media; si casi nadie llega a la zona del precio o del botón, ese contenido no se ve. Atención = segundos a la vista de cada tramo.');
    for (const m of mapas.filter((z) => z.todos.n >= 20)) {
      out.push(`- ${m.nombre} (${m.disp === 'm' ? 'móvil' : 'ordenador'}): % que llega a cada 10 % de la página → ${[1, 3, 5, 7, 9, 11, 13, 15, 17, 19].map((i) => `${i * 5 + 5} %: ${m.todos.llegan[i]} %`).join(' · ')}.`);
    }
  }
  return out.join('\n');
}

// Resumen del mapa de una página por dispositivo (a partir de visitasMapa).
export function resumenMapa(nombre, disp, visitas, compradores) {
  const todos = agregarMapa(visitas);
  if (!todos.n) return null;
  const zi = todos.atencion.indexOf(Math.max(...todos.atencion));
  const arriba = todos.clics.length ? Math.round((todos.clics.filter(([, y]) => y < 1 / 3).length / todos.clics.length) * 100) : null;
  return {
    nombre, disp, todos, zona: todos.atencion[zi] ? `${zi * 5}–${zi * 5 + 5} % (${String(todos.atencion[zi]).replace('.', ',')} s)` : '–', clicsArriba: arriba,
    compran: compradores ? agregarMapa(visitas, { compradores, quien: 'compran' }) : null,
    no: compradores ? agregarMapa(visitas, { compradores, quien: 'no' }) : null,
  };
}

// ---- Lanzamiento ----
export function textoLanzamiento({ code, l, m, hoy, wa = null, visitantesRegistro = 0, visitantesVenta = 0, paginas = '' }) {
  const base = m.total ? m.compra / m.total : 0;
  const e = m.eco || {};
  const clases = clasesDe(l);
  const vip = conVip(l);
  const o = m.origen || {};
  const fila = (label, valor, nota = '') => `| ${label} | ${valor} | ${nota} |`;
  return [
    `# Datos por fases · lanzamiento «${l.name || code}» (código ${code})`,
    `Estado: ${ESTADO[estadoLanzamiento(l, hoy)] || estadoLanzamiento(l, hoy)} · captación desde ${l.inicioCaptacion || '?'} · directo ${l.fechaDirecto || '?'}${l.horaDirecto ? ` a las ${l.horaDirecto}` : ''} · carrito del ${String(l.aperturaCarrito || '').slice(0, 10) || '?'} al ${String(l.cierreCarrito || '').slice(0, 10) || '?'}${l.entradaPago === true ? ' · lanzamiento de pago (entrada)' : ''}.`,
    m.parcial ? `⚠️ ${m.parcial}` : '',
    `Media de conversión registro → compra: ${pct(m.compra, m.total)} (${num(m.compra)} de ${num(m.total)}). El «lift» compara la conversión de cada grupo con esta media (2x = compra el doble).`,
    '\n## Fase 1 · Captación (registro)',
    tabla('| Dato | Valor | Nota |\n|---|---|---|', [
      fila('Registros', num(m.total)),
      fila('Visitantes únicos de la página de registro', visitantesRegistro ? num(visitantesRegistro) : '–', visitantesRegistro ? `conversión de la página: ${pct(m.total, visitantesRegistro)}` : 'sin el bloque de registro de AlquimIA en la página'),
      m.frio || m.templado ? fila('Tráfico frío (nuevos) / templado (ya en tu base)', `${num(m.frio)} / ${num(m.templado)}`, `compran ${pct(m.compraFrio, m.frio)} / ${pct(m.compraTemplado, m.templado)}`) : null,
      e.inversion ? fila('Inversión en anuncios', eur(e.inversion), e.inversionFuente === 'meta' ? 'de Meta' : 'puesta a mano') : fila('Inversión en anuncios', 'sin inversión registrada', 'sin ella no hay CPL, ROAS ni CAC'),
      e.inversion ? fila('CPL (inversión ÷ registros) · CPL del frío', `${eur(e.cpl)} · ${eur(e.cplFrio)}`) : null,
      fila('Facturación', eur(e.facturacion), e.inversion ? `ROAS ${x(e.roas)} · CAC ${eur(e.cac)} · beneficio ${eur(e.beneficio)}` : ''),
      ...(e.publi ? [fila('Solo publicidad: registros · ventas · ROAS · CAC', `${num(e.publi.leads)} · ${num(e.publi.compras)} · ${x(e.publi.roas)} · ${eur(e.publi.cac)}`)] : []),
    ]),
    o.publi?.leads || o.organico?.leads ? `\nPor origen (etiquetas de publicidad / orgánico):\n${tabla(CAB_CONV, [conv('Publicidad', o.publi?.leads, o.publi?.compras, base), conv('Orgánico', o.organico?.leads, o.organico?.compras, base), conv('Sin etiqueta de origen', o.sinEtiqueta?.leads, o.sinEtiqueta?.compras, base)])}` : 'Origen: el lanzamiento no tiene etiquetas de publicidad / orgánico; el origen por anuncio sale de las UTM (anuncios_que_venden).',
    '\n## Fase 2 · Comunidad: grupo de WhatsApp y encuesta',
    wa ? `Grupo(s) de WhatsApp (SendFlow): ${num(wa.personas)} personas en ${wa.grupos} grupo(s)${wa.llenos ? ` (${wa.llenos} lleno/s)` : ''} → ${pct(wa.personas, m.total)} de los registros se unió.${wa.evolucion ? ` Evolución: ${wa.evolucion}.` : ''} (No se sabe quién de los registrados está en el grupo: no hay conversión por persona.)` : 'Grupo de WhatsApp: sin campaña de SendFlow conectada a este lanzamiento (no hay datos de cuánta gente se unió).',
    !m.encuestaActiva ? 'Encuesta: sin etiqueta de encuesta en este lanzamiento.' : m.encuesta ? tabla(CAB_CONV, [conv('Rellenaron la encuesta', m.encuesta, m.compraEncuesta, base), conv('No la rellenaron', m.total - m.encuesta, m.compra - m.compraEncuesta, base)]) : 'Encuesta: nadie la ha rellenado todavía (o no se pone su etiqueta al rellenarla).',
    m.setter?.contactadas ? `Mensajes 1:1 por WhatsApp (setter): ${num(m.setter.contactadas)} contactadas, de las que compraron ${num(m.setter.compraContactadas)} (${pct(m.setter.compraContactadas, m.setter.contactadas)}); sin contactar compraron ${pct(m.setter.compraNoContactadas, m.setter.noContactadas)}.` : 'Mensajes 1:1 por WhatsApp (setter): ninguno registrado.',
    m.setter?.resultados?.some((r) => r.leads) ? tabla(CAB_CONV, m.setter.resultados.filter((r) => r.leads).map((r) => conv(`Setter: ${r.label}`, r.leads, r.compras, base))) : '',
    '\n## Fase 3 · Calentamiento (clases y VIP)',
    tabla(CAB_CONV, [
      ...clases.map((c, i) => solo(`Vieron la clase ${i + 1} (≥25 %)`, m[c])),
      ...(vip ? [conv('Compraron la entrada VIP', m.vip, m.compraVip, base), conv('Sin VIP', m.noVip, m.compraNoVip, base)] : []),
    ], '(Sin datos de clases vistas ni de VIP: ¿están los vídeos con el código de AlquimIA?)'),
    vip && m.bumps?.length ? `Bumps: ${m.bumps.map((b) => `${b.nombre} ${num(b.n)} (${b.pct != null ? pct(b.pct * 100, 100) : '–'} de su base, ${eur(b.facturacion)})`).join(' · ')}.` : '',
    '\n## Fase 4 · Evento (directo y grabación)',
    tabla(CAB_CONV, [
      solo('Pulsaron el enlace del directo', m.click),
      conv('Entraron al directo', m.live, m.compraLive, base),
      conv('Se quedaron hasta el final / la oferta', m.liveFinal, m.compraFinal, base),
      conv('Solo vieron la grabación', m.soloReplay, m.compraSoloReplay, base),
      m.live || m.soloReplay ? conv('Ni directo ni grabación', m.nada, m.compraNada, base) : null,
    ], '(Sin datos de asistencia: el directo aún no ha sido o no se sincronizó Zoom / la grabación con AlquimIA.)'),
    (m.videos || []).length > 1 ? tabla('| Vídeo | En directo | Hasta el final | Grabación | Lo vieron | Compraron |\n|---|---|---|---|---|---|', m.videos.map((v) => `| ${v.nombre} | ${num(v.asistio)} | ${num(v.final)} | ${num(v.grabacion)} | ${num(v.vieron)} | ${num(v.compraron)} (${pct(v.compraron, v.vieron)}) |`)) : '',
    '\n## Fase 5 · Carrito (venta)',
    tabla('| Dato | Valor | Nota |\n|---|---|---|', [
      fila('Leads que visitaron la página de venta', visitantesVenta ? num(visitantesVenta) : '–', visitantesVenta ? `compran ${pct(m.compra, visitantesVenta)} de quien la visita (aprox.)` : 'sin el bloque de venta de AlquimIA en la página'),
      m.inicioPago ? fila('Iniciaron el pago (página de pago)', num(m.inicioPago), `terminan ${pct(m.compraInicioPago, m.inicioPago)}; abandonan ${num(m.inicioPago - m.compraInicioPago)}`) : null,
      fila('Ventas', num(m.compra), `${pct(m.compra, m.total)} de los registros`),
      m.compraDirecto ? fila('Ventas el día del directo', num(m.compraDirecto), `${num(m.compraDirectoAsist)} de ellas asistieron`) : null,
      m.pago?.unico?.n || m.pago?.fraccionado?.n ? fila('Pago único / fraccionado', `${num(m.pago.unico.n)} / ${num(m.pago.fraccionado.n)}`, `${eur(m.pago.unico.importe)} / ${eur(m.pago.fraccionado.importe)}`) : null,
      m.llamada ? fila('Llamadas de valoración', num(m.llamada), `compran ${pct(m.compraLlamada, m.llamada)}`) : null,
      m.clientaAnterior || m.vipAnterior ? fila('Clientas de lanzamientos anteriores / VIP anteriores registradas', `${num(m.clientaAnterior)} / ${num(m.vipAnterior)}`) : null,
    ]),
    (m.objetivos || []).length ? `Objetivos: ${m.objetivos.map((ob) => `${ob.label} ${ob.unit === 'eur' ? eur(ob.actual) : num(ob.actual)} de ${ob.unit === 'eur' ? eur(ob.meta) : num(ob.meta)} (${Math.round(ob.pct * 100)} %)`).join(' · ')}.` : '',
    (m.estados || []).some((st) => st.leads) ? `Lead scoring (temperatura) → compra: ${m.estados.filter((st) => st.leads).map((st) => `${st.label} ${num(st.leads)} → ${num(st.compras)} (${pct(st.compras, st.leads)})`).join(' · ')}.` : '',
    `\n${paginas}`,
  ].filter((v) => v !== '').join('\n');
}

// ---- VSL / venta directa / meteórico ----
export function textoEmbudo({ tipo, nombre, r = null, obj = {}, paginas = '' }) {
  const k = r?.kpis || {};
  const f = r?.funnel || [];
  const etiqueta = { vsl: 'VSL (vídeo de venta)', directa: 'venta directa (low ticket)', meteorico: 'meteórico (oferta relámpago)' }[tipo] || tipo;
  return [
    `# Datos por fases · ${etiqueta} «${nombre}»`,
    r?.periodo ? `Periodo: del ${r.periodo.desde} al ${r.periodo.hasta}.` : '',
    tipo === 'meteorico' ? `Oferta: ${obj.producto || '?'} a ${eur(obj.precio)} · calentamiento ${obj.calentamiento || '?'} · abre ${String(obj.apertura || '').replace('T', ' ')} · cierra ${String(obj.cierre || '').replace('T', ' ')}.` : '',
    Object.keys(k).length ? `KPIs: ${Object.entries(k).filter(([, v]) => v != null && typeof v !== 'object').map(([kk, v]) => `${kk} ${['facturacion', 'inversion', 'cpl', 'cac', 'ticket'].includes(kk) ? eur(v) : kk === 'roas' ? x(v) : num(v)}`).join(' · ')}.` : '(Sin métricas calculadas de este embudo: usa metricas_embudo.)',
    f.length ? `\n## Embudo paso a paso\n${tabla('| Paso | Personas | % del paso anterior | % del inicio |\n|---|---|---|---|', f.map(([l, n], i) => `| ${l} | ${num(n)} | ${i ? pct(n, f[i - 1][1]) : '–'} | ${pct(n, f[0][1])} |`))}` : '',
    '',
    paginas,
  ].filter((v) => v !== '').join('\n');
}

// ---- Todo junto (lo que devuelve la herramienta) ----
export async function datosPorFases({ embudo = '', code = '', periodo = '30d', hoy }) {
  const config = await getConfig();
  const e = config.embudos?.find((z) => z.id === embudo) || (code && config.launches?.[code] ? config.embudos?.find((z) => z.id === config.launches[code].embudo) || { tipo: 'lanzamientos' } : null);
  const tipo = code && config.launches?.[code] ? 'lanzamientos' : code && config.meteoricos?.[code] ? 'meteorico' : e?.tipo;
  const clave = `mcp-fases|${tipo}|${embudo}|${code}|${periodo}|${hoy}`;
  return cacheCompartida(clave, 15 * 60_000, async () => {
    if (tipo === 'lanzamientos') {
      const l = config.launches[code];
      const { leads, m } = await metricasLanzamiento(config, code);
      const compradores = new Set(leads.filter((z) => z.s?.compra).map((z) => z.id));
      const desde = l.inicioCaptacion || hoy;
      const hasta = (String(l.cierreCarrito || '').slice(0, 10) || hoy) < hoy ? String(l.cierreCarrito).slice(0, 10) : hoy;
      const [paginas, visitantesRegistro, visitasVenta, wa] = await Promise.all([
        paginasDe('lanzamientos', l, desde, hasta, compradores),
        contarVisitas(code, 'registro').catch(() => 0),
        visitasDe(code, 'venta').catch(() => ({})),
        waDe(l),
      ]);
      return textoLanzamiento({ code, l, m, hoy, wa, visitantesRegistro, visitantesVenta: Object.keys(visitasVenta || {}).length, paginas });
    }
    if (tipo === 'meteorico') {
      const mt = config.meteoricos[code];
      const desde = String(mt.calentamiento || mt.apertura || hoy).slice(0, 10);
      const hasta = (String(mt.cierre || '').slice(0, 10) || hoy) < hoy ? String(mt.cierre).slice(0, 10) : hoy;
      return textoEmbudo({ tipo, nombre: mt.name || code, obj: mt, paginas: await paginasDe('meteorico', mt, desde, hasta, null) });
    }
    const obj = tipo === 'vsl' ? config.vsls?.[embudo] : config.directas?.[embudo];
    const r = await resumenEmbudo({ embudo, periodo }).catch(() => null);
    const rango = r?.periodo || { desde: hoy, hasta: hoy };
    return textoEmbudo({ tipo, nombre: obj?.name || e?.nombre || embudo, r, obj, paginas: await paginasDe(tipo, obj || {}, rango.desde, rango.hasta, null) });
  });
}

async function paginasDe(tipo, obj, desde, hasta, compradores) {
  const pasos = pasosDeEmbudo(urlsDeEmbudo(tipo, obj));
  if (!pasos.length || !db()) return bloquePaginas({ pasos });
  const vistas = await resumenVistas({ desde, hasta, pasos: pasos.map((p) => p.urls) }).catch(() => null);
  const mapas = [];
  for (const p of pasos) {
    for (const disp of ['m', 'e']) {
      const { visitas } = await visitasMapa({ url: p.urls[0], desde, hasta, disp }).catch(() => ({ visitas: [] }));
      const r = resumenMapa(p.nombre, disp, visitas, compradores);
      if (r) mapas.push(r);
    }
  }
  return bloquePaginas({ pasos, vistas, mapas });
}

async function waDe(l) {
  if (!l.sendflowId || !sendflowConfigurado()) return null;
  try {
    const grupos = await gruposSendflow(l.sendflowId);
    const serie = (await leerCompartida(`sf-serie|${l.sendflowId}`, 45 * 86_400_000).catch(() => null)) || [];
    const ev = serie.length > 1 ? `${num(serie[0].s)} → ${num(serie.at(-1).s)} personas entre el ${new Date(serie[0].t).toISOString().slice(0, 10)} y el ${new Date(serie.at(-1).t).toISOString().slice(0, 10)}` : '';
    return { personas: grupos.reduce((t, g) => t + g.personas, 0), grupos: grupos.length, llenos: grupos.filter((g) => g.lleno).length, evolucion: ev };
  } catch { return null; }
}
