// Herramientas del conector de Claude (/api/mcp). Solo lectura, salvo «guardar_borrador_email» (📬 Email diario: deja un
// borrador, nunca aprueba ni envía), «guardar_fase_montaje» (🚀 Montaje: deja lo hecho de una fase para revisar, nunca
// la aprueba) y «actualizar_encargo» (🤖 dice cómo va un encargo de Crear con IA); las que escriben llevan `escribe: true`. Cada una corre en el cliente elegido
// con la sesión de quien conectó (mismos permisos que en el dashboard) y nunca devuelve emails ni teléfonos de leads.
import { getConfig } from './config-store.js';
import { preguntasDe } from '../public/js/encuesta.js';
import { resumenEmbudo, metricasLanzamiento } from './resumen.js';
import { cacheCompartida } from './store.js';
import { getTareas, asignadoLabel } from './tareas.js';
import { listUsers } from './users.js';
import { getRoles } from './roles.js';
import { listaEmails, statsEmails, MAX_TANDA } from './emails.js';
import { componerEmails } from '../public/js/emails.js';
import { embudoDe } from './embudos.js';
import { clienteActual } from './cliente.js';
import { tienePermiso } from './auth.js';
import { ROL_CLIENTE } from '../public/js/roles.js';
import { resumenEncuesta } from '../public/js/metrics.js';
import { promptEncuesta } from '../public/js/encuesta-ia.js';
import { contextoMarca, disenoTexto, productoDeEmbudo, nombreDeProducto } from '../public/js/marca.js';
import { bloqueNarrativa, sanitizeNarrativa } from '../public/js/narrativa.js';
import { calendarioEmails, asuntosGanadores } from '../public/js/emails-ia.js';
import { nombreProducto } from '../public/js/producto.js';
import { FORMATOS } from '../public/js/videos.js';
import { dayInMadrid } from '../public/js/scoring.js';
import { leerJSON } from './store.js';
import { destinatariosInforme } from './informes-config.js';
import { enlaceInforme } from './informe-envio.js';
import { RESULTADOS, MOTIVOS } from '../public/js/llamadas.js';
import { perfilComprador, rankingAnuncios } from '../public/js/perfil-comprador.js';
import { ventasEnArbol } from '../public/js/origen.js';
import { arbolPublicidad } from '../public/js/publicidad.js';
import { campanasDeEmbudo } from './publicidad.js';
import { publicidadMeta, metaConfigured } from './meta.js';
import { ventasAtribuidas } from './ventas-reales.js';
import { esDePago } from '../public/js/pago-lanzamiento.js';
import { conEmailDiario, esDia, sumarDias } from '../public/js/email-diario.js';
import { contextoParaIA, guardarEmail, hoyMadrid } from './email-diario.js';
import { leerLotes, marcarLote } from '../handlers/fabrica.js';
import { instruccionesLote, carpetaLote, promptVariacion } from '../public/js/fabrica.js';
import { contextoMontaje, guardarFase, montajesQueEsperan } from './montaje.js';
import { encargosPendientes, actualizarEncargo } from './encargos.js';
import { leerMarca, textosDocs } from './marca.js';
import { datosPorFases } from './analisis-fases.js';
import { leerDecisiones, guardarDecision, impactoDecision } from './decisiones.js';
import { TIPOS as TIPOS_DECISION, METRICAS as METRICAS_DECISION, metrica as metricaDecision } from '../public/js/decisiones.js';
import { rangoDe as rangoPreset } from '../public/js/visitas.js';
import { USOS_DOC } from '../public/js/marca.js';
import { FASES as FASES_MONTAJE } from '../public/js/montaje.js';

// Lo que devuelve cada herramienta entra en el contexto de Claude (tokens): como mucho 60.000 caracteres y en JSON compacto.
export const MAX_SALIDA = 60_000;
const hoy = () => dayInMadrid(new Date().toISOString());
const fallo = (msg) => Object.assign(new Error(msg), { publico: msg });
const CLIENTE = { type: 'string', description: 'Id del cliente (ver «ver_embudos»). Si no se indica, el principal o el único al que tienes acceso.' };
const LANZ = { type: 'string', description: 'Código del lanzamiento (ver «ver_embudos»). Si no se indica, el último que ha empezado.' };

function estado(l, d = hoy()) {
  const cierre = String(l.cierreCarrito || '').slice(0, 10);
  if (cierre && d > cierre) return 'cerrado';
  if (l.fechaDirecto && d >= l.fechaDirecto) return 'carrito';
  if (l.inicioCaptacion && d >= l.inicioCaptacion) return 'captación';
  return 'preparación';
}

// Lanzamiento pedido o el último que ya ha empezado (si no hay, el más reciente).
function lanzamientoDe(config, code) {
  if (code) {
    if (!config.launches?.[code]) throw fallo(`No existe el lanzamiento «${code}». Usa «ver_embudos» para ver los códigos.`);
    return code;
  }
  const d = hoy();
  const todos = Object.entries(config.launches || {}).sort((a, b) => String(b[1].inicioCaptacion || '').localeCompare(String(a[1].inicioCaptacion || '')));
  const c = (todos.find(([, l]) => l.inicioCaptacion && l.inicioCaptacion <= d) || todos[0])?.[0];
  if (!c) throw fallo('Este cliente no tiene lanzamientos.');
  return c;
}

const sinClienteRol = (s) => { if (s.role === ROL_CLIENTE) throw fallo('Tu acceso es de solo lectura del resumen: esta consulta no está disponible.'); };
const conPermiso = (s, p) => { sinClienteRol(s); if (!tienePermiso(s, p)) throw fallo('Tu rol no tiene acceso a esto en AlquimIA.'); };

async function marcaPara(config, embudoId) {
  const m = await leerMarca();
  const producto = productoDeEmbudo(m, embudoId);
  return { m, producto, nombre: producto ? nombreDeProducto(producto) : nombreProducto(config) };
}

export const TOOLS = [
  {
    name: 'ver_embudos',
    title: 'Ver clientes, embudos y lanzamientos',
    description: 'Lista los clientes a los que tienes acceso y, del elegido, sus embudos y lanzamientos (código, fechas, estado, formato, precios y narrativa). Empieza por aquí para saber qué códigos usar en el resto de herramientas.',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, todos: { type: 'boolean', description: 'También los lanzamientos antiguos (por defecto, los 6 más recientes).' } }, additionalProperties: false },
    async run(args, { s, clientes }) {
      const config = await getConfig();
      const d = hoy();
      const lanz = Object.entries(config.launches || {}).map(([code, l]) => ({
        code, nombre: l.name || code, embudo: l.embudo || '', formato: FORMATOS[l.formato || 'webinar']?.label || 'Webinar', estado: estado(l, d),
        captacion: [l.inicioCaptacion || '', l.finCaptacion || ''], directo: l.fechaDirecto ? `${l.fechaDirecto} ${l.horaDirecto || ''}`.trim() : '',
        carrito: [String(l.aperturaCarrito || '').replace('T', ' '), String(l.cierreCarrito || '').replace('T', ' ')],
        precioPrograma: Number(l.precioPrograma) || null, precioVip: Number(l.precioVip) || null, narrativa: l.narrativa?.titulo || '',
      })).sort((a, b) => String(b.captacion[0]).localeCompare(String(a.captacion[0])));
      const lanzVer = args.todos ? lanz : lanz.slice(0, 6);
      return {
        hoy: d, tu: { nombre: s.user?.nombre || '', rol: s.role },
        cliente: { id: clienteActual().id, nombre: clienteActual().nombre, producto: nombreProducto(config) },
        otrosClientes: clientes.filter((c) => c.id !== clienteActual().id).map((c) => ({ id: c.id, nombre: c.nombre })),
        embudos: (config.embudos || []).map((e) => ({ id: e.id, nombre: e.nombre, tipo: e.tipo })),
        lanzamientos: s.role === ROL_CLIENTE ? lanzVer.map(({ code, nombre, embudo, estado: est, directo }) => ({ code, nombre, embudo, estado: est, directo })) : lanzVer,
        ...(lanz.length > lanzVer.length ? { masLanzamientos: `Hay ${lanz.length - lanzVer.length} lanzamientos más antiguos: pide «todos: true» para verlos.` } : {}),
        meteoricos: Object.entries(config.meteoricos || {}).map(([code, x]) => ({ code, nombre: x.name || code, apertura: x.apertura || '', cierre: x.cierre || '' })),
      };
    },
  },
  {
    name: 'metricas_embudo',
    title: 'Métricas de un lanzamiento o embudo',
    description: 'Cifras de un lanzamiento (registros, VIP, ventas, facturación, inversión, ROAS, CPL, CAC, embudo de conversión, objetivos y próximos hitos) o de una VSL / venta directa en un periodo. Las mismas que AlquimIA, sin datos personales.',
    inputSchema: {
      type: 'object',
      properties: { cliente: CLIENTE, lanzamiento: LANZ, embudo: { type: 'string', description: 'Id del embudo (para VSL o venta directa).' }, periodo: { type: 'string', enum: ['hoy', '7d', '30d', '90d', 'mes-actual', 'mes-pasado'], description: 'Solo VSL / venta directa. Por defecto 30d.' } },
      additionalProperties: false,
    },
    async run(args, { s }) {
      if (!tienePermiso(s, ['metricas', 'resumen'])) throw fallo('Tu rol no tiene acceso a las métricas.');
      const config = await getConfig();
      let embudo = args.embudo || '';
      let l = '';
      if (!embudo || config.embudos?.find((e) => e.id === embudo)?.tipo === 'lanzamientos') {
        l = lanzamientoDe(config, args.lanzamiento);
        embudo = config.launches[l].embudo || config.embudos?.find((e) => e.tipo === 'lanzamientos')?.id || '';
      }
      return resumenEmbudo({ embudo, l, periodo: args.periodo || '30d' });
    },
  },
  {
    name: 'analisis_por_fases',
    title: 'Datos del embudo fase a fase (para analizarlo)',
    description: 'Todo lo que AlquimIA sabe de un embudo para decidir, ordenado por fases y con tasas de paso y cuánto más compra quien hace cada cosa (lift). Lanzamiento: captación (registros, visitantes y conversión de la página de registro, frío/templado, origen, CPL, ROAS, CAC), comunidad (personas en el grupo de WhatsApp de SendFlow, encuesta, mensajes 1:1 del setter), calentamiento (clases, VIP, bumps), evento (enlace, directo, hasta la oferta, grabación, por vídeo) y carrito (página de venta, inicio de pago, ventas, pago único/fraccionado, llamadas, objetivos, temperatura del lead). VSL, venta directa y meteórico: sus KPIs y su embudo paso a paso. En todos: visitantes únicos de cada página, el recorrido de una página a otra, de dónde llegan, móvil u ordenador y el mapa de calor (hasta dónde bajan, qué zona miran más, clics; compradores frente a no compradores). Sin datos personales.',
    inputSchema: {
      type: 'object',
      properties: { cliente: CLIENTE, lanzamiento: { type: 'string', description: 'Código del lanzamiento o del meteórico (por defecto, el lanzamiento en curso o el último).' }, embudo: { type: 'string', description: 'Id del embudo (para VSL o venta directa).' }, periodo: { type: 'string', enum: ['7d', '30d', '90d'], description: 'Solo VSL / venta directa. Por defecto 30d.' } },
      additionalProperties: false,
    },
    async run(args, { s }) {
      if (!tienePermiso(s, ['metricas'])) throw fallo('Tu rol no tiene acceso a las métricas.');
      const config = await getConfig();
      const e = args.embudo ? config.embudos?.find((x) => x.id === args.embudo) : null;
      if (args.embudo && !e) throw fallo(`No existe el embudo «${args.embudo}».`);
      if (e && e.tipo !== 'lanzamientos' && e.tipo !== 'meteorico') return datosPorFases({ embudo: e.id, periodo: args.periodo || '30d', hoy: hoy() });
      if (args.lanzamiento && config.meteoricos?.[args.lanzamiento]) return datosPorFases({ code: args.lanzamiento, hoy: hoy() });
      if (e?.tipo === 'meteorico') {
        const m = Object.entries(config.meteoricos || {}).filter(([, x]) => x.embudo === e.id).sort((a, b) => String(b[1].apertura || '').localeCompare(String(a[1].apertura || '')))[0];
        if (!m) throw fallo('Este embudo no tiene meteóricos.');
        return datosPorFases({ code: m[0], hoy: hoy() });
      }
      return datosPorFases({ code: lanzamientoDe(config, args.lanzamiento), hoy: hoy() });
    },
  },
  {
    name: 'decisiones',
    title: 'Decisiones tomadas y su impacto',
    description: 'Las decisiones que se han tomado en el cliente (AlquimIA → ⚖️ Decisiones): qué se decidió, por qué, en qué embudo, qué número debía mover y cuánto, su estado (probando, funciona, no funciona, descartada), lo aprendido y su IMPACTO MEDIDO por AlquimIA (el número en los días de antes frente a los de después, con su veredicto). Úsala antes de analizar o proponer cambios: para no repetir lo que ya falló y apoyarte en lo que funcionó.',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, embudo: { type: 'string', description: 'Solo las de este embudo (id).' }, estado: { type: 'string', enum: ['probando', 'funciona', 'no-funciona', 'descartada'] } }, additionalProperties: false },
    async run(args, { s }) {
      if (!tienePermiso(s, ['metricas', 'config'])) throw fallo('Tu rol no tiene acceso a las decisiones.');
      const lista = (await leerDecisiones()).filter((d) => (!args.embudo || d.embudo === args.embudo) && (!args.estado || d.estado === args.estado));
      const out = [];
      for (const [i, d] of lista.slice(0, 40).entries()) {
        const m = metricaDecision(d.metrica);
        // El impacto de las 12 más recientes (cada medida puede consultar Meta).
        const imp = i < 12 ? await impactoDecision(d).catch(() => null) : null;
        out.push({ id: d.id, fecha: d.fecha, titulo: d.titulo, porque: d.porque, tipo: TIPOS_DECISION.find((t) => t.id === d.tipo)?.label || d.tipo, embudo: d.embudo || '(todo el cliente)', lanzamiento: d.code || '', metrica: m.id === 'manual' ? d.manual?.nombre || 'número manual' : m.label, esperado: d.esperado, estado: d.estado, aprendizaje: d.aprendizaje, origen: d.origen,
          ...(imp ? { impacto: { antes: imp.antes, despues: imp.despues, veredicto: imp.veredicto?.label, cambio: imp.veredicto?.pctTxt || '', periodos: imp.periodos, ...(imp.nota ? { nota: imp.nota } : {}) } } : {}) });
      }
      return { total: lista.length, decisiones: out };
    },
  },
  {
    name: 'anotar_decision',
    title: 'Anotar una decisión',
    escribe: true,
    description: 'Anota en AlquimIA (⚖️ Decisiones) una decisión que la persona ha APROBADO: qué se decide, por qué (el dato), en qué embudo, qué número debería mover y cuánto se espera, y desde qué día. AlquimIA medirá sola su impacto (los días de antes frente a los de después). Úsala solo cuando la persona diga que sí a una propuesta.',
    inputSchema: {
      type: 'object',
      properties: {
        cliente: CLIENTE,
        titulo: { type: 'string', description: 'Qué se decide, en una frase (p. ej. «Subir el presupuesto del conjunto Testimonios un 25 %»).' },
        porque: { type: 'string', description: 'Por qué: el dato que lo justifica.' },
        tipo: { type: 'string', enum: TIPOS_DECISION.map((t) => t.id) },
        embudo: { type: 'string', description: 'Id del embudo (vacío: todo el cliente).' },
        lanzamiento: { type: 'string', description: 'Código del lanzamiento, si es de uno.' },
        metrica: { type: 'string', enum: METRICAS_DECISION.map((m) => m.id), description: 'Qué número debería mover (manual: otro que no mide AlquimIA).' },
        esperado: { type: 'string', description: 'Cuánto se espera (p. ej. «−20 %», «de 4 € a 3 €»).' },
        fecha: { type: 'string', description: 'Desde qué día se aplica (AAAA-MM-DD; por defecto hoy).' },
        dias: { type: 'number', description: 'Días antes y después para medir (3-60; por defecto 7).' },
      },
      required: ['titulo', 'porque', 'metrica'],
      additionalProperties: false,
    },
    async run(args, { s }) {
      if (!tienePermiso(s, ['metricas', 'config'])) throw fallo('Tu rol no puede anotar decisiones.');
      const d = await guardarDecision({ titulo: args.titulo, porque: args.porque, tipo: args.tipo, embudo: args.embudo || '', code: args.lanzamiento || '', metrica: args.metrica, esperado: args.esperado, fecha: args.fecha, ventana: args.dias, origen: 'claude' }, 'Claude');
      return { ok: true, decision: { id: d.id, titulo: d.titulo, fecha: d.fecha, dias: d.ventana }, nota: `Anotada. AlquimIA medirá su impacto a partir del ${d.fecha}.` };
    },
  },
  {
    name: 'encuesta_para_copy',
    title: 'Encuesta: respuestas abiertas para sacar patrones y ganchos',
    description: 'Las respuestas de la encuesta de un lanzamiento listas para analizar: % de las preguntas de opciones y todas las respuestas de texto libre (anónimas, agrupadas, [COMPRÓ] en las de quien compró), con la ficha de marca/avatar, la narrativa y la guía del análisis (patrones, compradoras frente al resto, lenguaje literal del avatar, ganchos para anuncios, emails, WhatsApp y páginas). Ideal en el cierre del lanzamiento.',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, lanzamiento: LANZ }, additionalProperties: false },
    async run(args, { s }) {
      conPermiso(s, ['leads', 'avatar', 'metricas']);
      const config = await getConfig();
      const code = lanzamientoDe(config, args.lanzamiento);
      const l = config.launches[code];
      if (!preguntasDe(config, code).length) throw fallo('Este lanzamiento no tiene preguntas de encuesta configuradas.');
      // Cacheado 30 min y SIN nombres: descarga todos los registrados del lanzamiento.
      const r = await cacheCompartida(`mcp-encuesta|${code}`, 30 * 60_000, async () => {
        const { leads } = await metricasLanzamiento(config, code);
        const x = resumenEncuesta(leads, preguntasDe(config, code));
        return { ...x, preguntas: x.preguntas.map((q) => ({ ...q, libres: q.libres.map((y) => ({ texto: y.texto, compra: y.compra })) })) };
      });
      const mp = await marcaPara(config, l.embudo);
      return promptEncuesta(r, {
        marca: clienteActual().nombre, producto: mp.nombre, lanzamiento: l.name || code,
        contexto: contextoMarca(mp.m, mp.producto), narrativa: bloqueNarrativa(l.narrativa, 'anuncios'),
      }).prompt;
    },
  },
  {
    name: 'marca_y_narrativa',
    title: 'Ficha de marca, avatar y narrativa',
    description: 'La ficha de marca, producto y avatar del cliente (tono, cliente ideal, dolores, deseos, objeciones, oferta…), su estilo visual y, si se indica un lanzamiento, su narrativa (la gran idea de la que sale todo el copy y el diseño). Úsala antes de escribir cualquier copy.',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, lanzamiento: LANZ, embudo: { type: 'string', description: 'Id del embudo (si no hay lanzamiento).' } }, additionalProperties: false },
    async run(args, { s }) {
      sinClienteRol(s);
      const config = await getConfig();
      const code = args.lanzamiento || (args.embudo ? '' : lanzamientoDe(config, ''));
      if (code && !config.launches?.[code]) throw fallo(`No existe el lanzamiento «${code}».`);
      const l = code ? config.launches[code] : null;
      const mp = await marcaPara(config, args.embudo || l?.embudo || '');
      const ficha = contextoMarca(mp.m, mp.producto);
      const n = sanitizeNarrativa(l?.narrativa);
      return [
        `# ${clienteActual().nombre} · ${mp.nombre}${l ? ` · lanzamiento «${l.name || code}»` : ''}`,
        '', '## Ficha de marca, producto y avatar', ficha || '(Sin ficha: falta el cuestionario de marca en Equipo → Marca y avatar.)',
        disenoTexto(mp.m) ? `\n## Estilo visual\n${disenoTexto(mp.m)}` : '',
        l ? `\n## Narrativa del lanzamiento\n${n?.texto ? `${n.titulo ? `«${n.titulo}»\n` : ''}${n.texto}` : '(Este lanzamiento no tiene narrativa todavía.)'}` : '',
      ].filter((x) => x !== '').join('\n');
    },
  },
  {
    name: 'datos_informe',
    title: 'Datos para el informe del cliente',
    description: 'Todo lo que hace falta para preparar y enviar el informe de un lanzamiento: a quién se manda (nombre y email de las personas con el rol «Cliente» y de los destinatarios añadidos en AlquimIA), los colores, tipografías y logo de la marca, las fechas de cada fase (captación, directo y carrito) y las llamadas de valoración por fase (resultado y motivos de no compra, sin datos de los leads). Las cifras del lanzamiento, con «metricas_embudo».',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, lanzamiento: LANZ }, additionalProperties: false },
    async run(args, { s, origin }) {
      conPermiso(s, 'config');
      const config = await getConfig();
      const code = lanzamientoDe(config, args.lanzamiento);
      const l = config.launches[code];
      const [dest, marca, llamadas] = await Promise.all([destinatariosInforme({ fresh: true }), leerMarca().catch(() => null), leerJSON(`lsd_llamadas_${code}`, () => ({})).catch(() => ({}))]);
      const r = marca?.respuestas || {};
      const cfgMarca = config.marca || {};
      const dia = (v) => String(v || '').slice(0, 10);
      const directo = l.fechaDirecto || '';
      const cierre = dia(l.cierreCarrito);
      // Fase de una llamada por el día de la cita (o, en las anotadas antes de guardarlo, por el día en que se anotó).
      const faseDe = (d) => (!d ? 'sin fecha' : directo && d < directo ? 'captación' : d === directo ? 'directo' : cierre && d > cierre ? 'después del cierre' : 'carrito');
      const porFase = {};
      for (const x of Object.values(llamadas && typeof llamadas === 'object' ? llamadas : {})) {
        const cuando = x?.cita || x?.en; const f = faseDe(cuando && Date.parse(cuando) ? dayInMadrid(cuando) : '');
        const b = (porFase[f] ||= { anotadas: 0, resultados: {}, motivosNoCompra: {} });
        const res = RESULTADOS.find((y) => y.id === x?.resultado)?.label || 'Otro';
        b.anotadas++;
        b.resultados[res] = (b.resultados[res] || 0) + 1;
        if (x?.resultado === 'perdido' && x.motivo) { const m = MOTIVOS.includes(x.motivo) ? x.motivo : 'Otro'; b.motivosNoCompra[m] = (b.motivosNoCompra[m] || 0) + 1; }
      }
      return {
        cliente: { id: clienteActual().id, nombre: clienteActual().nombre, producto: nombreProducto(config) },
        destinatarios: {
          rolCliente: dest.clientes.map((u) => ({ nombre: u.nombre || '', email: u.email })),
          adicionales: dest.adicionales,
          nota: 'Se editan en AlquimIA: rol «Cliente» en Equipo; los añadidos en Métricas → «✉️ Destinatarios» (junto a «Informe para el cliente»). AlquimIA ya manda solo su informe web al día siguiente de cerrar el carrito a todos ellos.',
        },
        marca: {
          colores: { principal: r.color1 || cfgMarca.color || '', secundario: r.color2 || cfgMarca.color2 || '', acento: r.color3 || '', fondo: r.colorFondo || '', texto: r.colorTexto || '' },
          tipografias: { titulares: r.fuenteTitulos || '', texto: r.fuenteTexto || '' },
          logo: r.logo || '', estilo: Array.isArray(r.estilo) ? r.estilo : [],
          origen: r.color1 ? 'Marca y avatar → Estilo visual' : 'Configuración → Marca (los de AlquimIA; falta el estilo visual del cuestionario de marca)',
        },
        lanzamiento: {
          code, nombre: l.name || code, estado: estado(l), formato: FORMATOS[l.formato || 'webinar']?.label || 'Webinar',
          fases: {
            captacion: { desde: l.inicioCaptacion || '', hasta: l.finCaptacion || '' },
            directo: { dia: directo, hora: l.horaDirecto || '' },
            carrito: { apertura: String(l.aperturaCarrito || '').replace('T', ' '), cierre: String(l.cierreCarrito || '').replace('T', ' ') },
          },
          informeWeb: { enviado: l.informeEnviado || '', enlace: origin ? await enlaceInforme(origin, `l:${code}`) : '' },
        },
        llamadas: {
          donde: 'Dashboard → Hoy → Llamadas: las citas salen del calendario de GHL del «Enlace para reservar llamada» y el resultado se anota en AlquimIA, que mueve la oportunidad en el pipeline de GHL y deja una nota en la ficha.',
          total: Object.values(porFase).reduce((a, b) => a + b.anotadas, 0),
          porFase,
        },
      };
    },
  },
  {
    name: 'perfil_comprador',
    title: 'Perfil del lead comprador',
    description: 'En qué se diferencia quien compró de quien no en un lanzamiento: qué hizo (clases, directo, 75 % del directo, hasta la oferta, VIP, bumps, página de pago, llamada, setter…) con el % de compradoras y no compradoras y cuánto multiplica la probabilidad de comprar; qué respuestas de la encuesta están sobrerrepresentadas entre las compradoras; y por qué campañas, conjuntos y anuncios (UTM del registro) llegaron, con su conversión y su puntuación media. Sin nombres ni emails. Para describir los perfiles del lead comprador y escalar lo que los trae.',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, lanzamiento: LANZ }, additionalProperties: false },
    async run(args, { s }) {
      conPermiso(s, ['leads', 'avatar', 'metricas']);
      const config = await getConfig();
      const code = lanzamientoDe(config, args.lanzamiento);
      const l = config.launches[code];
      return cacheCompartida(`mcp-perfil|${code}`, 30 * 60_000, async () => {
        const { leads, m } = await metricasLanzamiento(config, code);
        const preguntas = preguntasDe(config, code);
        const encuesta = preguntas.length ? resumenEncuesta(leads, preguntas).preguntas : [];
        return {
          lanzamiento: l.name || code, ...(esDePago(l) ? { lanzamientoDePago: true, entrada: m.entrada } : {}),
          ...perfilComprador(leads, l, { encuesta }),
        };
      });
    },
  },
  {
    name: 'anuncios_que_venden',
    title: 'Anuncios y conjuntos con ventas reales',
    description: 'Las campañas, conjuntos y anuncios de Meta del lanzamiento con su gasto y sus VENTAS REALES (Hotmart, ThriveCart, Skool, asignadas al anuncio que trajo a cada persona aunque comprara días después o por WhatsApp): ventas, ingresos directos e indirectos, ROAS real, coste por venta, ROAS de Meta, CTR, CPM, frecuencia y una decisión orientativa (escalar, mantener, revisar). Para decidir qué escalar en el siguiente lanzamiento.',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, lanzamiento: LANZ, embudo: { type: 'string', description: 'Id de una VSL o venta directa (en vez de un lanzamiento).' }, periodo: { type: 'string', enum: ['7d', '30d', '90d'], description: 'Solo VSL / venta directa. Por defecto 30d.' } }, additionalProperties: false },
    async run(args, { s }) {
      conPermiso(s, ['metricas']);
      if (!metaConfigured()) throw fallo('Meta no está conectado para este cliente: no hay gasto por anuncio.');
      const config = await getConfig();
      const eArg = args.embudo ? config.embudos?.find((e) => e.id === args.embudo) : null;
      if (args.embudo && !eArg) throw fallo(`No existe el embudo «${args.embudo}».`);
      if (eArg && eArg.tipo !== 'lanzamientos') {
        const info = campanasDeEmbudo(config, eArg.id);
        if (info.sinFiltro) throw fallo('Este embudo no tiene el texto de sus campañas de Meta en su configuración (⚙️): no se pueden separar sus anuncios.');
        const rango = rangoPreset(args.periodo || '30d', { hoy: hoy() });
        const arbol = await cacheCompartida(`mcp-publi|${info.filtro}|${rango.desde}|${rango.hasta}`, 30 * 60_000, async () => arbolPublicidad(await publicidadMeta({ since: rango.desde, until: rango.hasta, filter: info.filtro }), {}));
        const vr = await ventasAtribuidas(config, { embudo: eArg.id, rango });
        const resumen = ventasEnArbol(arbol, vr.ventas, rango);
        const filas = rankingAnuncios(arbol);
        return {
          embudo: eArg.nombre, tipo: eArg.tipo, periodo: rango, filtroCampanas: info.filtro, resultadoQueMideMeta: info.resultado,
          total: { gasto: Math.round(arbol.total?.gasto || 0), ventasReales: resumen.total.ventas, ingresosReales: Math.round(resumen.total.ingresos), roasReal: arbol.totalReal?.roas ?? null, roasMeta: arbol.total?.roas ?? null },
          ventas: { asignadasAEstasCampanas: resumen.atribuidas, deOtrasCampanasOFueraDeMeta: resumen.otras, sinOrigen: resumen.sinOrigen },
          conjuntos: filas.filter((f) => f.nivel === 'conjunto'), anuncios: filas.filter((f) => f.nivel === 'anuncio').slice(0, 40), campanas: filas.filter((f) => f.nivel === 'campaña'),
        };
      }
      const code = lanzamientoDe(config, args.lanzamiento);
      const l = config.launches[code];
      const embudo = l.embudo || config.embudos?.find((e) => e.tipo === 'lanzamientos')?.id || '';
      const info = campanasDeEmbudo(config, embudo, code);
      if (info.sinCampanas || !info.lanzamiento) throw fallo(info.sinCampanas || 'Este lanzamiento no tiene fecha de inicio de captación.');
      const rango = info.lanzamiento;
      const arbol = await cacheCompartida(`mcp-publi|${info.filtro}|${rango.desde}|${rango.hasta}`, 30 * 60_000, async () => arbolPublicidad(await publicidadMeta({ since: rango.desde, until: rango.hasta, filter: info.filtro }), {}));
      const vr = await ventasAtribuidas(config, { embudo, code, rango });
      const resumen = ventasEnArbol(arbol, vr.ventas, rango);
      const filas = rankingAnuncios(arbol);
      return {
        lanzamiento: l.name || code, periodo: rango, filtroCampanas: info.filtro, resultadoQueMideMeta: info.resultado,
        total: { gasto: Math.round(arbol.total?.gasto || 0), ventasReales: resumen.total.ventas, ingresosReales: Math.round(resumen.total.ingresos), roasReal: arbol.totalReal?.roas ?? null, roasMeta: arbol.total?.roas ?? null },
        ventas: { asignadasAEstasCampanas: resumen.atribuidas, deOtrasCampanasOFueraDeMeta: resumen.otras, sinOrigen: resumen.sinOrigen },
        conjuntos: filas.filter((f) => f.nivel === 'conjunto'), anuncios: filas.filter((f) => f.nivel === 'anuncio').slice(0, 40), campanas: filas.filter((f) => f.nivel === 'campaña'),
        nota: 'Cada venta se asigna al anuncio que trajo a esa persona la primera vez (atribución propia de AlquimIA; si no la captó, la UTM que guardó GHL). Directos = primera compra; indirectos = lo que compró después. Decisión: escalar si ROAS real ≥ 2 con 2+ ventas; mantener si ≥ 1; revisar si < 1 con gasto. Con pocas ventas, orientativo.',
      };
    },
  },
  {
    name: 'tareas_lanzamiento',
    title: 'Tareas de un lanzamiento',
    description: 'Las tareas del lanzamiento (Plan → Tareas): título, fase, fecha, a quién está asignada y su estado. Por defecto solo las pendientes.',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, lanzamiento: LANZ, incluir_hechas: { type: 'boolean', description: 'También las hechas (por defecto no).' } }, additionalProperties: false },
    async run(args, { s }) {
      sinClienteRol(s);
      const config = await getConfig();
      const code = lanzamientoDe(config, args.lanzamiento);
      const [tareas, users, roles] = await Promise.all([getTareas(code), listUsers(), getRoles()]);
      const d = hoy();
      const lista = tareas.filter((t) => args.incluir_hechas || !t.hecha)
        .sort((a, b) => String(a.fecha || '9').localeCompare(String(b.fecha || '9')))
        .map((t) => ({ titulo: t.titulo, fase: t.fase, fecha: t.fecha || '', asignada: asignadoLabel(t.asignado, users, roles), estado: t.hecha ? 'hecha' : t.estado || 'pendiente', vencida: Boolean(!t.hecha && t.fecha && t.fecha < d) }));
      return { lanzamiento: config.launches[code].name || code, hoy: d, total: tareas.length, pendientes: tareas.filter((t) => !t.hecha).length, tareas: lista.slice(0, 300) };
    },
  },
  {
    name: 'emails_lanzamiento',
    title: 'Emails: calendario y resultados',
    description: 'El calendario de emails propuesto para el lanzamiento (fechas, horas, fase, qué comunicar, tono) y, si hay datos de GHL, cómo funcionaron los emails ya enviados (apertura, clics) y los asuntos que mejor funcionaron. Útil para escribir la secuencia de emails.',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, lanzamiento: LANZ }, additionalProperties: false },
    async run(args, { s }) {
      conPermiso(s, 'metricas');
      const config = await getConfig();
      const code = lanzamientoDe(config, args.lanzamiento);
      const l = config.launches[code];
      let enviados = null;
      try {
        // Como el dashboard: la lista y las estadísticas de los más recientes (una tanda: cabe en el límite de Cloudflare).
        const lista = await listaEmails(code, embudoDe(config, code));
        const recientes = [...(lista.items || [])].sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''))).slice(0, MAX_TANDA);
        const e = componerEmails({ ...lista, items: recientes }, await statsEmails(recientes.map((x) => x.key)));
        if ((lista.items || []).length > recientes.length) e.aviso = `Se leen las estadísticas de los ${recientes.length} emails más recientes de ${lista.items.length}.`;
        enviados = {
          resumen: e.resumen, aviso: e.aviso || '',
          emails: (e.emails || []).slice(0, 40).map((x) => ({ asunto: x.asunto || x.nombre || '', fecha: x.fecha || x.enviado || '', entregados: x.entregados, apertura: x.apertura, ctr: x.ctr, ctor: x.ctor })),
          asuntosGanadores: asuntosGanadores(e.emails || []),
        };
      } catch (e) {
        enviados = { aviso: `No se pudieron leer los emails de GHL: ${e.publicMessage || e.message}` };
      }
      return {
        lanzamiento: l.name || code,
        calendario: calendarioEmails(l).map((x) => ({ cuando: x.at ? x.at.replace('T', ' ') : 'inmediato', fase: x.fase, titulo: x.titulo, que: x.que, segmento: x.segmento || '', tono: x.tono || '' })),
        enviados,
      };
    },
  },
  {
    name: 'email_diario_contexto',
    title: 'Email diario: qué toca escribir',
    description: 'Para redactar el email diario evergreen (solo clientes con 📬 Email diario, como Discendo): el tipo de email del día (urgencia, curiosidad, prueba social, WhatsApp, clase), la próxima fecha límite con su tema, los CTA con su id, si el día está bloqueado o saltado, lo que ya hay escrito y los asuntos de los días cercanos (para no repetir). Úsala antes de «guardar_borrador_email». Sin día: mañana.',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, dia: { type: 'string', description: 'Día del email (AAAA-MM-DD). Si no se indica, mañana (hora de Madrid).' } }, additionalProperties: false },
    async run(args, { s }) {
      sinClienteRol(s);
      if (!conEmailDiario(clienteActual().id)) throw fallo(`«${clienteActual().nombre}» no tiene el email diario activado.`);
      const dia = args.dia || sumarDias(hoyMadrid(), 1);
      if (!esDia(dia)) throw fallo('El día tiene que ir como AAAA-MM-DD.');
      return contextoParaIA(dia);
    },
  },
  {
    name: 'lote_anuncios',
    title: 'Fábrica de anuncios: lote a variar',
    description: 'Un lote de la Fábrica de anuncios de AlquimIA (Crear → Anuncios): los anuncios GANADORES de Meta que hay que variar (los que más venden de verdad), cada uno con su imagen o vídeo original, su texto, por qué gana, cuántas variaciones y qué cambiar, y el prompt listo. Incluye las instrucciones: crear las variaciones con Magnific (imágenes con la original de referencia; vídeos con IA o con clips de stock) y guardarlas en Google Drive en la carpeta indicada. Sin «lote», el último pendiente. AlquimIA no genera nada: lo haces tú con los conectores de Magnific y Google Drive.',
    inputSchema: {
      type: 'object',
      properties: { cliente: CLIENTE, lote: { type: 'string', description: 'Id del lote (sin él, el último pendiente).' } },
      additionalProperties: false,
    },
    async run(args, { s }) {
      sinClienteRol(s);
      const lotes = await leerLotes();
      const l = args.lote ? lotes.find((x) => x.id === args.lote) : [...lotes].reverse().find((x) => x.estado !== 'hecho');
      if (!l) throw fallo(args.lote ? 'Ese lote no existe en este cliente.' : 'No hay ningún lote pendiente: créalo en AlquimIA → Crear → Anuncios → 🏭 Fábrica de variaciones.');
      return {
        lote: { id: l.id, nombre: l.nombre, embudo: l.embudoNombre || l.embudo, estado: l.estado, creado: new Date(l.creado).toISOString(), notas: l.notas, drive: l.drive || '' },
        carpetaDrive: carpetaLote(l).join(' / '),
        instrucciones: instruccionesLote(l),
        anuncios: l.items.map((it) => ({ id: it.id, nombre: it.nombre, tipo: it.tipo, imagen: it.imagen || it.miniatura, video: it.video, texto: it.texto, titulo: it.titulo, variaciones: it.n, cambios: it.cambios, prompt: it.prompt || promptVariacion(it, { n: it.n, cambios: it.cambios }) })),
        otrosPendientes: lotes.filter((x) => x.estado !== 'hecho' && x.id !== l.id).map((x) => ({ id: x.id, nombre: x.nombre })),
      };
    },
  },
  {
    name: 'marcar_lote_anuncios',
    title: 'Fábrica de anuncios: lote hecho',
    escribe: true,
    description: 'Marca como HECHO un lote de la Fábrica de anuncios de AlquimIA y guarda el enlace de la carpeta de Google Drive con las variaciones. Úsalo al terminar de crear y guardar todas las variaciones del lote.',
    inputSchema: {
      type: 'object',
      properties: { cliente: CLIENTE, lote: { type: 'string', description: 'Id del lote.' }, drive: { type: 'string', description: 'Enlace https de la carpeta de Google Drive.' } },
      required: ['lote'],
      additionalProperties: false,
    },
    async run(args, { s }) {
      sinClienteRol(s);
      if (args.drive && !/^https:\/\//.test(args.drive)) throw fallo('El enlace de Drive tiene que empezar por https://');
      try {
        const l = await marcarLote(String(args.lote), { estado: 'hecho', drive: args.drive || '' });
        return { ok: true, lote: l.id, nombre: l.nombre, drive: l.drive || '' };
      } catch (e) {
        throw fallo(e.publicMessage || e.message);
      }
    },
  },
  {
    name: 'guardar_borrador_email',
    title: 'Email diario: guardar el borrador',
    escribe: true,
    description: 'Guarda en el calendario de AlquimIA el email diario de un día como BORRADOR (solo clientes con 📬 Email diario). No lo aprueba ni lo envía: una persona admin lo revisa y lo aprueba en AlquimIA, y AlquimIA lo programa en GHL. No escribe en días bloqueados o saltados, ni cambia un email aprobado, programado o que haya escrito una persona. El cuerpo, en texto: párrafos separados por una línea en blanco, **negrita** si hace falta y [CTA] en una línea sola donde va el botón. Sin pie legal (lo añade AlquimIA).',
    inputSchema: {
      type: 'object',
      properties: {
        cliente: CLIENTE,
        dia: { type: 'string', description: 'Día del email (AAAA-MM-DD).' },
        asunto: { type: 'string', description: 'Asunto (máx. 50 caracteres).' },
        preheader: { type: 'string', description: 'Texto de vista previa.' },
        cuerpo: { type: 'string', description: 'Cuerpo del email en texto.' },
        cta: { type: 'string', description: 'Id del CTA (de «email_diario_contexto»), o vacío.' },
        tipo: { type: 'string', enum: ['urgencia', 'curiosidad', 'prueba', 'whatsapp', 'clase'], description: 'Tipo del email (si no, el que tenga el día).' },
      },
      required: ['dia', 'asunto', 'cuerpo'],
      additionalProperties: false,
    },
    async run(args, { s }) {
      sinClienteRol(s);
      if (!conEmailDiario(clienteActual().id)) throw fallo(`«${clienteActual().nombre}» no tiene el email diario activado.`);
      if (!esDia(args.dia)) throw fallo('El día tiene que ir como AAAA-MM-DD.');
      if (args.dia <= hoyMadrid()) throw fallo('Solo se pueden dejar borradores de mañana en adelante.');
      try {
        const e = await guardarEmail(args.dia, { subject: args.asunto, preheader: args.preheader || '', body: args.cuerpo, cta: args.cta || '', ...(args.tipo ? { type: args.tipo } : {}) }, { quien: 'IA (Cowork)', origen: 'ia' });
        return { ok: true, dia: args.dia, estado: e.status, asunto: e.subject, aviso: e.subject.length > 50 ? 'El asunto pasa de 50 caracteres.' : '', siguiente: 'Queda como borrador en AlquimIA (📬 Email diario): una persona admin lo revisa y lo aprueba. A las 20:00 del día anterior AlquimIA lo programa en GHL, en lotes.' };
      } catch (e) {
        throw fallo(e.publicMessage || e.message);
      }
    },
  },
  {
    name: 'montaje_lanzamiento',
    title: 'Montaje: qué fase toca y qué entregar',
    description: 'Para montar un lanzamiento nuevo con IA (Crear → 🚀 Montaje), fase a fase: 1 narrativa e identidad visual, 2 contenido y producto, 3 páginas en GHL, 4 copy, 5 emails y WhatsApp, 6 automatizaciones en GHL. Devuelve la fase que toca (o la pedida), su estado, los cambios que pidió el equipo, lo ya guardado y el encargo completo: pasos, piezas que entregar, reglas, ficha de marca y lo aprobado en las fases anteriores. Úsala antes de «guardar_fase_montaje».',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, lanzamiento: LANZ, fase: { type: 'string', enum: FASES_MONTAJE.map((f) => f.id), description: 'Fase concreta (si no, la que toca).' } }, additionalProperties: false },
    async run(args, { s }) {
      conPermiso(s, 'config');
      const config = await getConfig();
      const code = lanzamientoDe(config, args.lanzamiento);
      try { return await contextoMontaje(code, args.fase || ''); } catch (e) { throw fallo(e.publicMessage || e.message); }
    },
  },
  {
    name: 'guardar_fase_montaje',
    title: 'Montaje: guardar lo hecho en una fase',
    escribe: true,
    description: 'Guarda en AlquimIA (Crear → 🚀 Montaje) las piezas de una fase del montaje de un lanzamiento: textos, URLs de lo montado en GHL, colores o el logo. Con listo: false queda «en curso»; con listo: true (y todas las piezas), «para revisar». Nunca aprueba: una persona admin la aprueba o pide cambios en AlquimIA. No escribe en fases bloqueadas ni aprobadas. Las piezas de cada fase, en «montaje_lanzamiento».',
    inputSchema: {
      type: 'object',
      properties: {
        cliente: CLIENTE,
        lanzamiento: LANZ,
        fase: { type: 'string', enum: FASES_MONTAJE.map((f) => f.id), description: 'La fase.' },
        piezas: {
          type: 'object',
          description: 'Por id de pieza: { texto?, url?, colores?: ["#rrggbb"], hecho? }. Texto: párrafos, con títulos en Markdown si ayuda. Logo: el SVG en texto o la URL de la imagen. Páginas y workflows de GHL: url + hecho: true.',
          additionalProperties: { type: 'object', properties: { texto: { type: 'string' }, url: { type: 'string' }, colores: { type: 'array', items: { type: 'string' } }, hecho: { type: 'boolean' } }, additionalProperties: false },
        },
        nota: { type: 'string', description: 'Para quien revisa: qué has hecho, qué has decidido y qué tiene que mirar (3-6 líneas).' },
        listo: { type: 'boolean', description: 'true cuando la fase está entera y lista para revisar.' },
      },
      required: ['fase', 'piezas'],
      additionalProperties: false,
    },
    async run(args, { s }) {
      conPermiso(s, 'config');
      const config = await getConfig();
      const code = lanzamientoDe(config, args.lanzamiento);
      try {
        const r = await guardarFase(code, args.fase, { piezas: args.piezas || {}, nota: args.nota, listo: Boolean(args.listo) }, { quien: 'IA (Claude)', origen: 'ia' });
        return {
          ok: true, lanzamiento: config.launches[code].name || code, fase: args.fase, estado: r.estado, faltan: r.faltan,
          siguiente: r.estado === 'revisar' ? 'Entregada: queda «para revisar» en AlquimIA → Crear → 🚀 Montaje. PARA aquí y avisa a la persona: no sigas con la fase siguiente hasta que la aprueben.'
            : r.faltan.length ? `Guardado. Para entregarla falta: ${r.faltan.join(', ')}.` : 'Guardado. Cuando esté todo, guárdala con listo: true.',
        };
      } catch (e) {
        throw fallo(e.publicMessage || e.message);
      }
    },
  },
  {
    name: 'trabajo_pendiente',
    title: 'Trabajo pendiente para Claude',
    description: 'Lo que el equipo ha encargado a Claude en AlquimIA y espera a que lo haga: (1) los encargos de «Crear con IA» (automatizaciones de GHL que montar desde el navegador, cada una con su prompt completo y la guía de automatizaciones del cliente si la hay) y (2) los montajes de lanzamientos (Crear → 🚀 Montaje) cuya fase actual espera a la IA (por empezar o con cambios pedidos). Úsala al empezar la tarea programada de Cowork, cliente a cliente (ver «ver_embudos»).',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE }, additionalProperties: false },
    async run(args, { s }) {
      conPermiso(s, 'config');
      const [encargos, montajes, marca] = await Promise.all([encargosPendientes(), montajesQueEsperan(), leerMarca().catch(() => null)]);
      const guias = (marca?.docs || []).filter((d) => d.uso === 'automatizaciones');
      const textos = encargos.length && guias.length ? await textosDocs(guias.map((d) => d.id)).catch(() => ({})) : {};
      const guia = guias.map((d) => textos[d.id] ? `<guia nombre="${d.nombre}">\n${textos[d.id].slice(0, 20_000)}\n</guia>` : '').filter(Boolean).join('\n\n');
      return {
        cliente: clienteActual().nombre,
        encargos: encargos.map((x) => ({ id: x.id, que: x.titulo, embudo: x.l, estado: x.estado, pedidoPor: x.por, prompt: x.prompt })),
        ...(guia ? { guiaAutomatizaciones: `Lo que dice esta guía se monta SIEMPRE en cada workflow, además de su prompt:\n${guia}` } : {}),
        montajes,
        comoHacerlo: [
          'Encargos: uno a uno. Antes de empezar, «actualizar_encargo» con estado «haciendo». Móntalo en GHL desde el navegador siguiendo su prompt (y la guía), en BORRADOR, sin publicar. Al terminar, «actualizar_encargo» con estado «hecho» y la URL del workflow; si no se puede, estado «error» con el motivo.',
          'Montajes: para cada uno, «montaje_lanzamiento» con su lanzamiento, haz la fase entera y guárdala con «guardar_fase_montaje» (listo: true). Una fase por montaje y por pasada: la siguiente espera el aprobado de una persona.',
          'Si no hay nada, termina sin hacer nada.',
        ],
      };
    },
  },
  {
    name: 'actualizar_encargo',
    title: 'Encargo: cómo va',
    escribe: true,
    description: 'Dice en AlquimIA cómo va un encargo de «Crear con IA» (de «trabajo_pendiente»): «haciendo» al cogerlo, «hecho» con la URL del workflow en GHL al terminarlo (la automatización queda «Creada» en AlquimIA) o «error» con el motivo. No vale para nada más.',
    inputSchema: {
      type: 'object',
      properties: {
        cliente: CLIENTE,
        id: { type: 'string', description: 'Id del encargo.' },
        estado: { type: 'string', enum: ['haciendo', 'hecho', 'error'] },
        url: { type: 'string', description: 'URL del workflow en GHL (obligatoria si está hecho).' },
        nota: { type: 'string', description: 'Qué has hecho o por qué no se ha podido (1-4 líneas).' },
      },
      required: ['id', 'estado'],
      additionalProperties: false,
    },
    async run(args, { s }) {
      conPermiso(s, 'config');
      try {
        const x = await actualizarEncargo(args.id, { estado: args.estado, url: args.url || '', nota: args.nota || '' }, 'IA (Claude)');
        return { ok: true, id: x.id, estado: x.estado, que: x.titulo, siguiente: x.estado === 'hecho' ? 'Hecho: en AlquimIA ya sale como «Creada» con su URL. Sigue con el siguiente encargo.' : x.estado === 'haciendo' ? 'Móntalo y luego ciérralo con «hecho» (y la URL) o «error».' : 'Anotado el error: el equipo lo verá en AlquimIA.' };
      } catch (e) {
        throw fallo(e.publicMessage || e.message);
      }
    },
  },
  {
    name: 'documentos_marca',
    title: 'Documentos de Marca y avatar',
    description: 'Los documentos que el cliente subió en Marca y avatar (estudios del avatar, encuestas, transcripciones, testimonios y sus guías de emails, copy o automatizaciones). Sin id: la lista. Con id: su texto, por tramos de 50.000 caracteres (usa «desde» para el siguiente). Léelos antes de escribir copy, emails o mensajes.',
    inputSchema: { type: 'object', properties: { cliente: CLIENTE, id: { type: 'string', description: 'Id del documento (de la lista).' }, desde: { type: 'integer', minimum: 0, description: 'Carácter desde el que leer (por defecto 0).' } }, additionalProperties: false },
    async run(args, { s }) {
      conPermiso(s, 'config');
      const m = await leerMarca();
      const prod = (id) => (id ? m.productos.find((p) => p.id === id) : null);
      if (!args.id) return { documentos: m.docs.map((d) => ({ id: d.id, nombre: d.nombre, que: USOS_DOC[d.uso] || 'Sobre la marca o el avatar', producto: prod(d.productoId) ? nombreDeProducto(prod(d.productoId)) : 'General (la marca)', caracteres: d.chars })) };
      const d = m.docs.find((x) => x.id === args.id);
      if (!d) throw fallo('No existe ese documento: pide la lista sin id.');
      const t = (await textosDocs([d.id]))[d.id] || '';
      const desde = Math.max(0, Number(args.desde) || 0);
      const trozo = t.slice(desde, desde + 50_000);
      return { id: d.id, nombre: d.nombre, que: USOS_DOC[d.uso] || 'Sobre la marca o el avatar', total: t.length, desde, texto: trozo, ...(desde + trozo.length < t.length ? { siguiente: desde + trozo.length } : {}) };
    },
  },
];

export const toolPublica = (t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { title: t.title, readOnlyHint: !t.escribe, ...(t.escribe ? { destructiveHint: false, idempotentHint: true } : {}), openWorldHint: false } });

export function textoSalida(v) {
  const t = typeof v === 'string' ? v : JSON.stringify(v);
  return t.length > MAX_SALIDA ? `${t.slice(0, MAX_SALIDA)}\n…(recortado)` : t;
}
