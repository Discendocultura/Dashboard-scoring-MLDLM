// Cliente mínimo de la API v2 de GoHighLevel (Private Integration Token, sin coste por llamada).
import { env } from './env.js';
import * as mock from './mock.js';
import { clienteActual, envCliente, sufijo } from './cliente.js';

const BASE = 'https://services.leadconnectorhq.com';
const VERSION = '2021-07-28';
// Los endpoints de calendarios de GHL piden otra versión de la API.
const VERSION_CALENDARIOS = '2021-04-15';

// El cliente de ejemplo siempre usa los datos inventados: nunca toca un GHL de verdad.
const useMock = () => env.GHL_MOCK === '1' || Boolean(clienteActual().ejemplo);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Token y subcuenta del cliente de esta petición (el principal: GHL_TOKEN y GHL_LOCATION_ID).
function creds() {
  const c = clienteActual();
  const token = envCliente('GHL_TOKEN', c);
  const locationId = c.principal ? env.GHL_LOCATION_ID : c.locationId;
  if (!token || !locationId) {
    const falta = c.principal ? 'Faltan GHL_TOKEN o GHL_LOCATION_ID en las variables de entorno' : `Falta conectar el GHL de «${c.nombre}»: añade GHL_TOKEN_${sufijo(c.id)} en Cloudflare y su subcuenta en Agencia → Añadir nuevo cliente`;
    throw Object.assign(new Error(falta), { status: 503, publicMessage: falta });
  }
  return { token, locationId };
}
// ¿Tiene este cliente su GHL conectado? (para la lista de clientes)
export const ghlConectado = (c) => Boolean(env.GHL_MOCK === '1' || c?.ejemplo || (envCliente('GHL_TOKEN', c) && (c.principal ? env.GHL_LOCATION_ID : c.locationId)));

export class GhlError extends Error {
  constructor(status, body) {
    super(`GHL ${status}: ${body.slice(0, 300)}`);
    this.status = status === 404 ? 404 : 502;
    this.ghlStatus = status;
    this.publicMessage = status === 401 || status === 403
      ? 'GoHighLevel ha rechazado el token: revisa que GHL_TOKEN sea válido y tenga los permisos necesarios'
      : 'Error al hablar con GoHighLevel';
  }
}

async function ghl(path, { method = 'GET', query, body, version = VERSION, base = BASE } = {}) {
  const { token } = creds();
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(query || {})) if (v != null) url.searchParams.set(k, v);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Version: version,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    // Límite de GHL: ~100 peticiones / 10 s por subcuenta. Reintentamos con espera (y algo de azar para
    // no reintentar todas a la vez). Un error 5xx al CREAR algo (email, oportunidad, nota…) no se repite:
    // GHL puede haberlo hecho ya y saldría duplicado. Las búsquedas, el upsert y las etiquetas sí se repiten.
    const repetible = method !== 'POST' || /\/(search|upsert|tags)\b/.test(path);
    if ((res.status === 429 || (res.status >= 500 && repetible)) && attempt < 4) {
      await sleep(600 * 2 ** attempt + Math.random() * 400);
      continue;
    }
    if (!res.ok) throw new GhlError(res.status, await res.text());
    const text = await res.text();
    return text ? JSON.parse(text) : {};
  }
}

// `fields`: ids de campos personalizados que se envían al navegador (solo los necesarios:
// nunca mandamos todos, porque algunos pueden ser privados).
// Origen del registro: última atribución (la del registro en este embudo) o, si no hay, la primera.
// Formularios instantáneos de Meta: no hay URL con UTM, pero GHL puede guardar el anuncio en la
// atribución (adId, adGroupId/adSetId, campaignId). Se usan como si fueran las UTM.
export function sourceDe(a = {}) {
  const ad = a.utmContent || a.adId || a.ad_id || '';
  const adset = a.utmTerm || a.utmKeyword || a.adGroupId || a.adSetId || a.adsetId || a.adset_id || '';
  const campaign = a.utmCampaign || a.campaignId || a.campaign_id || a.campaign || '';
  const deFormulario = !a.utmContent && !a.utmCampaign && Boolean(a.adId || a.adGroupId || a.adSetId || a.campaignId || /lead.?(form|ad)|formulario/i.test(`${a.medium || ''} ${a.sessionSource || ''} ${a.adSource || ''}`));
  return {
    source: a.utmSource || (deFormulario ? 'formulario-meta' : '') || a.sessionSource || '',
    medium: a.utmMedium || (deFormulario ? 'paid' : '') || a.medium || '',
    campaign,
    term: adset,
    content: ad,
  };
}

// Origen del contacto: la última atribución con anuncio. GHL la pisa con cada visita o formulario posterior (la
// encuesta, la entrada VIP…), que llegan sin UTM: entonces vale la primera, la del registro desde el anuncio.
const conAnuncio = (a) => Boolean(a && (a.utmCampaign || a.utmTerm || a.utmContent || a.campaignId || a.adGroupId || a.adSetId || a.adId));
export function source(c) {
  // La búsqueda de contactos puede traerlas como lista (`attributions`, con isFirst / isLast).
  const lista = Array.isArray(c.attributions) ? c.attributions : [];
  const deLista = (k) => lista.find((x) => x?.[k]) || null;
  const lleno = (o) => (o && Object.keys(o).length ? o : null);
  const last = lleno(c.lastAttributionSource) || deLista('isLast');
  const first = lleno(c.attributionSource) || deLista('isFirst');
  const a = [last, first].find(conAnuncio) || last || first || {};
  return sourceDe(a);
}

// Si la configuración indica en qué campos personalizados se guardan campaña / conjunto / anuncio de los
// formularios instantáneos, completan el origen de quien no trae UTM.
export function aplicarCamposFormulario(contact, formAds = {}) {
  const cf = contact?.cf || {};
  const ad = formAds.ad && cf[formAds.ad];
  const adset = formAds.adset && cf[formAds.adset];
  const campaign = formAds.campaign && cf[formAds.campaign];
  if (!contact || (!ad && !adset && !campaign) || contact.src?.content) return contact;
  contact.src = {
    source: contact.src?.source || 'formulario-meta',
    medium: contact.src?.medium || 'paid',
    campaign: String(campaign || contact.src?.campaign || ''),
    term: String(adset || contact.src?.term || ''),
    content: String(ad || ''),
  };
  return contact;
}

// Campos que puede usar una pregunta de la encuesta del avatar: todos los que guardan una respuesta (opciones: radio,
// casillas, desplegables; el resto, como texto). Fuera los que no son una respuesta (fechas, archivos y firmas).
// `tipo`: el que le corresponde en el dashboard (edad lo elige la persona).
const TIPO_OPCIONES = new Set(['RADIO', 'CHECKBOX', 'SINGLE_OPTIONS', 'MULTIPLE_OPTIONS']);
const NO_ENCUESTA = new Set(['DATE', 'FILE_UPLOAD', 'SIGNATURE']);
export const tipoEncuesta = (dataType) => (NO_ENCUESTA.has(dataType) ? null : TIPO_OPCIONES.has(dataType) ? 'opciones' : 'texto');
export async function listSurveyFields() {
  const campos = useMock() ? mock.listAllFields().map((f) => ({ ...f, dataType: f.tipo }))
    : ((await ghl(`/locations/${creds().locationId}/customFields`, { query: { model: 'contact' } })).customFields || []);
  return campos.filter((f) => tipoEncuesta(f.dataType))
    .map((f) => ({ id: f.id, name: String(f.name || '').trim(), tipo: tipoEncuesta(f.dataType) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
}

export async function listTextFields() {
  if (useMock()) return mock.listTextFields();
  const { locationId } = creds();
  const data = await ghl(`/locations/${locationId}/customFields`, { query: { model: 'contact' } });
  return (data.customFields || [])
    .filter((f) => ['TEXT', 'LARGE_TEXT', 'NUMERICAL'].includes(f.dataType))
    .map((f) => ({ id: f.id, name: f.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

function slim(c, fields = [], { conOpps = false } = {}) {
  const cf = {};
  for (const f of c.customFields || []) if (fields.includes(f.id)) cf[f.id] = f.value;
  const first = c.firstName || '';
  const last = c.lastName || '';
  const name = `${first} ${last}`.trim() || c.contactName || c.email || '';
  return {
    id: c.id,
    // Sin nombre en GHL, `name` cae en el email: ese no vale como nombre de pila (saldría en público).
    firstName: first || (name.includes('@') ? '' : name.split(' ')[0]) || '',
    name,
    email: (c.email || '').toLowerCase(),
    phone: c.phone || '',
    tags: c.tags || [],
    dateAdded: c.dateAdded || null,
    // Última actualización del contacto: cuando se le pone una etiqueta cambia (sirve de «día de compra»).
    dateUpdated: c.dateUpdated || null,
    cf,
    src: source(c),
    // Venta directa: en qué pipeline y etapa tiene oportunidades (para detectar la que crea el workflow de compra).
    ...(conOpps ? { opps: (c.opportunities || []).map((o) => `${o.pipelineId}:${o.pipelineStageId}`) } : {}),
  };
}

export async function listTags() {
  if (useMock()) return mock.listTags();
  const { locationId } = creds();
  const data = await ghl(`/locations/${locationId}/tags`);
  return (data.tags || []).map((t) => t.name).sort((a, b) => a.localeCompare(b, 'es'));
}

// Crea una etiqueta en la subcuenta (nuevo lanzamiento: la de registro, si se pide).
export async function createTag(name) {
  if (useMock()) return mock.createTag(name);
  const { locationId } = creds();
  const data = await ghl(`/locations/${locationId}/tags`, { method: 'POST', body: { name } });
  return data?.tag || data;
}

// Una página de contactos con la etiqueta dada. `cursor` es el searchAfter de la página anterior.
// `orden`: 'asc' (de serie, del más antiguo al más nuevo) o 'desc' (los más nuevos primero).
export async function contactsByTag(tag, cursor, fields = [], { orden = 'asc', conOpps = false } = {}) {
  if (useMock()) return mock.contactsByTag(tag, cursor, fields, { orden, conOpps });
  const { locationId } = creds();
  const data = await ghl('/contacts/search', {
    method: 'POST',
    body: {
      locationId,
      pageLimit: 100,
      filters: [{ field: 'tags', operator: 'eq', value: tag }],
      sort: [{ field: 'dateAdded', direction: orden === 'desc' ? 'desc' : 'asc' }],
      ...(cursor ? { searchAfter: cursor } : {}),
    },
  });
  const raw = data.contacts || [];
  return {
    contacts: raw.map((c) => slim(c, fields, { conOpps })),
    total: data.total ?? null,
    cursor: raw.length === 100 ? raw[raw.length - 1].searchAfter || null : null,
  };
}

// UTM de un envío de formulario de GHL: GHL guarda con cada envío la página desde la que se hizo (con sus
// parámetros). Se buscan utm_campaign / utm_term / utm_content en sus datos o en las URL que lleve.
const UTM_K = { source: ['utm_source', 'utmSource'], campaign: ['utm_campaign', 'utmCampaign'], term: ['utm_term', 'utmTerm'], content: ['utm_content', 'utmContent'] };
const valorUtm = (v) => (typeof v === 'string' && v.trim() && !v.includes('{{') ? v.trim() : '');
export function utmDeEnvio(envio) {
  const u = {};
  const ver = (o, prof) => {
    if (o == null || prof > 6) return;
    if (typeof o === 'string') {
      if (!/[?&]utm_/.test(o)) return;
      try {
        const p = new URL(o, 'https://x.invalid').searchParams;
        for (const [k, [param]] of Object.entries(UTM_K)) if (!u[k] && valorUtm(p.get(param))) u[k] = valorUtm(p.get(param));
      } catch { /* no es una URL */ }
      return;
    }
    if (typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      const campo = Object.keys(UTM_K).find((c) => UTM_K[c].includes(k));
      if (campo) { if (!u[campo] && valorUtm(v)) u[campo] = valorUtm(v); } else ver(v, prof + 1);
    }
  };
  ver(envio, 0);
  return u.campaign || u.term || u.content ? { source: u.source || '', campaign: u.campaign || '', term: u.term || '', content: u.content || '' } : null;
}

// UTM con las que se registró cada contacto en un periodo, de los envíos de formularios: { contactId → utm }.
// Vale el primer envío con UTM del periodo (el registro): los formularios posteriores (encuesta, VIP…) no lo pisan.
// desde / hasta: 'AAAA-MM-DD'.
export async function utmDeFormularios({ desde, hasta }) {
  if (useMock()) return {};
  const { locationId } = creds();
  const out = {};
  for (let page = 1; page <= 100; page++) {
    const data = await ghl('/forms/submissions', { query: { locationId, page, limit: 100, startAt: desde, endAt: hasta } });
    const envios = data.submissions || [];
    for (const s of envios) {
      const u = s.contactId && utmDeEnvio(s);
      if (!u) continue;
      const en = Date.parse(s.createdAt) || 0;
      if (!out[s.contactId] || en < out[s.contactId].en) out[s.contactId] = { ...u, en };
    }
    if (envios.length < 100) break;
  }
  return out;
}

// Número de contactos con una etiqueta (una sola petición, sin descargar contactos).
export async function countByTag(tag) {
  if (useMock()) return mock.countByTag(tag);
  const { locationId } = creds();
  const data = await ghl('/contacts/search', {
    method: 'POST',
    body: { locationId, pageLimit: 1, filters: [{ field: 'tags', operator: 'eq', value: tag }] },
  });
  return Number(data.total) || 0;
}

// Campos personalizados de contacto de tipo fecha (para elegir la "fecha de compra").
export async function listDateFields() {
  if (useMock()) return mock.listDateFields();
  const { locationId } = creds();
  const data = await ghl(`/locations/${locationId}/customFields`, { query: { model: 'contact' } });
  return (data.customFields || [])
    .filter((f) => f.dataType === 'DATE')
    .map((f) => ({ id: f.id, name: f.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export async function getContact(id) {
  if (useMock()) return mock.getContact(id);
  try {
    const data = await ghl(`/contacts/${encodeURIComponent(id)}`);
    return data.contact ? slim(data.contact) : null;
  } catch (e) {
    if (e.status === 404 || [400, 422].includes(e.ghlStatus)) return null;
    throw e;
  }
}

// Contacto con TODOS sus campos personalizados (ficha completa del lead en Llamadas).
export async function getContactCompleto(id) {
  if (useMock()) return mock.getContact(id);
  try {
    const data = await ghl(`/contacts/${encodeURIComponent(id)}`);
    const c = data.contact;
    return c ? slim(c, (c.customFields || []).map((f) => f.id)) : null;
  } catch (e) {
    if (e.status === 404 || [400, 422].includes(e.ghlStatus)) return null;
    throw e;
  }
}

// Todos los campos personalizados de contacto (id → nombre y tipo), cacheados 10 minutos por cliente.
const camposCache = new Map();
export async function listAllFields() {
  if (useMock()) return mock.listAllFields();
  const { locationId } = creds();
  const hit = camposCache.get(locationId);
  if (hit && hit.at > Date.now() - 10 * 60_000) return hit.value;
  const data = await ghl(`/locations/${locationId}/customFields`, { query: { model: 'contact' } });
  const value = (data.customFields || []).map((f) => ({ id: f.id, name: f.name, tipo: f.dataType, ...(Array.isArray(f.picklistOptions) && f.picklistOptions.length ? { opciones: f.picklistOptions.map(String) } : {}) }));
  camposCache.set(locationId, { at: Date.now(), value });
  return value;
}

// Últimas notas del contacto (las del pipeline y las que deja la setter al anotar la llamada).
export async function getContactNotes(contactId) {
  if (useMock()) return mock.notes.filter((n) => n.contactId === contactId).map((n, i) => ({ body: n.body, dateAdded: new Date(Date.now() - i * 3_600_000).toISOString() }));
  const data = await ghl(`/contacts/${encodeURIComponent(contactId)}/notes`);
  return (data.notes || []).map((n) => ({ body: n.body || '', dateAdded: n.dateAdded || null }))
    .sort((a, b) => String(b.dateAdded).localeCompare(String(a.dateAdded)));
}

export async function findContactByEmail(email) {
  if (useMock()) return mock.findContactByEmail(email);
  const { locationId } = creds();
  const data = await ghl('/contacts/search/duplicate', { query: { locationId, email: email.trim().toLowerCase() } });
  return data.contact ? slim(data.contact) : null;
}

// Crea el contacto (o actualiza el existente con ese email) sin tocar sus etiquetas:
// las etiquetas se añaden aparte con addTags para no borrar las que ya tenga.
// Nunca lleva el móvil: con email y móvil, GHL puede emparejarlo por móvil con OTRO contacto (le cambia el
// email) o ignorar el móvil sin avisar. El teléfono se pone después, por id, con setContactPhone.
export async function upsertContact({ email, firstName, lastName, source }) {
  if (useMock()) return mock.upsertContact({ email, firstName, lastName });
  const { locationId } = creds();
  const body = { locationId, email: email.trim().toLowerCase(), source: source || 'Dashboard lead scoring' };
  if (firstName) body.firstName = firstName;
  if (lastName) body.lastName = lastName;
  const data = await ghl('/contacts/upsert', { method: 'POST', body });
  return data.contact ? slim(data.contact) : null;
}

// Pone el teléfono en la ficha de ESE contacto (por su id). El upsert con email y móvil no sirve: si el
// móvil ya es de otro contacto, GHL lo ignora sin avisar o actualiza el otro contacto según su ajuste de duplicados.
export async function setContactPhone(contactId, phone) {
  if (useMock()) return mock.setContactPhone(contactId, phone);
  const data = await ghl(`/contacts/${encodeURIComponent(contactId)}`, { method: 'PUT', body: { phone } });
  return data.contact ? slim(data.contact) : null;
}

// Respuestas de la encuesta (formulario de AlquimIA) en los campos personalizados de ESE contacto (por su id).
// Solo campos personalizados: nunca el nombre, el email ni el móvil.  campos: [{ id, value }]
export async function setContactFields(contactId, campos = []) {
  if (!campos.length) return null;
  if (useMock()) return mock.setContactFields(contactId, campos);
  const data = await ghl(`/contacts/${encodeURIComponent(contactId)}`, { method: 'PUT', body: { customFields: campos.map((c) => ({ id: c.id, field_value: c.value })) } });
  return data.contact ? slim(data.contact) : null;
}

export async function addTags(contactId, tags) {
  if (useMock()) return mock.addTags(contactId, tags);
  await ghl(`/contacts/${encodeURIComponent(contactId)}/tags`, { method: 'POST', body: { tags } });
}

// Envía un email desde GHL al contacto (se usa para el resumen diario).
// emailFrom (opcional): remitente «Nombre <dirección>»; la dirección debe ser de un dominio de envío verificado en GHL.
export async function sendEmail(contactId, { subject, html, emailFrom }) {
  if (useMock()) return mock.sendEmail(contactId, { subject, html, emailFrom });
  await ghl('/conversations/messages', { method: 'POST', body: { type: 'Email', contactId, subject, html, ...(emailFrom ? { emailFrom } : {}) } });
}

export async function removeTags(contactId, tags) {
  if (useMock()) return mock.removeTags(contactId, tags);
  await ghl(`/contacts/${encodeURIComponent(contactId)}/tags`, { method: 'DELETE', body: { tags } });
}

export async function listCustomValues() {
  if (useMock()) return mock.listCustomValues();
  const { locationId } = creds();
  const data = await ghl(`/locations/${locationId}/customValues`);
  return data.customValues || [];
}

export async function getCustomValue(name) {
  if (useMock()) return mock.getCustomValue(name);
  const { locationId } = creds();
  const data = await ghl(`/locations/${locationId}/customValues`);
  return (data.customValues || []).find((v) => v.name === name) || null;
}

export async function saveCustomValue(name, value) {
  if (useMock()) return mock.saveCustomValue(name, value);
  const { locationId } = creds();
  const existing = await getCustomValue(name);
  if (existing) {
    await ghl(`/locations/${locationId}/customValues/${existing.id}`, { method: 'PUT', body: { name, value } });
  } else {
    await ghl(`/locations/${locationId}/customValues`, { method: 'POST', body: { name, value } });
  }
}

// ---------- Llamadas: pipeline de oportunidades y calendario ----------
export async function getPipelines() {
  if (useMock()) return mock.getPipelines();
  const { locationId } = creds();
  const data = await ghl('/opportunities/pipelines', { query: { locationId } });
  return data.pipelines || [];
}

// Oportunidades de un pipeline (filtrando por etapa o contacto). Devuelve { opportunities, total }.
// `order`: 'added_desc' para las más nuevas primero (con `createdAt`, la hora exacta en que se creó).
export async function searchOpportunities({ pipelineId, pipelineStageId, contactId, limit = 100, page, order } = {}) {
  if (useMock()) return mock.searchOpportunities({ pipelineId, pipelineStageId, contactId, limit, page, order });
  const { locationId } = creds();
  // Este endpoint usa los parámetros con guion bajo (location_id…); con camelCase responde 422.
  const data = await ghl('/opportunities/search', { query: { location_id: locationId, pipeline_id: pipelineId, pipeline_stage_id: pipelineStageId, contact_id: contactId, limit, page, order } });
  return {
    opportunities: (data.opportunities || []).map((o) => ({
      id: o.id, contactId: o.contactId, pipelineStageId: o.pipelineStageId, status: o.status, name: o.name, createdAt: o.createdAt || '',
      phone: o.contact?.phone || '', email: o.contact?.email || '', tags: o.contact?.tags || [],
      src: sourceDe((o.attributions || []).find((x) => x.isLast) || (o.attributions || [])[0] || {}),
    })),
    total: data.meta?.total ?? null, // desconocido si GHL no lo da (no se supone que la página es todo)
  };
}

export async function createOpportunity({ pipelineId, pipelineStageId, contactId, name, status = 'open' }) {
  if (useMock()) return mock.createOpportunity({ pipelineId, pipelineStageId, contactId, name, status });
  const { locationId } = creds();
  const data = await ghl('/opportunities/', { method: 'POST', body: { locationId, pipelineId, pipelineStageId, contactId, name, status } });
  return data.opportunity || null;
}

export async function updateOpportunity(id, { pipelineId, pipelineStageId, status }) {
  if (useMock()) return mock.updateOpportunity(id, { pipelineStageId, status });
  await ghl(`/opportunities/${encodeURIComponent(id)}`, { method: 'PUT', body: { pipelineId, pipelineStageId, status } });
}

// Citas de un calendario entre dos instantes (ms).
export async function calendarEvents({ calendarId, startTime, endTime }) {
  if (useMock()) return mock.calendarEvents({ calendarId, startTime, endTime });
  const { locationId } = creds();
  const data = await ghl('/calendars/events', { query: { locationId, calendarId, startTime: String(startTime), endTime: String(endTime) }, version: VERSION_CALENDARIOS });
  return (data.events || []).map((e) => ({
    id: e.id, title: e.title || '', contactId: e.contactId || '', startTime: e.startTime, endTime: e.endTime,
    status: e.appointmentStatus || e.status || '', deleted: Boolean(e.deleted),
    creada: e.dateAdded || e.createdAt || '', // cuándo se reservó (para el impacto de los mensajes de WhatsApp)
  }));
}

export async function getCalendar(calendarId) {
  if (useMock()) return mock.getCalendar(calendarId);
  const data = await ghl(`/calendars/${encodeURIComponent(calendarId)}`, { version: VERSION_CALENDARIOS });
  return data.calendar ? { id: data.calendar.id, name: data.calendar.name } : null;
}

export async function updateAppointmentStatus(eventId, appointmentStatus) {
  if (useMock()) return mock.updateAppointmentStatus(eventId, appointmentStatus);
  await ghl(`/calendars/events/appointments/${encodeURIComponent(eventId)}`, { method: 'PUT', body: { appointmentStatus }, version: VERSION_CALENDARIOS });
}

export async function addContactNote(contactId, body) {
  if (useMock()) return mock.addContactNote(contactId, body);
  await ghl(`/contacts/${encodeURIComponent(contactId)}/notes`, { method: 'POST', body: { body } });
}

// ---------- Permisos del token (Equipo → Seguridad) ----------
// Prueba, solo leyendo, cada permiso que usa el dashboard. Los de escritura no se pueden comprobar
// sin cambiar nada, así que se indica cuál hace falta marcar en la integración privada de GHL.
export const PERMISOS_GHL = [
  { id: 'contacts', nombre: 'Contactos', scope: 'contacts.readonly / contacts.write', para: 'Leads, etiquetas de cada lead, registro en el directo' },
  { id: 'tags', nombre: 'Etiquetas', scope: 'locations/tags.readonly', para: 'Elegir etiquetas en la configuración' },
  { id: 'customValues', nombre: 'Custom Values', scope: 'locations/customValues.readonly / .write', para: 'Datos de AlquimIA mientras no haya base de datos D1' },
  { id: 'customFields', nombre: 'Campos personalizados', scope: 'locations/customFields.readonly', para: 'Elegir campos (fecha de registro, de compra…)' },
  { id: 'opportunities', nombre: 'Pipelines y oportunidades', scope: 'opportunities.readonly / opportunities.write', para: 'Llamadas: mover a la persona de etapa' },
  { id: 'calendars', nombre: 'Calendarios', scope: 'calendars.readonly', para: 'Llamadas de valoración' },
  { id: 'calendarEvents', nombre: 'Citas', scope: 'calendars/events.readonly / .write', para: 'Ver y marcar las citas de las llamadas' },
  { id: 'conversations', nombre: 'Conversaciones (emails)', scope: 'conversations.readonly / conversations/message.write', para: 'Emails del equipo: accesos, avisos de tareas, resumen diario' },
];

export async function comprobarPermisos() {
  const pruebas = useMock() ? {} : (() => {
    const { locationId } = creds();
    const ahora = Date.now();
    return {
      contacts: () => ghl('/contacts/', { query: { locationId, limit: 1 } }),
      tags: () => ghl(`/locations/${locationId}/tags`),
      customValues: () => ghl(`/locations/${locationId}/customValues`),
      customFields: () => ghl(`/locations/${locationId}/customFields`, { query: { model: 'contact' } }),
      opportunities: () => ghl('/opportunities/pipelines', { query: { locationId } }),
      calendars: () => ghl('/calendars/', { query: { locationId }, version: VERSION_CALENDARIOS }),
      calendarEvents: async () => {
        const cals = (await ghl('/calendars/', { query: { locationId }, version: VERSION_CALENDARIOS })).calendars || [];
        if (!cals.length) return 'sin calendarios para probar';
        return ghl('/calendars/events', { query: { locationId, calendarId: cals[0].id, startTime: String(ahora - 86_400_000), endTime: String(ahora) }, version: VERSION_CALENDARIOS });
      },
      conversations: () => ghl('/conversations/search', { query: { locationId, limit: 1 } }),
    };
  })();
  const out = [];
  for (const p of PERMISOS_GHL) {
    try {
      const r = pruebas[p.id] ? await pruebas[p.id]() : null;
      out.push({ ...p, ok: true, nota: typeof r === 'string' ? r : '' });
    } catch (e) {
      const sinPermiso = /GHL (401|403)/.test(String(e.message)) || /not authorized|scope/i.test(String(e.message));
      out.push({ ...p, ok: false, error: sinPermiso ? 'Sin permiso: márcalo en la integración privada de GHL' : String(e.publicMessage || e.message).slice(0, 160) });
    }
  }
  return out;
}

// ---------- Emails: campañas y workflows con sus estadísticas (aperturas y clics) ----------
// Necesitan los permisos emails/campaigns.readonly y emails/stats.readonly del token.
// Es una API reciente de GHL: según la cuenta responde con una versión u otra (o en otro servidor).
// Si GHL contesta «Cannot GET» (ruta desconocida), se prueban las alternativas y se recuerda la que funciona.
const EMAIL_INTENTOS = [
  { base: BASE, version: VERSION },
  { base: BASE, version: '2023-02-21' },
  { base: BASE, version: '2021-04-15' },
  { base: 'https://backend.leadconnectorhq.com', version: VERSION },
];
let emailIntento = 0;
const rutaDesconocida = (e) => e instanceof GhlError && /GHL 404/.test(e.message) && /Cannot (GET|POST)/i.test(e.message);
async function ghlEmails(path, opts = {}) {
  let ultimo;
  for (let k = 0; k < EMAIL_INTENTOS.length; k++) {
    const i = (emailIntento + k) % EMAIL_INTENTOS.length;
    try {
      const r = await ghl(path, { ...opts, ...EMAIL_INTENTOS[i] });
      emailIntento = i;
      return r;
    } catch (e) {
      if (!rutaDesconocida(e)) throw e;
      ultimo = e;
    }
  }
  throw Object.assign(ultimo, {
    status: 502,
    sinApiEmails: true,
    publicMessage: 'GHL no reconoce la API de estadísticas de email con este token (responde «ruta no encontrada» en todas sus versiones). Suele pasar cuando la integración privada se creó antes de que existieran estos permisos: en GHL → Ajustes → Integraciones privadas, crea una nueva integración con «View Email Campaigns» y «View Email Stats» (además de los permisos de siempre), y pon su token en Cloudflare (GHL_TOKEN).',
  });
}
export async function listEmailCampaigns({ search, offset = 0, limit = 20, status = 'sent' } = {}) {
  if (useMock()) return mock.listEmailCampaigns({ search, offset, limit, status });
  const { locationId } = creds();
  const data = await ghlEmails(`/emails/locations/${locationId}/campaigns/emails`, { query: { limit, offset, status, ...(search ? { search } : {}) } });
  return { campaigns: data.campaigns || [], total: data.total || 0 };
}
export async function getEmailCampaign(id) {
  if (useMock()) return mock.getEmailCampaign(id);
  const { locationId } = creds();
  return ghlEmails(`/emails/locations/${locationId}/campaigns/emails/${encodeURIComponent(id)}`);
}
export async function listWorkflowCampaigns({ search, offset = 0, limit = 20 } = {}) {
  if (useMock()) return mock.listWorkflowCampaigns({ search, offset, limit });
  const { locationId } = creds();
  const data = await ghlEmails(`/emails/locations/${locationId}/campaigns/workflows`, { query: { limit, offset, ...(search ? { search } : {}) } });
  return { campaigns: data.campaigns || [], total: data.total || 0 };
}
export async function getWorkflowCampaign(id) {
  if (useMock()) return mock.getWorkflowCampaign(id);
  const { locationId } = creds();
  return ghlEmails(`/emails/locations/${locationId}/campaigns/workflows/${encodeURIComponent(id)}`);
}
// source: 'email-campaigns' | 'workflow-campaigns'; sourceId: el sourceId de la campaña o del workflow;
// subSourceId: el paso (email) del workflow.
export async function getEmailStats(source, sourceId, subSourceId) {
  if (useMock()) return mock.getEmailStats(source, sourceId, subSourceId);
  const { locationId } = creds();
  const data = await ghlEmails(`/emails/locations/${locationId}/campaigns/stats/${source}/${encodeURIComponent(sourceId)}`, { query: subSourceId ? { subSourceId } : {} });
  return data.stats || {};
}

// ---------- Campañas de email (📬 Email diario): crear, cambiar el contenido y programar ----------
// API «Email Marketing V2» de GHL (/emails/public/v2/…, versión 2021-04-15). Hace falta el permiso «Email
// Campaigns: schedule» (emails/schedule.write) en la integración privada. Programar exige que la campaña esté en
// borrador; no hay forma de cancelarla ni pausarla por la API (solo borrarla).
const VERSION_CAMPANAS = '2021-04-15';
const campanas = (locationId) => `/emails/public/v2/locations/${locationId}/campaigns`;
export async function etiquetaId(nombre) {
  if (useMock()) return mock.etiquetaId(nombre);
  const { locationId } = creds();
  const data = await ghl(`/locations/${locationId}/tags`);
  const n = String(nombre || '').trim().toLowerCase();
  return (data.tags || []).find((t) => String(t.name || '').trim().toLowerCase() === n)?.id || '';
}
export async function crearCampanaEmail({ nombre, html, userId, timeZone = 'Europe/Madrid' }) {
  if (useMock()) return mock.crearCampanaEmail({ nombre, html });
  const { locationId } = creds();
  const r = await ghl(`${campanas(locationId)}/email-campaign`, { method: 'POST', version: VERSION_CAMPANAS, body: { name: nombre, editorType: 'html', editorContent: html, timeZone, userId } });
  return { id: String(r.id || ''), sourceId: String(r.sourceId || '') };
}
export async function actualizarCampanaEmail(id, { nombre, html, userId }) {
  if (useMock()) return mock.actualizarCampanaEmail(id, { nombre, html });
  const { locationId } = creds();
  const r = await ghl(`${campanas(locationId)}/${encodeURIComponent(id)}`, { method: 'PATCH', version: VERSION_CAMPANAS, body: { name: nombre, editorType: 'html', editorContent: html, userId } });
  return { id: String(r.id || id), sourceId: String(r.sourceId || '') };
}
// Usuarios admin de la subcuenta (para elegir quién programa las campañas). GET /users?locationId (versión
// 2021-07-28; GHL lo da por obsoleto pero es el que acepta un token de subcuenta sin companyId); si falla, /users/search
// con el companyId de la subcuenta. Permiso «View Users» (users.readonly). → [{ id, nombre, email, agencia }]
export async function adminsGhl() {
  if (useMock()) return mock.adminsGhl();
  const { locationId } = creds();
  let users;
  try {
    users = (await ghl('/users', { query: { locationId } })).users || [];
  } catch (e) {
    if (e.ghlStatus === 401 || e.ghlStatus === 403) throw Object.assign(e, { publicMessage: 'El token de GHL no puede leer los usuarios: en Integraciones privadas, marca «View Users» (users.readonly) y actualiza el token.' });
    const companyId = (await ghl(`/locations/${locationId}`)).location?.companyId;
    users = (await ghl('/users/search', { version: 'v3', query: { companyId, locationId, limit: 100 } })).users || [];
  }
  return users.filter((u) => !u.deleted && u.roles?.role === 'admin')
    .map((u) => ({ id: String(u.id), nombre: String(u.name || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email || u.id), email: String(u.email || ''), agencia: u.roles?.type === 'agency' }))
    .sort((a, b) => a.agencia - b.agencia || a.nombre.localeCompare(b.nombre, 'es'));
}

// Siempre en lotes (scheduleType «batch»): `tamano` contactos cada `cada` minutos desde sendAt («AAAA-MM-DD HH:MM AM»).
export async function programarCampanaEmail(id, { sendAt, tagId, subject, previewText, fromName, fromEmail, replyTo, userId, lotes, timeZone = 'Europe/Madrid' }) {
  const body = {
    scheduleType: 'batch', timeZone, userId,
    emailMeta: { subject, fromName, fromEmail, ...(replyTo ? { replyToAddress: replyTo } : {}), ...(previewText ? { previewText } : {}) },
    recipients: { type: 'tag', tagIds: [tagId], freezeList: true },
    scheduleConfig: { sendAt, batch: { batchSize: lotes.tamano, interval: lotes.cada, intervalUnit: 'minutes' }, tracking: { clickTracking: true } },
  };
  if (useMock()) return mock.programarCampanaEmail(id, body);
  const { locationId } = creds();
  const r = await ghl(`${campanas(locationId)}/${encodeURIComponent(id)}/schedule`, { method: 'POST', version: VERSION_CAMPANAS, body });
  return { campaignId: String(r.campaignId || id), sourceId: String(r.sourceId || '') };
}

// Emails de un contacto entre dos fechas (ISO): [{ asunto, fecha, workflow }]. Sirve para fechar una compra con el
// email que envía el workflow de compra (GHL no deja ver cuándo entró alguien en un workflow).
// Necesita el permiso «View Conversation Messages» (conversations/message.readonly) del token.
export async function emailsDeContacto(contactId, { desde, hasta } = {}) {
  if (useMock()) return mock.emailsDeContacto?.(contactId, { desde, hasta }) || [];
  const { locationId } = creds();
  const data = await ghl('/conversations/messages/export', { query: { locationId, contactId, channel: 'Email', startDate: desde, endDate: hasta, limit: 100 } });
  return (data.messages || []).map((m) => ({ asunto: m.subject || '', fecha: m.dateAdded || '', workflow: m.source === 'workflow', saliente: m.direction === 'outbound' }));
}
