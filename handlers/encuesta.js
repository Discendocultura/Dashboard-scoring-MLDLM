// Formulario de encuesta de AlquimIA, la parte PÚBLICA (lo rellena la lead; ver public/encuesta.js y /encuesta).
//   GET  /api/encuesta?l=<código>[&c=<cliente>]  → { activo, form: { títulos y preguntas }, tema, siteKey }
//   POST /api/encuesta { l, cid | email (+ nombre), respuestas: { [campo]: valor }, hp, turnstile }
//        → guarda las respuestas en los campos de GHL de ese contacto y le pone la etiqueta de encuesta del lanzamiento.
// Quién es: su id de GHL (?cid={{contact.id}} en el enlace, o el que recuerda tracker.js); si no, su email. Sin id, la
// verificación anti-bots (Turnstile) es obligatoria si está configurada. Nunca se cambia el nombre ni el móvil de
// un contacto que ya existe: solo los campos de la encuesta y la etiqueta.
import { dentroDelLimite } from '../lib/intentos.js';
import { turnstileSiteKey, verifyTurnstile } from '../lib/turnstile.js';
import { getContact, findContactByEmail, upsertContact, setContactFields, addTags } from '../lib/ghl.js';
import { leerForm, anotarEnvio, marcaParaForm, codigoValido } from '../lib/encuesta-form.js';
import { validarRespuestas, temaDe } from '../public/js/encuesta-form.js';
import { json, readBody, errorResponse, isEmail, CORS_HEADERS } from '../lib/http.js';

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

const esCid = (v) => /^[A-Za-z0-9]{8,40}$/.test(String(v || ''));
// Lo que ve la lead (sin el nombre del campo de GHL ni quién lo cambió).
const publico = (f) => ({
  estilo: f.estilo, titulo: f.titulo, intro: f.intro, boton: f.boton, duracion: f.duracion, graciasTitulo: f.graciasTitulo, graciasTexto: f.graciasTexto, redirigir: f.redirigir,
  preguntas: f.preguntas.map(({ id, tipo, texto, ayuda, obligatoria, opciones, min, max }) => ({ id, tipo, texto, ayuda, obligatoria, ...(opciones ? { opciones } : {}), ...(min != null ? { min } : {}), ...(max != null ? { max } : {}) })),
});

export async function GET(request) {
  try {
    const code = new URL(request.url).searchParams.get('l') || '';
    const d = await leerForm(code);
    if (!d) return json({ error: 'Encuesta no encontrada' }, 404, CORS_HEADERS);
    if (!d.form.activo || !d.form.preguntas.length) return json({ activo: false }, 200, CORS_HEADERS);
    const marca = await marcaParaForm();
    return json({ activo: true, form: publico(d.form), tema: temaDe(d.form, marca), marca: marca.nombre || '', siteKey: turnstileSiteKey() }, 200, CORS_HEADERS);
  } catch (e) {
    return errorResponse(e, CORS_HEADERS);
  }
}

export async function POST(request) {
  try {
    const body = await readBody(request);
    if (body.hp) return json({ ok: false, error: 'bot' }, 200, CORS_HEADERS);
    if (!(await dentroDelLimite(request, 'encuesta', 30))) return json({ ok: false, error: 'rate' }, 429, CORS_HEADERS);
    const code = String(body.l || '');
    if (!codigoValido(code)) return json({ ok: false, error: 'launch' }, 404, CORS_HEADERS);
    const d = await leerForm(code);
    if (!d?.form.activo) return json({ ok: false, error: 'cerrada' }, 404, CORS_HEADERS);
    const v = validarRespuestas(d.form, body.respuestas);
    if (!v.ok) return json({ ok: false, error: 'respuesta', id: v.id, mensaje: v.error }, 200, CORS_HEADERS);

    // ¿Quién es?
    let contact = esCid(body.cid) ? await getContact(body.cid) : null;
    if (!contact) {
      const email = String(body.email || '').trim().toLowerCase();
      if (!isEmail(email)) return json({ ok: false, error: 'email' }, 200, CORS_HEADERS);
      if (!(await verifyTurnstile(body.turnstile, request.headers.get('cf-connecting-ip')))) return json({ ok: false, error: 'turnstile', siteKey: turnstileSiteKey() }, 200, CORS_HEADERS);
      contact = await findContactByEmail(email);
      // Nueva: se crea con su email y su nombre (a quien ya existe no se le toca el nombre).
      if (!contact) contact = await upsertContact({ email, firstName: String(body.nombre || '').trim().slice(0, 60), source: 'Encuesta AlquimIA' });
      if (!contact) return json({ ok: false, error: 'contacto' }, 502, CORS_HEADERS);
    }
    await setContactFields(contact.id, v.valores);
    const tags = [d.launch.encuestaTag, d.form.etiquetaExtra].filter(Boolean);
    if (tags.length) await addTags(contact.id, tags);
    await anotarEnvio(code, { at: Date.now(), cid: contact.id, nombre: String(contact.firstName || contact.name || '').split(' ')[0].slice(0, 40), r: Object.fromEntries(v.valores.map((x) => [x.id, x.value])) });
    return json({ ok: true, cid: contact.id, redirigir: d.form.redirigir || '' }, 200, CORS_HEADERS);
  } catch (e) {
    return errorResponse(e, CORS_HEADERS);
  }
}
