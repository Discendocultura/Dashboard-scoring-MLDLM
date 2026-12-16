// 🌐 Visitas de las páginas de los embudos (Métricas → Visitas): visitantes únicos de cada página donde está el código de
// AlquimIA (tracker.js), por día, por origen y por dispositivo, y cuántos pasan de una página a la siguiente.
// Lo común al tracker (lo que manda), al servidor (handlers/paginas.js) y al panel (visitas-panel.js).

// «https://www.midominio.com/Registro/?utm_source=x#a» → «midominio.com/registro» (sin protocolo, www, parámetros ni / final).
export function normUrl(u) {
  let s = String(u || '').trim().toLowerCase();
  if (!s) return '';
  s = s.replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[?#]/)[0].replace(/\/+$/, '');
  return /^[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/.test(s) ? s.slice(0, 200) : '';
}

// De dónde llega: anuncios, email, redes, buscador, otra web o directo (sin origen).
export const ORIGENES = [
  ['ads', 'Anuncios', '📣'], ['email', 'Email', '✉️'], ['redes', 'Redes', '📱'], ['buscador', 'Buscadores', '🔎'], ['web', 'Otras webs', '🔗'], ['directo', 'Directo', '➡️'],
];
const REDES = /(^|\.)(facebook|instagram|fb|tiktok|youtube|youtu|t|twitter|x|linkedin|pinterest|threads|whatsapp|telegram|lm\.facebook|l\.facebook|l\.instagram)\.(com|me|co|net|org)$/;
const BUSCADORES = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|qwant)\./;
export function origenDe({ s = '', m = '', f = 0, r = '', host = '' } = {}) {
  const src = String(s).toLowerCase();
  const med = String(m).toLowerCase();
  if (f || /(paid|cpc|ppc|^ads?$|anuncio|paid_social|paidsocial)/.test(med)) return 'ads';
  if (/(e-?mail|newsletter|mailing|correo)/.test(`${src} ${med}`)) return 'email';
  if (/(facebook|instagram|^fb$|^ig$|tiktok|youtube|^yt$|twitter|linkedin|whatsapp|telegram|social|bio)/.test(`${src} ${med}`)) return 'redes';
  const ref = String(r).toLowerCase().replace(/^www\./, '');
  if (ref && host && (ref === host || ref.endsWith(`.${host}`) || host.endsWith(`.${ref}`))) return src ? 'web' : 'directo'; // de otra página tuya
  if (REDES.test(ref)) return 'redes';
  if (BUSCADORES.test(ref)) return 'buscador';
  if (ref) return 'web';
  return src ? 'web' : 'directo';
}

// Pasos del embudo a partir de sus páginas configuradas ({ nombre: url }): sin los enlaces que no son páginas tuyas
// (WhatsApp, Zoom, pasarelas) y con las dos de registro (orgánico y publicidad) juntas en un paso.
const NO_PAGINA = /(^|\.)(whatsapp\.com|wa\.me|chat\.whatsapp\.com|zoom\.us|t\.me|telegram\.me|calendly\.com|youtube\.com|youtu\.be|vimeo\.com)(\/|$)/;
export function pasosDeEmbudo(urls = {}) {
  const pasos = [];
  for (const [nombre, u] of Object.entries(urls || {})) {
    const n = normUrl(u);
    if (!n || NO_PAGINA.test(n.split('/')[0]) || /grupo de whatsapp/i.test(nombre)) continue;
    const esRegistro = /^página de registro/i.test(nombre);
    const previo = pasos.find((p) => (esRegistro && p.registro) || p.urls.includes(n));
    if (previo) { if (!previo.urls.includes(n)) previo.urls.push(n); continue; }
    pasos.push({ nombre: esRegistro ? 'Página de registro' : nombre, urls: [n], ...(esRegistro ? { registro: true } : {}) });
  }
  return pasos.slice(0, 12);
}

// Periodos del panel: { desde, hasta } (AAAA-MM-DD, ambos incluidos).
export function rangoDe(preset, { hoy, lanzamiento = null } = {}) {
  const dia = (n) => new Date(Date.parse(`${hoy}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  if (preset === 'lanzamiento' && lanzamiento?.desde) return { desde: lanzamiento.desde, hasta: lanzamiento.hasta && lanzamiento.hasta < hoy ? lanzamiento.hasta : hoy };
  if (preset === 'hoy') return { desde: hoy, hasta: hoy };
  const n = { '7d': 7, '30d': 30, '90d': 90 }[preset] || 30;
  return { desde: dia(n - 1), hasta: hoy };
}

// ---------- Mapa de calor ----------
// Junta las visitas de una página (de visitasMapa) para pintarla. `compradores` (Set de ids de GHL) y `quien`
// ('todos' | 'compran' | 'no') separan a quien compró. → { n, alto (mediana, px), clics: [[x 0–1, y 0–1]], llegan: % que
// llega a cada tramo del 5 % (20), atencion: segundos de media a la vista de cada tramo (20), medio: % medio que bajan }.
export function agregarMapa(visitas = [], { compradores = null, quien = 'todos' } = {}) {
  const vs = visitas.filter((v) => (quien === 'todos' || !compradores ? true : quien === 'compran' ? compradores.has(v.c) : !compradores.has(v.c)));
  const n = vs.length;
  const altos = vs.map((v) => v.h).filter((h) => h > 0).sort((a, b) => a - b);
  const alto = altos.length ? altos[Math.floor(altos.length / 2)] : 0;
  const clics = [];
  for (const v of vs) for (const [x, y] of v.k || []) if (v.h) clics.push([x / 1000, Math.min(1, y / v.h)]);
  const llegan = Array.from({ length: 20 }, (_, i) => (n ? Math.round((vs.filter((v) => v.p >= (i * 5) + 1).length / n) * 100) : 0));
  const atencion = Array.from({ length: 20 }, (_, i) => (n ? Math.round((vs.reduce((t, v) => t + (Number(v.t?.[i]) || 0), 0) / n) * 10) / 10 : 0));
  const medio = n ? Math.round(vs.reduce((t, v) => t + v.p, 0) / n) : 0;
  return { n, alto, clics, llegan, atencion, medio, final: n ? Math.round((vs.filter((v) => v.p >= 90).length / n) * 100) : 0 };
}
