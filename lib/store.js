// Almacén de datos del dashboard (configuración, tareas, usuarios, llamadas…).
// · Con la base de datos D1 de Cloudflare (binding «DB»): cada dato es una fila (cliente, clave) con su
//   versión, quién lo cambió y cuándo; hay historial de cambios y una copia diaria automática.
//   La primera vez que se lee algo que aún no está en D1, se trae de GHL (migración automática).
// · Sin D1: como antes, en los «Custom Values» de GHL de cada cliente.
// Lo común a todos los clientes (usuarios, registro de clientes, fotos, seguridad) va en el cliente «_agencia».
import { bindings } from './env.js';
import { getCustomValue, listCustomValues, saveCustomValue } from './ghl.js';
import { clienteActual, enPrincipal, actorActual } from './cliente.js';

export const AGENCIA = '_agencia';
const COMUN_RE = /^(lsd_usuarios|lsd_clientes|lsd_seguridad|lsd_plantillas|lsd_procesos|lsd_operativa_agencia|lsd_operativa_aviso|lsd_operativa_tableros|lsd_telegram|lsd_mcp|lsd_foto_.+|lsd_buzon_.+)$/;
const SIN_HISTORIAL_RE = /^(lsd_foto_.+|lsd_negocio_.+|lsd_mcp|lsd_directa_compras_.+|lsd_seguimiento_.+|lsd_informe_diario_.+|lsd_informe_contactos|lsd_marca_doc_.+|lsd_actividad|lsd_meteo_visitas_.+|lsd_digest_ultimo|lsd_op_anchos_.+|lsd_editando_.+|lsd_buzon_.+|lsd_thrivecart_ventas|lsd_thrivecart_muestras|lsd_hotmart_ventas|lsd_hotmart_cred|lsd_conexiones_propias)$/; // fotos y actividad de las páginas: sin copias ni historial
const COPIAS_POR_CLAVE = 30;
const HORAS_ENTRE_COPIAS = 20;

export const esComun = (clave) => COMUN_RE.test(clave);
const clienteDe = (clave) => (esComun(clave) ? AGENCIA : clienteActual().id);
const enSuGhl = (clave, fn) => (esComun(clave) ? enPrincipal(fn) : fn());

export const db = () => bindings.DB || null;
export const usaD1 = () => Boolean(db());

// Otra persona guardó antes: el que llama vuelve a leer y a aplicar su cambio (ver reintentando).
export class Conflicto extends Error {
  constructor(clave) {
    super(`Conflicto al guardar ${clave}`);
    this.status = 409;
    this.conflicto = true;
    this.publicMessage = 'Otra persona ha cambiado esto a la vez que tú. Vuelve a cargar y repite el cambio.';
  }
}

const ESQUEMA = [
  // Caché compartida por todos los servidores de Cloudflare (la de memoria es de cada uno y apenas dura).
  `CREATE TABLE IF NOT EXISTS cache_compartida (cliente TEXT NOT NULL, clave TEXT NOT NULL, en INTEGER NOT NULL, valor TEXT NOT NULL, PRIMARY KEY (cliente, clave))`,
  `CREATE TABLE IF NOT EXISTS datos (cliente TEXT NOT NULL, clave TEXT NOT NULL, valor TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1, actualizado TEXT NOT NULL, por TEXT, PRIMARY KEY (cliente, clave))`,
  `CREATE TABLE IF NOT EXISTS historial (id INTEGER PRIMARY KEY AUTOINCREMENT, cliente TEXT NOT NULL, clave TEXT NOT NULL,
    version INTEGER, por TEXT, en TEXT NOT NULL, motivo TEXT, bytes INTEGER)`,
  'CREATE INDEX IF NOT EXISTS historial_cliente ON historial (cliente, id)',
  `CREATE TABLE IF NOT EXISTS copias (id INTEGER PRIMARY KEY AUTOINCREMENT, cliente TEXT NOT NULL, clave TEXT NOT NULL,
    version INTEGER, valor TEXT NOT NULL, en TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS copias_clave ON copias (cliente, clave, id)',
  `CREATE TABLE IF NOT EXISTS intentos (clave TEXT PRIMARY KEY, n INTEGER NOT NULL, desde INTEGER NOT NULL, bloqueo INTEGER NOT NULL DEFAULT 0)`,
  // Votación de la preclase: un voto por contacto y lanzamiento (se puede cambiar).
  `CREATE TABLE IF NOT EXISTS votos (cliente TEXT NOT NULL, lanzamiento TEXT NOT NULL, contacto TEXT NOT NULL, opcion TEXT NOT NULL, en TEXT NOT NULL, PRIMARY KEY (cliente, lanzamiento, contacto))`,
  // Comentarios de la preclase (muro debajo de cada clase), con su moderación y la respuesta del equipo.
  `CREATE TABLE IF NOT EXISTS comentarios (cliente TEXT NOT NULL, lanzamiento TEXT NOT NULL, id TEXT NOT NULL, clase TEXT NOT NULL, pregunta TEXT NOT NULL, contacto TEXT NOT NULL, nombre TEXT NOT NULL, texto TEXT NOT NULL, en TEXT NOT NULL, oculto INTEGER NOT NULL DEFAULT 0, destacado INTEGER NOT NULL DEFAULT 0, respuesta TEXT NOT NULL DEFAULT '', respuesta_en TEXT NOT NULL DEFAULT '', PRIMARY KEY (cliente, lanzamiento, id))`,
  'CREATE INDEX IF NOT EXISTS comentarios_lanz ON comentarios (cliente, lanzamiento, en)',
  // Último resumen de cada cliente para el panel de agencia (se calcula de uno en uno: límite de Cloudflare).
  `CREATE TABLE IF NOT EXISTS resumenes (cliente TEXT PRIMARY KEY, en INTEGER NOT NULL, valor TEXT NOT NULL)`,
  // Quién abrió la pantalla de espera del directo (para el panel «En directo»).
  `CREATE TABLE IF NOT EXISTS espera_directo (cliente TEXT NOT NULL, lanzamiento TEXT NOT NULL, video INTEGER NOT NULL, contacto TEXT NOT NULL, en INTEGER NOT NULL, PRIMARY KEY (cliente, lanzamiento, video, contacto))`,
  // Visitas a la página de venta (para «Setting hoy»: la visitó y no ha comprado).
  `CREATE TABLE IF NOT EXISTS visitas_venta (cliente TEXT NOT NULL, lanzamiento TEXT NOT NULL, contacto TEXT NOT NULL, primera INTEGER NOT NULL, ultima INTEGER NOT NULL, veces INTEGER NOT NULL, PRIMARY KEY (cliente, lanzamiento, contacto))`,
  `CREATE TABLE IF NOT EXISTS visitas_pago (cliente TEXT NOT NULL, lanzamiento TEXT NOT NULL, contacto TEXT NOT NULL, primera INTEGER NOT NULL, ultima INTEGER NOT NULL, veces INTEGER NOT NULL, PRIMARY KEY (cliente, lanzamiento, contacto))`,
  // Visitas únicas a la página de registro (contacto = id anónimo del navegador): para la conversión de la página.
  `CREATE TABLE IF NOT EXISTS visitas_registro (cliente TEXT NOT NULL, lanzamiento TEXT NOT NULL, contacto TEXT NOT NULL, primera INTEGER NOT NULL, ultima INTEGER NOT NULL, veces INTEGER NOT NULL, PRIMARY KEY (cliente, lanzamiento, contacto))`,
  // Entradas al directo: su enlace personal de Zoom (inscrita antes de la hora) y cuándo entró.
  // Venta directa (low ticket): visitantes únicos de cada página del embudo (id anónimo del navegador).
  `CREATE TABLE IF NOT EXISTS visitas_directa (cliente TEXT NOT NULL, embudo TEXT NOT NULL, pagina TEXT NOT NULL, visitante TEXT NOT NULL, en INTEGER NOT NULL, PRIMARY KEY (cliente, embudo, pagina, visitante))`,
  // Tests A/B de páginas (registro de un lanzamiento, venta de un embudo de venta directa): la visita de cada
  // visitante (id anónimo del navegador) con la variante que vio, y su conversión (registro o compra).
  `CREATE TABLE IF NOT EXISTS ab_eventos (cliente TEXT NOT NULL, clave TEXT NOT NULL, tipo TEXT NOT NULL, visitante TEXT NOT NULL, variante TEXT NOT NULL, contacto TEXT, en INTEGER NOT NULL, PRIMARY KEY (cliente, clave, tipo, visitante))`,
  // Retención de las grabaciones: por tramo del vídeo (0,5 % cada uno), cuántas personas lo vieron y cuántas veces
  // en total (repeticiones incluidas). El tramo -1 guarda la duración del vídeo (en «vistas», en segundos).
  `CREATE TABLE IF NOT EXISTS retencion_video (cliente TEXT NOT NULL, lanzamiento TEXT NOT NULL, video TEXT NOT NULL, tramo INTEGER NOT NULL, personas INTEGER NOT NULL DEFAULT 0, vistas INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (cliente, lanzamiento, video, tramo))`,
  // Atribución propia (lib/origen.js): primer y último toque de anuncio de cada persona (por email o id de contacto).
  `CREATE TABLE IF NOT EXISTS origenes (cliente TEXT NOT NULL, clave TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', cid TEXT NOT NULL DEFAULT '', primero TEXT NOT NULL, ultimo TEXT NOT NULL, en INTEGER NOT NULL, PRIMARY KEY (cliente, clave))`,
  `CREATE INDEX IF NOT EXISTS origenes_email ON origenes (cliente, email)`,
  // Visitas de las páginas de los embudos (Métricas → Visitas): una fila por visitante (id anónimo del navegador), página
  // (dominio + ruta, sin parámetros) y día de España. origen: ads | email | redes | buscador | web | directo; disp: m | e.
  `CREATE TABLE IF NOT EXISTS vistas_pagina (cliente TEXT NOT NULL, url TEXT NOT NULL, visitante TEXT NOT NULL, dia TEXT NOT NULL, en INTEGER NOT NULL, origen TEXT NOT NULL, disp TEXT NOT NULL, contacto TEXT NOT NULL DEFAULT '', PRIMARY KEY (cliente, url, visitante, dia))`,
  'CREATE INDEX IF NOT EXISTS vistas_pagina_dia ON vistas_pagina (cliente, dia, url)',
  // Mapa de calor de cada página: por visitante, página y día, sus clics ([x en milésimas del ancho, y en px]), hasta dónde
  // bajó (%), los segundos que tuvo a la vista cada tramo del 5 % (JSON) y el alto de la página (px). Sin textos.
  `CREATE TABLE IF NOT EXISTS mapa_visitas (cliente TEXT NOT NULL, url TEXT NOT NULL, visitante TEXT NOT NULL, dia TEXT NOT NULL, en INTEGER NOT NULL, disp TEXT NOT NULL, contacto TEXT NOT NULL DEFAULT '', clics TEXT NOT NULL, prof INTEGER NOT NULL, tiempo TEXT NOT NULL, alto INTEGER NOT NULL, PRIMARY KEY (cliente, url, visitante, dia))`,
  'CREATE INDEX IF NOT EXISTS mapa_visitas_url ON mapa_visitas (cliente, url, dia)',
  `CREATE TABLE IF NOT EXISTS entradas_directo (cliente TEXT NOT NULL, lanzamiento TEXT NOT NULL, video INTEGER NOT NULL, contacto TEXT NOT NULL, join_url TEXT, registrado_en INTEGER, click_en INTEGER, PRIMARY KEY (cliente, lanzamiento, video, contacto))`,
];
const esquemas = new WeakMap();
export function esquema(d = db()) {
  if (!esquemas.has(d)) {
    const p = d.batch(ESQUEMA.map((sql) => d.prepare(sql))).catch((e) => { esquemas.delete(d); throw e; });
    esquemas.set(d, p);
  }
  return esquemas.get(d);
}

// Migración desde GHL: la primera vez que falta un dato de un cliente se copian a D1 de una vez todos sus
// «lsd_…» de los Custom Values de GHL y se apunta que ya está hecho. Desde entonces, un dato que no está
// en D1 es que no existe, sin preguntar a GHL en cada lectura (antes: una descarga de GHL por dato y
// por lectura, que con muchos lanzamientos saturaba GHL y el límite de peticiones de Cloudflare).
// Devuelve true si acaba de migrar (hay que volver a mirar D1).
const MIGRADO = '_migrado_desde_ghl';
const migracionesPorDb = new WeakMap(); // base de datos → (cliente → promesa), una sola a la vez en cada isolate
async function migrarDesdeGhl(d, cliente, clave) {
  if (!migracionesPorDb.has(d)) migracionesPorDb.set(d, new Map());
  const migraciones = migracionesPorDb.get(d);
  if (!migraciones.has(cliente)) {
    const p = (async () => {
      if (await d.prepare('SELECT 1 FROM datos WHERE cliente = ? AND clave = ?').bind(cliente, MIGRADO).first()) return false;
      const lista = await enSuGhl(clave, () => listCustomValues());
      const ahora = new Date().toISOString();
      const insertar = (k, v) => d.prepare('INSERT OR IGNORE INTO datos (cliente, clave, valor, version, actualizado, por) VALUES (?, ?, ?, 1, ?, ?)').bind(cliente, k, v, ahora, 'migración desde GHL');
      const stmts = lista
        .filter((v) => /^lsd_/.test(v.name || '') && esComun(v.name) === (cliente === AGENCIA) && v.value != null && v.value !== '')
        .map((v) => insertar(v.name, String(v.value)));
      stmts.push(insertar(MIGRADO, ahora));
      await d.batch(stmts);
      return true;
    })().then((r) => {
      migraciones.set(cliente, Promise.resolve(false)); // hecha: las lecturas siguientes ya no esperan nada
      return r;
    }, (e) => {
      migraciones.delete(cliente); // se reintenta en la próxima lectura
      console.error('Migración desde GHL', cliente, e.message);
      return false;
    });
    migraciones.set(cliente, p);
  }
  return migraciones.get(cliente); // quien espera a la misma migración también vuelve a mirar D1
}

// { value, version } | null
export async function storeGet(clave) {
  const d = db();
  if (!d) {
    const cv = await enSuGhl(clave, () => getCustomValue(clave));
    return cv?.value != null ? { value: cv.value, version: null } : null;
  }
  await esquema(d);
  const cliente = clienteDe(clave);
  const row = await d.prepare('SELECT valor, version FROM datos WHERE cliente = ? AND clave = ?').bind(cliente, clave).first();
  if (row) return { value: row.valor, version: row.version };
  // Migración: lo que aún estaba en GHL se copia a D1 (todo de una vez y solo la primera vez).
  if (!(await migrarDesdeGhl(d, cliente, clave))) return null;
  const again = await d.prepare('SELECT valor, version FROM datos WHERE cliente = ? AND clave = ?').bind(cliente, clave).first();
  return again ? { value: again.valor, version: again.version } : null;
}

// Todos los datos de este cliente cuya clave empieza por `prefijo` (p. ej. 'lsd_tareas_'), en una sola
// consulta: { clave → valor }. Para el calendario, que junta los de todos los embudos.
export async function storeGetPrefijo(prefijo) {
  const d = db();
  if (!d) {
    const lista = await enSuGhl(`${prefijo}x`, () => listCustomValues());
    return Object.fromEntries(lista.filter((v) => String(v.name || '').startsWith(prefijo) && v.value != null).map((v) => [v.name, String(v.value)]));
  }
  await esquema(d);
  const cliente = clienteDe(`${prefijo}x`); // «lsd_foto_» → común (la expresión pide algo detrás)
  await migrarDesdeGhl(d, cliente, prefijo);
  // Por rango de la clave (usa la clave primaria cliente + clave) en vez de recorrer todas las del cliente.
  const { results } = await d.prepare('SELECT clave, valor FROM datos WHERE cliente = ? AND clave >= ? AND clave < ?').bind(cliente, prefijo, `${prefijo}\uffff`).all();
  return Object.fromEntries((results || []).map((r) => [r.clave, r.valor]));
}

// Guarda. Con `version` (la que se leyó) solo guarda si nadie lo ha cambiado entretanto; si sí, lanza Conflicto.
// Devuelve la versión nueva (null sin D1).
export async function storeSet(clave, value, { version = null, motivo = '', forzarCopia = false } = {}) {
  const d = db();
  if (!d) {
    await enSuGhl(clave, () => saveCustomValue(clave, value));
    return null;
  }
  await esquema(d);
  const cliente = clienteDe(clave);
  const ahora = new Date().toISOString();
  const por = actorActual() || 'sistema';
  const prev = await d.prepare('SELECT valor, version FROM datos WHERE cliente = ? AND clave = ?').bind(cliente, clave).first();
  if (version != null && prev && prev.version !== version) throw new Conflicto(clave);
  if (prev && prev.valor === value) return prev.version; // sin cambios: ni versión nueva ni historial
  let nueva;
  if (!prev) {
    const r = await d.prepare('INSERT OR IGNORE INTO datos (cliente, clave, valor, version, actualizado, por) VALUES (?, ?, ?, 1, ?, ?)').bind(cliente, clave, value, ahora, por).run();
    if (!r.meta?.changes) throw new Conflicto(clave);
    nueva = 1;
  } else {
    if (version == null) {
      // Guardado «sin comprobar»: si alguien guardó entre la lectura y esta escritura, no es un conflicto.
      const r = await d.prepare('UPDATE datos SET valor = ?, version = version + 1, actualizado = ?, por = ? WHERE cliente = ? AND clave = ? RETURNING version')
        .bind(value, ahora, por, cliente, clave).first();
      if (!r) throw new Conflicto(clave);
      nueva = r.version;
    } else {
      const r = await d.prepare('UPDATE datos SET valor = ?, version = version + 1, actualizado = ?, por = ? WHERE cliente = ? AND clave = ? AND version = ?')
        .bind(value, ahora, por, cliente, clave, prev.version).run();
      if (!r.meta?.changes) throw new Conflicto(clave);
      nueva = prev.version + 1;
    }
  }
  if (!SIN_HISTORIAL_RE.test(clave)) {
    const extra = [d.prepare('INSERT INTO historial (cliente, clave, version, por, en, motivo, bytes) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(cliente, clave, nueva, por, ahora, String(motivo || '').slice(0, 200), value.length)];
    // Copia de seguridad del valor anterior, como mucho una cada ~día por dato, y se guardan las últimas 30.
    if (prev) {
      const ultima = await d.prepare('SELECT en FROM copias WHERE cliente = ? AND clave = ? ORDER BY id DESC LIMIT 1').bind(cliente, clave).first('en');
      if (forzarCopia || !ultima || Date.parse(ahora) - Date.parse(ultima) > HORAS_ENTRE_COPIAS * 3_600_000) {
        extra.push(
          d.prepare('INSERT INTO copias (cliente, clave, version, valor, en) VALUES (?, ?, ?, ?, ?)').bind(cliente, clave, prev.version, prev.valor, ahora),
          d.prepare(`DELETE FROM copias WHERE cliente = ? AND clave = ? AND id NOT IN (SELECT id FROM copias WHERE cliente = ? AND clave = ? ORDER BY id DESC LIMIT ${COPIAS_POR_CLAVE})`).bind(cliente, clave, cliente, clave),
        );
      }
    }
    await d.batch(extra).catch((e) => console.error('Historial', e.message));
  }
  return nueva;
}

// ---- JSON con versión «pegada» al objeto (para que guardarJSON sepa qué versión se leyó) ----
const versiones = new WeakMap();
export const versionDe = (o) => (o && typeof o === 'object' ? versiones.get(o) ?? null : null);
export function fijarVersion(obj, v) {
  if (v != null && obj && typeof obj === 'object') versiones.set(obj, v);
  return obj;
}
export function conVersion(nuevo, viejo) {
  const v = versionDe(viejo);
  if (v != null && nuevo && typeof nuevo === 'object') versiones.set(nuevo, v);
  return nuevo;
}

export async function leerJSON(clave, porDefecto = () => null) {
  const r = await storeGet(clave);
  let v = porDefecto();
  if (r?.value) {
    try { v = JSON.parse(r.value); } catch { console.error(`Dato corrupto: ${clave}`); }
  }
  // Versión 0 = «no existía»: si otra persona lo crea antes de que guardemos, también es conflicto.
  const version = r ? r.version : usaD1() ? 0 : null;
  if (v && typeof v === 'object' && version != null) versiones.set(v, version);
  return v;
}

// opts.version: undefined = la del objeto leído (guardado seguro); null = guardar sin comprobar.
export async function guardarJSON(clave, obj, opts = {}) {
  const version = opts.version !== undefined ? opts.version : versionDe(obj);
  const nueva = await storeSet(clave, JSON.stringify(obj), { ...opts, version });
  if (nueva != null && obj && typeof obj === 'object') versiones.set(obj, nueva);
  return nueva;
}

// Repite una operación de leer-cambiar-guardar si otra persona guardó a la vez.
export async function reintentando(fn, intentos = 4) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (!e?.conflicto || i >= intentos - 1) throw e;
      await new Promise((r) => setTimeout(r, 30 + Math.random() * 80));
    }
  }
}

// ---- Historial y copias (pestaña Equipo → Historial) ----
// `cliente`: el id del cliente o AGENCIA. Sin D1 no hay nada que enseñar.
export async function historial(cliente, { limite = 200 } = {}) {
  const d = db();
  if (!d) return [];
  await esquema(d);
  const { results } = await d.prepare('SELECT id, clave, version, por, en, motivo, bytes FROM historial WHERE cliente = ? ORDER BY id DESC LIMIT ?')
    .bind(cliente, Math.min(Math.max(1, limite), 500)).all();
  return results;
}

export async function copias(cliente, clave) {
  const d = db();
  if (!d) return [];
  await esquema(d);
  const sql = `SELECT id, clave, version, en, length(valor) AS bytes FROM copias WHERE cliente = ?${clave ? ' AND clave = ?' : ''} ORDER BY id DESC LIMIT 300`;
  const { results } = await d.prepare(sql).bind(...(clave ? [cliente, clave] : [cliente])).all();
  return results;
}

export async function leerCopia(id) {
  const d = db();
  if (!d) return null;
  await esquema(d);
  return d.prepare('SELECT id, cliente, clave, version, valor, en FROM copias WHERE id = ?').bind(Number(id) || 0).first();
}

// Todos los datos de un cliente (para descargarlos). Sin las fotos, que pesan.
export async function exportar(cliente) {
  const d = db();
  if (!d) return [];
  await esquema(d);
  const { results } = await d.prepare("SELECT clave, valor, version, actualizado, por FROM datos WHERE cliente = ? AND clave NOT LIKE 'lsd_foto_%' ORDER BY clave").bind(cliente).all();
  return results;
}

// Caché compartida (D1) para lo caro de calcular (resúmenes que descargan miles de contactos de GHL,
// recuentos de VIP…): la memoria de cada servidor de Cloudflare dura poco y no la ven los demás, así que
// sin esto cada servidor volvía a pedirlo todo a GHL. `fresh` la salta y guarda lo nuevo para todos.
// Sin D1 (desarrollo local) no guarda nada: siempre calcula.
export async function cacheCompartida(clave, ttlMs, calcular, { fresh = false, alCalcular = null } = {}) {
  const d = db();
  const cliente = clienteActual().id;
  if (d && !fresh) {
    try {
      await esquema(d);
      const r = await d.prepare('SELECT en, valor FROM cache_compartida WHERE cliente = ? AND clave = ?').bind(cliente, clave).first();
      if (r && r.en > Date.now() - ttlMs) return JSON.parse(r.valor);
    } catch (e) { console.error('cacheCompartida (lectura)', e.message); }
  }
  const valor = await calcular();
  alCalcular?.();
  if (d) {
    try {
      await d.prepare('INSERT INTO cache_compartida (cliente, clave, en, valor) VALUES (?, ?, ?, ?) ON CONFLICT (cliente, clave) DO UPDATE SET en = excluded.en, valor = excluded.valor')
        .bind(cliente, clave, Date.now(), JSON.stringify(valor)).run();
    } catch (e) { console.error('cacheCompartida (escritura)', e.message); }
  }
  return valor;
}

// Leer y escribir directamente un valor de la caché compartida (p. ej. «SendFlow bloqueado hasta…»).
const compartidaMem = new Map();
export async function leerCompartida(clave, ttlMs) {
  const d = db();
  const cliente = clienteActual().id;
  if (!d) {
    const r = compartidaMem.get(`${cliente}|${clave}`);
    return r && r.en > Date.now() - ttlMs ? r.valor : null;
  }
  try {
    await esquema(d);
    const r = await d.prepare('SELECT en, valor FROM cache_compartida WHERE cliente = ? AND clave = ?').bind(cliente, clave).first();
    return r && r.en > Date.now() - ttlMs ? JSON.parse(r.valor) : null;
  } catch (e) { console.error('leerCompartida', e.message); return null; }
}
export async function guardarCompartida(clave, valor) {
  const d = db();
  const cliente = clienteActual().id;
  if (!d) { compartidaMem.set(`${cliente}|${clave}`, { en: Date.now(), valor }); return; }
  try {
    await esquema(d);
    await d.prepare('INSERT INTO cache_compartida (cliente, clave, en, valor) VALUES (?, ?, ?, ?) ON CONFLICT (cliente, clave) DO UPDATE SET en = excluded.en, valor = excluded.valor')
      .bind(cliente, clave, Date.now(), JSON.stringify(valor)).run();
  } catch (e) { console.error('guardarCompartida', e.message); }
}
