// ⚖️ Decisiones (menú de la izquierda, debajo de Operativa). Ver public/js/decisiones.js y lib/decisiones.js.
//   GET  /api/decisiones                  → { decisiones } (las del cliente, de la más reciente a la más antigua)
//   GET  /api/decisiones?impacto=<id>     → el impacto medido de esa decisión (antes frente a después)
//   POST /api/decisiones { op: 'guardar', decision } → { decision } · { op: 'borrar', id }
// El equipo con Métricas o Configuración; el rol Cliente, no.
import { requireSession } from '../lib/auth.js';
import { leerDecisiones, guardarDecision, borrarDecision, impactoDecision } from '../lib/decisiones.js';
import { json, readBody, errorResponse } from '../lib/http.js';

const PERMISO = ['metricas', 'config'];

export async function GET(request) {
  try {
    await requireSession(request, { permiso: PERMISO });
    const id = new URL(request.url).searchParams.get('impacto');
    const lista = await leerDecisiones();
    if (id) {
      const d = lista.find((x) => x.id === id);
      if (!d) return json({ error: 'Esa decisión no existe' }, 404);
      return json({ impacto: await impactoDecision(d) });
    }
    return json({ decisiones: lista });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request) {
  try {
    const s = await requireSession(request, { permiso: PERMISO });
    const body = await readBody(request);
    if (body.op === 'guardar') return json({ decision: await guardarDecision(body.decision || {}, s.user?.nombre || s.user?.email || s.role) });
    if (body.op === 'borrar') { await borrarDecision(String(body.id || '')); return json({ ok: true }); }
    return json({ error: 'Operación desconocida' }, 400);
  } catch (e) {
    return errorResponse(e);
  }
}
