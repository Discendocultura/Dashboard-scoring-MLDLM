// Análisis con Claude (Análisis → 🧠 Analizar con Claude y Plan → Tareas): un prompt para pegar en Claude
// con el conector del dashboard activado, adaptado a cada tipo de embudo (lanzamiento, VSL, venta directa, meteórico).
// Claude saca él mismo los datos (sobre todo «analisis_por_fases»: cada fase con sus tasas de paso y su lift, las
// visitas y el mapa de calor de cada página; además métricas, anuncios con ventas reales, perfil comprador, encuesta,
// emails, llamadas, tareas, ficha y narrativa) y analiza FASE A FASE qué funciona, qué no y el cuello de botella, con
// mejoras priorizadas, cada una con su dato, su razonamiento, el impacto esperado y la prioridad.
// En lanzamientos es también la tarea de preparación «Analizar con Claude el lanzamiento anterior» (PLANTILLA en tareas.js).

const dia = (s) => String(s || '').slice(0, 10);

// El lanzamiento a analizar y con cuáles compararlo.
//   lanzamientos: [[código, lanzamiento], …] del mismo embudo · actual: código del que está abierto · hoy: AAAA-MM-DD
// Si el abierto ya cerró el carrito, se analiza él; si no, el último que ya cerró antes (el que hay que estudiar
// al preparar el siguiente). → { objetivo: [código, l] | null, anteriores: [[código, l], …] (hasta 2), cerrado: bool }
export function lanzamientoAAnalizar(lanzamientos = [], actual = '', hoy = '') {
  const cierre = (l) => dia(l.cierreCarrito) || l.fechaDirecto || '';
  const orden = [...lanzamientos].sort((a, b) => String(cierre(b[1]) || b[1].inicioCaptacion || '').localeCompare(String(cierre(a[1]) || a[1].inicioCaptacion || '')));
  const cerrados = orden.filter(([, l]) => cierre(l) && cierre(l) < hoy);
  const act = orden.find(([c]) => c === actual);
  const objetivo = act && cerrados.includes(act) ? act : cerrados.find(([c]) => c !== actual) || null;
  if (!objetivo) return { objetivo: null, anteriores: [], cerrado: false };
  const i = cerrados.indexOf(objetivo);
  return { objetivo, anteriores: cerrados.slice(i + 1, i + 3), cerrado: objetivo[0] === actual };
}

// Fases que se analizan en cada tipo de embudo (lo que hay que mirar en cada una).
export const FASES = {
  lanzamientos: [
    ['Captación', 'anuncios → página de registro → registro: visitantes y conversión de la página de registro, su mapa de calor (¿ven el formulario?, móvil frente a ordenador), CPL y CPL del tráfico frío, frío frente a templado, origen (publicidad / orgánico) y cómo convierte cada uno, ritmo de registros frente al objetivo'],
    ['Bienvenida y comunidad', 'página de gracias (¿pasan de ella?), unión al grupo de WhatsApp (personas en el grupo ÷ registros), encuesta (quién la rellena y cuánto más compra), mensajes 1:1 del setter (contactadas y su conversión)'],
    ['Calentamiento', 'clases o preclase (cuántos las ven, recorrido de páginas preclase/acceso), entrada VIP y bumps (cuántas, cuánto más compran), emails y mensajes del grupo de calentamiento'],
    ['Evento', 'quién pulsa el enlace, entra al directo, se queda hasta la oferta o solo ve la grabación, y cuánto compra cada grupo; en varios vídeos, cada uno'],
    ['Carrito y venta', 'página de venta (visitas, hasta dónde bajan, si ven el precio y el botón, compradores frente a no compradores), página de pago (inicio de pago y abandono), ventas por momento (día del directo y resto), pago único / fraccionado, llamadas de valoración y setter, emails de carrito'],
  ],
  vsl: [
    ['Tráfico y captación', 'anuncios → página del vídeo → registro: visitantes, conversión, mapa de calor, CPL, origen'],
    ['Consumo del vídeo', 'cuántos lo ven y cuántos llegan al final (y hasta dónde bajan en la página del vídeo)'],
    ['Llamada', 'cuántos agendan, cuántos se presentan y compran (si hay llamadas)'],
    ['Compra', 'ventas, CAC, ROAS y página de compra (visitas, mapa de calor, abandono)'],
  ],
  directa: [
    ['Tráfico', 'anuncios y origen de las visitas: CPC, CTR, de dónde llegan'],
    ['Página de venta', 'visitantes, hasta dónde bajan, qué zonas miran y dónde hacen clic, móvil frente a ordenador, conversión'],
    ['Pago, bumps y upsells', 'paso a la página de pago, abandono, % que añade cada bump o upsell'],
    ['Compra y rentabilidad', 'ventas, ticket medio, CPA frente al objetivo, ROAS real'],
  ],
  meteorico: [
    ['Calentamiento', 'mensajes y emails antes de abrir; a quién se le ofrece'],
    ['Oferta', 'página de la oferta: visitas, hasta dónde bajan, si ven el precio y el botón'],
    ['Pago y cierre', 'página de pago, ventas por momento (apertura, últimas horas), compradores y facturación'],
  ],
};
const TIPO_TXT = { lanzamientos: 'lanzamiento', vsl: 'embudo VSL (vídeo de venta)', directa: 'embudo de venta directa (low ticket)', meteorico: 'meteórico (oferta relámpago)' };

// ctx: { tipo ('lanzamientos' por defecto), cliente: { id, nombre }, producto,
//   lanzamiento: objetivo: [código, l], anteriores: [[código, l], …], siguiente: { code, name } | null
//   vsl / directa: embudo: { id, nombre }   ·   meteorico: meteorico: { code, name } }
export function promptAnalisis(ctx = {}) {
  const tipo = FASES[ctx.tipo] ? ctx.tipo : 'lanzamientos';
  const lanz = tipo === 'lanzamientos';
  const [code, l = {}] = ctx.objetivo || [];
  const cli = ctx.cliente || {};
  const nombre = (c, x) => `«${x?.name || c}» (código ${c})`;
  const fechas = (x) => [x.inicioCaptacion && `captación desde ${x.inicioCaptacion}`, x.fechaDirecto && `directo ${x.fechaDirecto}`, dia(x.cierreCarrito) && `cierre ${dia(x.cierreCarrito)}`].filter(Boolean).join(', ');
  const ant = ctx.anteriores || [];
  const pago = lanz && l.entradaPago === true;
  const c = code || 'a analizar';
  const emb = ctx.embudo || {};
  const met = ctx.meteorico || {};
  const ref = lanz ? `lanzamiento: "${c}"` : tipo === 'meteorico' ? `lanzamiento: "${met.code || '?'}"` : `embudo: "${emb.id || '?'}"`;
  const que = lanz ? `el lanzamiento ${code ? nombre(code, l) : 'más reciente que ya haya cerrado'}`
    : tipo === 'meteorico' ? `el meteórico «${met.name || met.code || ''}»${met.code ? ` (código ${met.code})` : ''}`
      : `el ${TIPO_TXT[tipo]} «${emb.nombre || emb.id || ''}»${emb.id ? ` (id ${emb.id})` : ''}`;
  const para = lanz ? `para decidir qué cambiar en el siguiente${ctx.siguiente ? `, ${nombre(ctx.siguiente.code, ctx.siguiente)}` : ''}` : 'para decidir qué cambiar desde ya';
  const fases = FASES[tipo];
  const pasos = [
    `ver_embudos${cli.id ? ` (cliente: "${cli.id}")` : ''}: el embudo, sus fechas, precios y estado.`,
    `analisis_por_fases (${ref}${lanz || tipo === 'meteorico' ? '' : ', periodo: "30d" y después "90d" para ver la tendencia'}): ES LA BASE DEL ANÁLISIS. Todos los datos fase a fase con sus tasas de paso y el lift (cuánto más compra quien hace cada cosa), las visitas de cada página, el recorrido de una página a otra, de dónde llegan, móvil u ordenador y el mapa de calor (hasta dónde bajan, qué zona miran más, dónde hacen clic, compradores frente a no compradores).`,
    `decisiones${lanz || tipo === 'meteorico' ? '' : ` (embudo: "${emb.id || '?'}")`}: lo que ya se ha decidido y probado, con su IMPACTO MEDIDO (antes frente a después). No propongas otra vez lo que ya falló sin explicar qué cambia; apóyate en lo que funcionó.`,
    lanz
      ? `metricas_embudo del lanzamiento ${c}${ant.length ? ` y de ${ant.map(([x, y]) => nombre(x, y)).join(' y ')} para comparar` : ' (y del anterior, si lo hay, para comparar)'}; y analisis_por_fases de ${ant.length ? 'esos anteriores' : 'el anterior'} para comparar fase a fase.`
      : tipo === 'meteorico' ? 'metricas_embudo del lanzamiento al que va ligado el meteórico, si lo hay.' : `metricas_embudo (embudo: "${emb.id || '?'}", periodo 30d y 90d).`,
    `anuncios_que_venden (${lanz ? c : tipo === 'meteorico' ? 'del lanzamiento al que va ligado, si lo hay' : `embudo: "${emb.id || '?'}"`}): gasto y VENTAS REALES por campaña, conjunto y anuncio (ROAS real, coste por venta, ROAS de Meta para comparar). ES LA BASE DE QUÉ ESCALAR.`,
    ...(lanz ? [
      `perfil_comprador (${c}): en qué se diferencia quien compró de quien no (qué hizo, qué respondió en la encuesta y por qué anuncio llegó). ES LA BASE DEL AVATAR COMPRADOR.`,
      `encuesta_para_copy (${c}): el lenguaje literal de las compradoras ([COMPRÓ]) frente al resto.`,
      `emails_lanzamiento (${c}): resultados de cada email y asuntos ganadores.`,
      `datos_informe (${c}): las llamadas de valoración por fase (resultados y motivos de no compra).`,
      `tareas_lanzamiento (${c}, incluir_hechas: true): qué se hizo tarde o quedó sin hacer.`,
    ] : []),
    `marca_y_narrativa (${lanz ? c : tipo === 'meteorico' ? met.code || '' : `embudo: "${emb.id || '?'}"`}): la ficha de marca, producto y avatar${lanz ? ' y la narrativa' : ''}, para juzgar el mensaje.`,
  ];
  return [
    `Eres director de ${lanz ? 'lanzamientos digitales' : 'embudos de venta'}, media buyer de Meta Ads, experto en conversión (CRO) y analista de marketing de respuesta directa. Vamos a analizar A FONDO y FASE A FASE ${que} de ${cli.nombre || 'la marca'}${ctx.producto ? ` (programa «${ctx.producto}»)` : ''}${pago ? ', un LANZAMIENTO DE PAGO (la entrada al evento se paga)' : ''} ${para}. Quiero: 1) cada fase del embudo con sus datos, QUÉ FUNCIONA (mantener) y QUÉ NO (cambiar), 2) el CUELLO DE BOTELLA (la fase que más ventas está costando), 3) QUIÉN COMPRA (el avatar comprador), 4) QUÉ ANUNCIOS LO TRAEN (para escalarlos), 5) qué cambiar en cada PÁGINA según sus visitas y su mapa de calor y 6) mejoras concretas y priorizadas, cada una con el dato que la justifica.`,
    '',
    'PASO 1 · RECOGE LOS DATOS con el conector «Dashboard Datos» (no inventes nada: si una herramienta falla o falta un dato, dilo y sigue):',
    ...pasos.map((t, i) => `${i + 1}. ${t}`),
    'Si tienes el conector de Meta Ads, úsalo solo para completar (creatividades, textos, públicos y frecuencia de los anuncios ganadores); las ventas reales salen de AlquimIA, no del píxel.',
    lanz && code ? `\nFechas del lanzamiento analizado: ${fechas(l) || '(ver en ver_embudos)'}.${ant.length ? ` Anteriores: ${ant.map(([x, y]) => `${x} (${fechas(y) || 'sin fechas'})`).join('; ')}.` : ''}` : '',
    '',
    'PASO 2 · EL ANÁLISIS, en español de España, con estos apartados y títulos claros. Usa SOLO los datos que sirven para tomar una decisión: si un dato no cambia ninguna decisión, no lo comentes.',
    `1. RESUMEN EJECUTIVO (6 líneas): resultado frente a los objetivos${lanz ? ' y frente al lanzamiento anterior' : ' y frente al periodo anterior'}, el cuello de botella, quién compra en una frase, el anuncio que más ventas trae, la página que más ventas pierde y tu veredicto.`,
    `2. CUADRO DE MANDO: tabla con métrica · ${lanz ? 'este lanzamiento · anterior' : 'últimos 30 días · 90 días'} · variación · objetivo · valoración (✅/⚠️/❌). Incluye las tasas de paso de cada fase, inversión, CPL, CAC, ventas, facturación y ROAS REAL frente al ROAS de Meta.${pago ? ' Y, al ser de pago: entradas vendidas, coste por entrada, ROAS de las entradas, ticket medio con bumps y paso de la entrada al programa.' : ''}`,
    `3. ANÁLISIS FASE A FASE (lo más importante). Para CADA una de estas fases: ${fases.map(([f], i) => `${i + 1}) ${f}`).join(' · ')}:`,
    ...fases.map(([f, mira], i) => `   ${i + 1}) ${f.toUpperCase()}: mira ${mira}.`),
    '   En cada fase, con este formato:',
    '   - Datos clave: tabla corta con las cifras y la tasa de paso a la siguiente fase (y frente a la referencia, si la hay).',
    '   - ✅ Qué funciona (mantener) y por qué, con el dato.',
    '   - ❌ Qué no funciona y por qué, con el dato (separa DATO de HIPÓTESIS).',
    '   - 🎯 Mejoras de esta fase: qué cambiar exactamente, el impacto esperado (qué métrica y cuánto) y el esfuerzo.',
    '   Termina el apartado con EL CUELLO DE BOTELLA: la fase que más ventas está costando y cuántas ventas más habría con una mejora realista de esa tasa de paso (haz la cuenta).',
    '4. PÁGINAS (visitas y mapa de calor): para cada página del recorrido, visitantes únicos, % que pasa a la siguiente, de dónde llegan, móvil frente a ordenador, hasta dónde bajan, qué zona miran más y dónde hacen clic; y qué ven los compradores que los demás no. Di qué cambiar en cada una (subir el botón o el precio a donde sí llegan, acortar, reordenar bloques, versión móvil…) y avisa de las páginas sin datos (les falta el código de AlquimIA).',
    '5. ANUNCIOS Y CONJUNTOS QUE TRAEN COMPRADORES (para escalar), con anuncios_que_venden:',
    '   - Tabla ordenada por ingresos reales: gasto · ventas reales · coste por venta · ROAS real · ROAS de Meta · decisión (ESCALAR / MANTENER / REVISAR / APAGAR).',
    '   - ESCALAR: cuáles, cuánto subir el presupuesto y a qué ritmo (p. ej. +20-30 % cada 3-4 días mientras el ROAS real aguante), si duplicar o abrir públicos parecidos.',
    '   - REPLICAR: qué tienen en común los ganadores (gancho, formato, ángulo, perfil al que hablan) y 3 anuncios nuevos inspirados en ellos, con su gancho y su primera frase.',
    '   - APAGAR o CAMBIAR: los que gastan sin traer compradores aunque Meta diga que van bien (ROAS de Meta alto con ROAS real bajo = registros baratos que no compran).',
    '   - PÚBLICOS: audiencias que crear (parecidas a compradores, a quien se quedó hasta la oferta o vio el vídeo entero) y a qué evento optimizar.',
    '   - Avisa de las ventas sin origen y de las muestras pequeñas: con menos de 3 ventas, un anuncio no se juzga.',
    lanz
      ? '6. AVATAR COMPRADOR: con perfil_comprador y encuesta_para_copy, de 2 a 4 perfiles de comprador. Para cada uno: nombre corto y % de las ventas (di cómo lo estimas); cómo es (situación, dolor, deseo, objeción, lo que le hizo decidirse) con frases literales de la encuesta; qué hizo en cada fase (WhatsApp, encuesta, clases, directo, VIP, página de venta, llamada) y qué conductas multiplican la compra (lift); por qué anuncios llegó; cómo reconocerlo pronto y qué mensaje, anuncio y oferta le habla mejor. Añade el ANTI-PERFIL (se registra pero no compra) y cómo dejar de pagar por traerlo.'
      : '6. AVATAR COMPRADOR: con la ficha de marca y avatar, lo que dicen los datos (qué anuncios y orígenes traen compradores, qué hacen en las páginas quienes compran) y, si existe, la encuesta: quién compra, su dolor, su deseo y su objeción, y qué mensaje le habla mejor. Di qué falta para conocerlo mejor (p. ej. una encuesta en el registro).',
    '7. RESUMEN DE QUÉ FUNCIONA (mantener) y QUÉ NO (cambiar o quitar): dos listas, cada punto con su dato y su fase.',
    `8. MEJORAS PRIORIZADAS: entre 10 y 15, ordenadas por prioridad, cubriendo todas las fases, las páginas, los anuncios y el mensaje. Para cada una: qué cambiar exactamente · por qué (el dato y tu razonamiento) · impacto esperado (qué métrica y cuánto) · esfuerzo (bajo / medio / alto) · prioridad (ICE del 1 al 10) · cómo medir si funcionó.${lanz ? ' Cubre también oferta, precio y bumps, emails y WhatsApp, setter, llamadas, carrito y equipo, si los datos lo justifican.' : ''}`,
    lanz ? '9. OBJETIVOS PARA EL PRÓXIMO LANZAMIENTO: registros, CPL, tasa de cada fase, inversión, ventas, facturación y ROAS real, razonados con este y los anteriores (realistas, no optimistas), y cuánto de la inversión poner en los conjuntos ganadores.' : '9. OBJETIVOS PARA LOS PRÓXIMOS 30 DÍAS: tasa de cada fase, CPL, CAC, ventas y ROAS real, razonados con la tendencia (realistas, no optimistas), y cuánto invertir en los conjuntos ganadores.',
    '10. TRES EXPERIMENTOS A/B: hipótesis, qué se prueba (anuncio, página —AlquimIA tiene test A/B de páginas—, oferta o mensaje), métrica de éxito y cuánto tráfico hace falta para fiarse.',
    lanz ? '11. CHECKLIST DE PREPARACIÓN: 10 tareas concretas para el próximo lanzamiento, con quién (rol) y cuándo (días antes de la captación), listas para copiarlas en Plan → Tareas.' : '11. PLAN DE ACCIÓN: las 10 tareas de las próximas dos semanas, con quién (rol) y cuándo.',
    '12. DATOS QUE FALTAN: qué no se ha podido medir (páginas sin el código de AlquimIA, grupo de WhatsApp sin SendFlow, sin etiqueta de encuesta, ventas sin origen…), qué decisión impide y cómo arreglarlo.',
    '13. ANOTAR LAS DECISIONES: al final, pregúntame cuáles de tus mejoras aplico. Por cada una que apruebe, anótala con anotar_decision (qué, por qué, embudo, la métrica que debe mover y cuánto se espera) para que AlquimIA mida su impacto. No anotes nada que no haya aprobado.',
    '',
    'Reglas: cada afirmación y cada recomendación ligada a un dato de AlquimIA (nada genérico), diciendo de qué herramienta sale; usa el ROAS REAL de AlquimIA para decidir, no el de Meta; avisa si una muestra es pequeña (menos de 30 personas en un grupo o de 3 ventas); no confundas correlación con causa; nada de datos personales; si algo no se puede saber con los datos, dilo y propón cómo medirlo.',
  ].filter((v) => v !== '').join('\n').replace(/\n{3,}/g, '\n\n');
}
