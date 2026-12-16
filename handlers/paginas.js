// Visitas de las páginas de los embudos (Métricas → Visitas). Ver public/js/visitas.js y lib/visitas-paginas.js.
//   POST /api/paginas { op: 'vista', u, v, cid, s, m, f, r, d }  (pública: la manda tracker.js una vez al día por página y
//        navegador) → apunta la visita. u: dominio + ruta; v: id anónimo del navegador; cid: id de GHL si se sabe;
//        s / m: utm_source / utm_medium; f: llega de un anuncio (fbclid o ad_id); r: web de la que viene; d: m (móvil) | e.
//   POST /api/paginas { op: 'mapa', u, v, cid, d, h, p, t, k }  (pública, al salir de la página) → mapa de calor:
//        h: alto de la página (px); p: hasta dónde bajó (%); t: segundos a la vista de cada tramo del 5 % (20);
//        k: clics [[x en milésimas del ancho, y en px], …] (máx. 40).
//   GET  /api/paginas?desde=AAAA-MM-DD&hasta=AAAA-MM-DD&pasos=url|url,url,…  (equipo con «Métricas»)
//        → { paginas, serie, total, pasos, conMapa } (ver resumenVistas y paginasConMapa).
//   GET  /api/paginas?mapa=<url>&desde&hasta&disp=m|e → { visitas, total } (ver visitasMapa).
// No se guarda la IP ni nada que identifique a quien no es lead: un id al azar de su navegador.
import { dentroDelLimite } from '../lib/intentos.js';
import { requireSession } from '../lib/auth.js';
import { anotarVista, resumenVistas, anotarMapa, visitasMapa, paginasConMapa } from '../lib/visitas-paginas.js';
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
    if (b.op === 'mapa') return await mapa(request, b);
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

const entero = (v, min, max) => Math.min(Math.max(Math.round(Number(v) || 0), min), max);
async function mapa(request, b) {
  const url = normUrl(b.u);
  if (!url || !esId(b.v)) return json({ error: 'Datos no válidos' }, 400, CORS_HEADERS);
  if (!(await dentroDelLimite(request, 'mapa', 600))) return json({ ok: true }, 200, CORS_HEADERS);
  const alto = entero(b.h, 1, 60_000);
  const clics = (Array.isArray(b.k) ? b.k : []).slice(0, 40).filter((c) => Array.isArray(c) && c.length === 2).map(([x, y]) => [entero(x, 0, 1000), entero(y, 0, alto)]);
  const tiempo = Array.from({ length: 20 }, (_, i) => entero(Array.isArray(b.t) ? b.t[i] : 0, 0, 900));
  await anotarMapa({ url, visitante: b.v, disp: b.d === 'm' ? 'm' : 'e', contacto: esId(b.cid) ? b.cid : '', clics, prof: entero(b.p, 0, 100), tiempo, alto });
  return json({ ok: true }, 200, CORS_HEADERS);
}

export async function GET(request) {
  try {
    await requireSession(request, { permiso: 'metricas' });
    const q = new URL(request.url).searchParams;
    const desde = q.get('desde');
    const hasta = q.get('hasta');
    if (!esDia(desde) || !esDia(hasta) || desde > hasta) return json({ error: 'Periodo no válido' }, 400);
    if (q.has('mapa')) {
      const url = normUrl(q.get('mapa'));
      if (!url) return json({ error: 'Página no válida' }, 400);
      return json(await visitasMapa({ url, desde, hasta, disp: q.get('disp') === 'e' ? 'e' : 'm' }));
    }
    const pasos = String(q.get('pasos') || '').split(',').map((p) => [...new Set(p.split('|').map(normUrl).filter(Boolean))].slice(0, 4)).filter((p) => p.length).slice(0, 12);
    const [r, conMapa] = await Promise.all([resumenVistas({ desde, hasta, pasos }), paginasConMapa({ desde, hasta })]);
    return json({ ...r, conMapa });
  } catch (e) {
    return errorResponse(e);
  }
}
