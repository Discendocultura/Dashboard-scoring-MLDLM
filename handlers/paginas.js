// Visitas de las páginas de los embudos (Métricas → Visitas). Ver public/js/visitas.js y lib/visitas-paginas.js.
//   POST /api/paginas { op: 'vista', u, v, cid, s, m, f, r, d }  (pública: la manda tracker.js una vez al día por página y
//        navegador) → apunta la visita. u: dominio + ruta; v: id anónimo del navegador; cid: id de GHL si se sabe;
//        s / m: utm_source / utm_medium; f: llega de un anuncio (fbclid o ad_id); r: web de la que viene; d: m (móvil) | e.
//   GET  /api/paginas?desde=AAAA-MM-DD&hasta=AAAA-MM-DD&pasos=url|url,url,…  (equipo con «Métricas»)
//        → { paginas, serie, pasos } (ver resumenVistas).
// No se guarda la IP ni nada que identifique a quien no es lead: un id al azar de su navegador.
import { dentroDelLimite } from '../lib/intentos.js';
import { requireSession } from '../lib/auth.js';
import { anotarVista, resumenVistas } from '../lib/visitas-paginas.js';
import { normUrl, origenDe } from '../public/js/visitas.js';
import { json, readBody, errorResponse, CORS_HEADERS } from '../lib/http.js';

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

const esId = (v) => /^[A-Za-z0-9]{6,40}$/.test(String(v || ''));
const esDia = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

export async function POST(request) {
  try {
    const b = await readBody(request);
    if (b.op !== 'vista') return json({ error: 'Operación desconocida' }, 400, CORS_HEADERS);
    const url = normUrl(b.u);
    if (!url || !esId(b.v)) return json({ error: 'Datos no válidos' }, 400, CORS_HEADERS);
    // Muchas a la vez desde una misma conexión: se ignoran sin error (no es para tanto perder alguna).
    if (!(await dentroDelLimite(request, 'pagina', 600))) return json({ ok: true }, 200, CORS_HEADERS);
    const host = url.split('/')[0];
    const origen = origenDe({ s: String(b.s || '').slice(0, 100), m: String(b.m || '').slice(0, 100), f: b.f ? 1 : 0, r: String(b.r || '').slice(0, 120), host });
    await anotarVista({ url, visitante: b.v, origen, disp: b.d === 'm' ? 'm' : 'e', contacto: esId(b.cid) ? b.cid : '' });
    return json({ ok: true }, 200, CORS_HEADERS);
  } catch (e) {
    return errorResponse(e, CORS_HEADERS);
  }
}

export async function GET(request) {
  try {
    await requireSession(request, { permiso: 'metricas' });
    const q = new URL(request.url).searchParams;
    const desde = q.get('desde');
    const hasta = q.get('hasta');
    if (!esDia(desde) || !esDia(hasta) || desde > hasta) return json({ error: 'Periodo no válido' }, 400);
    const pasos = String(q.get('pasos') || '').split(',').map((p) => [...new Set(p.split('|').map(normUrl).filter(Boolean))].slice(0, 4)).filter((p) => p.length).slice(0, 12);
    return json(await resumenVistas({ desde, hasta, pasos }));
  } catch (e) {
    return errorResponse(e);
  }
}
