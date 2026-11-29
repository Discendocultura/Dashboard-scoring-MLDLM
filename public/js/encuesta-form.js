// 📋 Formularios de encuesta de AlquimIA (solo embudos de lanzamiento): en vez del formulario nativo de GHL, uno propio
// con los colores de la marca, una pregunta por pantalla. Las respuestas se guardan en los MISMOS campos
// personalizados de GHL y se pone la etiqueta de encuesta del lanzamiento: Leads → Encuesta, Métricas y el scoring
// siguen igual. Lo común al panel (Crear → Encuesta), al servidor (handlers/encuesta.js) y a las pruebas.

const txt = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const largo = (v, max = 2000) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);

// Tipo de pregunta según el tipo del campo de GHL (null: no sirve para una encuesta).
const UNA = new Set(['SINGLE_OPTIONS', 'RADIO', 'DROPDOWN']);
const VARIAS = new Set(['MULTIPLE_OPTIONS', 'CHECKBOX']);
const NUMERO = new Set(['NUMERICAL', 'MONETORY', 'MONETARY']);
const CORTO = new Set(['TEXT', 'PHONE', 'EMAIL']);
const LARGO = new Set(['LARGE_TEXT', 'TEXTBOX_LIST']);
export function tipoDeCampo(dataType) {
  const t = String(dataType || '').toUpperCase();
  if (UNA.has(t)) return 'una';
  if (VARIAS.has(t)) return 'varias';
  if (NUMERO.has(t)) return 'numero';
  if (CORTO.has(t)) return 'corto';
  if (LARGO.has(t)) return 'largo';
  if (t === 'DATE') return 'fecha';
  return null;
}
export const TIPOS = {
  una: { label: 'Una opción', ico: '🔘' },
  varias: { label: 'Varias opciones', ico: '☑️' },
  numero: { label: 'Número', ico: '🔢' },
  corto: { label: 'Texto corto', ico: '✏️' },
  largo: { label: 'Texto largo', ico: '📝' },
  fecha: { label: 'Fecha', ico: '📅' },
};
export const ESTILOS = [['tarjetas', 'Una pregunta por pantalla'], ['lista', 'Todas en una página']];

export const MAX_PREGUNTAS = 15;
const MAX_OPCIONES = 30;
const color = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '').trim()) ? String(v).trim().toLowerCase() : '');
const url = (v) => { const s = String(v || '').trim(); return /^https:\/\/\S+$/i.test(s) ? s.slice(0, 1000) : ''; };

// Limpia el formulario guardado. `campos` (de GHL: { id, name, tipo, opciones }) completa el tipo y las opciones.
export function sanitizeForm(f = {}, campos = []) {
  const porId = new Map((campos || []).map((c) => [c.id, c]));
  const vistas = new Set();
  const preguntas = (Array.isArray(f.preguntas) ? f.preguntas : []).map((p) => {
    const id = txt(p?.id, 60).replace(/[^\w.-]/g, '');
    if (!id || vistas.has(id)) return null;
    vistas.add(id);
    const c = porId.get(id);
    const tipo = (c && tipoDeCampo(c.tipo)) || (TIPOS[p.tipo] ? p.tipo : null);
    if (!tipo) return null;
    const opciones = [...new Set((c?.opciones?.length ? c.opciones : Array.isArray(p.opciones) ? p.opciones : []).map((o) => txt(o, 120)).filter(Boolean))].slice(0, MAX_OPCIONES);
    return {
      id, tipo, campo: txt(c?.name || p.campo, 160),
      texto: txt(p.texto || c?.name || p.campo, 240), ayuda: txt(p.ayuda, 240),
      obligatoria: p.obligatoria !== false,
      ...(tipo === 'una' || tipo === 'varias' ? { opciones } : {}),
      ...(tipo === 'numero' ? { min: Number.isFinite(Number(p.min)) && p.min !== '' && p.min != null ? Number(p.min) : null, max: Number.isFinite(Number(p.max)) && p.max !== '' && p.max != null ? Number(p.max) : null } : {}),
    };
  }).filter(Boolean).slice(0, MAX_PREGUNTAS);
  return {
    activo: Boolean(f.activo),
    estilo: ESTILOS.some(([id]) => id === f.estilo) ? f.estilo : 'tarjetas',
    titulo: txt(f.titulo, 120) || 'Cuéntanos un poco sobre ti',
    intro: largo(f.intro, 500) || 'Son solo unas preguntas y nos ayudan a preparar la clase pensando en ti.',
    boton: txt(f.boton, 40) || 'Empezar',
    duracion: txt(f.duracion, 30) || '1 minuto',
    graciasTitulo: txt(f.graciasTitulo, 120) || '¡Gracias! Ya lo tenemos',
    graciasTexto: largo(f.graciasTexto, 500) || 'Con tus respuestas prepararemos todo pensando en ti.',
    redirigir: url(f.redirigir),
    etiquetaExtra: txt(f.etiquetaExtra, 80).toLowerCase(),
    // Colores propios (si se quieren distintos a los de la marca).
    color1: color(f.color1), color2: color(f.color2),
    oscuro: Boolean(f.oscuro),
    preguntas,
    actualizado: txt(f.actualizado, 30), por: txt(f.por, 60),
  };
}

// Formulario nuevo: las preguntas de la encuesta del lanzamiento (Configuración → Captación), con su tipo de GHL.
export function formPorDefecto(preguntasLanz = [], campos = []) {
  return sanitizeForm({ activo: false, preguntas: preguntasLanz.map((p) => ({ id: p.id, texto: p.name })) }, campos);
}

// Respuestas recibidas → los valores para GHL ([{ id, value }]) o el primer error, pregunta a pregunta.
export function validarRespuestas(form, respuestas = {}) {
  const valores = [];
  for (const p of form.preguntas || []) {
    const r = respuestas?.[p.id];
    const vacio = r == null || (Array.isArray(r) ? !r.length : String(r).trim() === '');
    if (vacio) {
      if (p.obligatoria) return { ok: false, id: p.id, error: 'Esta pregunta es obligatoria' };
      continue;
    }
    if (p.tipo === 'una') {
      const v = txt(Array.isArray(r) ? r[0] : r, 120);
      if (p.opciones?.length && !p.opciones.includes(v)) return { ok: false, id: p.id, error: 'Elige una de las opciones' };
      valores.push({ id: p.id, value: v });
    } else if (p.tipo === 'varias') {
      const v = [...new Set((Array.isArray(r) ? r : [r]).map((x) => txt(x, 120)).filter(Boolean))];
      if (p.opciones?.length && v.some((x) => !p.opciones.includes(x))) return { ok: false, id: p.id, error: 'Elige entre las opciones' };
      valores.push({ id: p.id, value: v.slice(0, MAX_OPCIONES) });
    } else if (p.tipo === 'numero') {
      const n = Number(String(r).replace(',', '.'));
      if (!Number.isFinite(n)) return { ok: false, id: p.id, error: 'Escribe un número' };
      if ((p.min != null && n < p.min) || (p.max != null && n > p.max)) return { ok: false, id: p.id, error: `Entre ${p.min ?? '…'} y ${p.max ?? '…'}` };
      valores.push({ id: p.id, value: n });
    } else if (p.tipo === 'fecha') {
      const v = txt(r, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false, id: p.id, error: 'Elige una fecha' };
      valores.push({ id: p.id, value: v });
    } else {
      valores.push({ id: p.id, value: p.tipo === 'largo' ? largo(r, 2000) : txt(r, 300) });
    }
  }
  return { ok: true, valores };
}

// ---- Colores de la marca ----
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => { const [r, g, b] = hex2rgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
// Texto legible sobre un color: blanco o casi negro.
export const tintaSobre = (bg) => (contraste(bg, '#ffffff') >= 3 ? '#ffffff' : '#1c1917');
// Mezcla dos colores (t de 0 a 1 hacia `b`).
export function mezcla(a, b, t) {
  const [x, y] = [hex2rgb(a), hex2rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
// Tema del formulario: los colores del formulario, si los tiene; si no, los de la marca (Equipo → Marca); si no, los de AlquimIA.
export function temaDe(form = {}, marca = {}) {
  const c1 = color(form.color1) || color(marca.color1) || '#f05200';
  const c2 = color(form.color2) || color(marca.color2) || color(marca.color3) || mezcla(c1, '#000000', 0.35);
  const acento = color(marca.color3) && !form.color1 ? color(marca.color3) : c1;
  const oscuro = Boolean(form.oscuro);
  const fondo = oscuro ? mezcla(c2, '#000000', 0.78) : (color(marca.colorFondo) && contraste(marca.colorFondo, '#1c1917') > 7 ? color(marca.colorFondo) : mezcla(c1, '#ffffff', 0.94));
  const texto = oscuro ? '#ffffff' : (color(marca.colorTexto) && contraste(marca.colorTexto, fondo) > 4.5 ? color(marca.colorTexto) : '#1c1917');
  return {
    // Texto sobre los botones y las opciones elegidas (degradado del acento al secundario): según su tono medio.
    c1, c2, acento, fondo, texto, oscuro, tinta: tintaSobre(mezcla(acento, c2, 0.5)),
    fuenteTitulos: txt(marca.fuenteTitulos, 60).replace(/[^\w\s-]/g, ''), fuenteTexto: txt(marca.fuenteTexto, 60).replace(/[^\w\s-]/g, ''),
    logo: url(marca.logo),
  };
}

// ---- Resumen de lo recibido (para el panel): cuántas, por día y el reparto de cada pregunta ----
//   envios: [{ at, r: { [id]: valor } }]
export function resumenEnvios(form, envios = [], { hoy = new Date().toISOString().slice(0, 10) } = {}) {
  const porDia = new Map();
  for (const e of envios) { const d = new Date(e.at).toISOString().slice(0, 10); porDia.set(d, (porDia.get(d) || 0) + 1); }
  const dias = [];
  for (let i = 13; i >= 0; i--) { const d = new Date(Date.parse(`${hoy}T12:00:00Z`) - i * 86_400_000).toISOString().slice(0, 10); dias.push({ dia: d, n: porDia.get(d) || 0 }); }
  const preguntas = (form.preguntas || []).map((p) => {
    const vals = envios.map((e) => e.r?.[p.id]).filter((v) => v != null && v !== '' && !(Array.isArray(v) && !v.length));
    if (p.tipo === 'una' || p.tipo === 'varias') {
      const cuenta = new Map((p.opciones || []).map((o) => [o, 0]));
      for (const v of vals) for (const o of Array.isArray(v) ? v : [v]) cuenta.set(o, (cuenta.get(o) || 0) + 1);
      return { id: p.id, texto: p.texto, tipo: p.tipo, n: vals.length, opciones: [...cuenta].map(([o, n]) => ({ o, n, pct: vals.length ? Math.round((n / vals.length) * 100) : 0 })).sort((a, b) => b.n - a.n) };
    }
    if (p.tipo === 'numero') {
      const ns = vals.map(Number).filter(Number.isFinite);
      return { id: p.id, texto: p.texto, tipo: p.tipo, n: ns.length, media: ns.length ? Math.round((ns.reduce((t, x) => t + x, 0) / ns.length) * 10) / 10 : null, min: ns.length ? Math.min(...ns) : null, max: ns.length ? Math.max(...ns) : null };
    }
    return { id: p.id, texto: p.texto, tipo: p.tipo, n: vals.length, ultimas: vals.slice(-5).reverse().map((v) => txt(v, 160)) };
  });
  return { total: envios.length, hoyN: porDia.get(hoy) || 0, dias, preguntas };
}

// Código para pegar en la página de GHL (un bloque de código personalizado) y el enlace directo.
export const codigoInsertar = (origin, code, cliente = '') => `<div data-lsd-encuesta></div>\n<script src="${origin}/encuesta.js?l=${encodeURIComponent(code)}${cliente ? `&c=${encodeURIComponent(cliente)}` : ''}" defer></script>`;
export const enlaceDirecto = (origin, code, cliente = '') => `${origin}/encuesta?l=${encodeURIComponent(code)}${cliente ? `&c=${encodeURIComponent(cliente)}` : ''}&cid={{contact.id}}`;
