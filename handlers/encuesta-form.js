// Formulario de encuesta de AlquimIA, la parte del EQUIPO (Crear → Encuesta, solo lanzamientos). Ver public/js/encuesta-form.js.
//   GET  /api/encuesta-form?l=<código>  → { form, nuevo, campos (de GHL), marca, resumen, recientes, registrados, encuestados }
//   POST /api/encuesta-form { op: 'guardar', l, form } → («config») { form }
import { requireSession } from '../lib/auth.js';
import { countByTag } from '../lib/ghl.js';
import { leerForm, guardarForm, leerEnvios, marcaParaForm, codigoValido } from '../lib/encuesta-form.js';
import { resumenEnvios, temaDe } from '../public/js/encuesta-form.js';
import { json, readBody, errorResponse } from '../lib/http.js';

export async function GET(request) {
  try {
    await requireSession(request, { permiso: 'config' });
    const code = new URL(request.url).searchParams.get('l') || '';
    const d = await leerForm(code);
    if (!d) return json({ error: 'Lanzamiento no encontrado' }, 404);
    const [marca, envios, registrados, encuestados] = await Promise.all([
      marcaParaForm(), leerEnvios(code),
      d.launch.registroTag ? countByTag(d.launch.registroTag).catch(() => null) : null,
      d.launch.encuestaTag ? countByTag(d.launch.encuestaTag).catch(() => null) : null,
    ]);
    return json({
      form: d.form, nuevo: d.nuevo, campos: d.campos, marca, tema: temaDe(d.form, marca),
      encuestaTag: d.launch.encuestaTag || '', registroTag: d.launch.registroTag || '',
      resumen: resumenEnvios(d.form, envios), recientes: envios.slice(-8).reverse().map((e) => ({ at: e.at, nombre: e.nombre || '' })),
      registrados, encuestados,
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request) {
  try {
    const s = await requireSession(request, { permiso: 'config' });
    const body = await readBody(request);
    if (body.op !== 'guardar') return json({ error: 'Operación desconocida' }, 400);
    if (!codigoValido(body.l) || !(await leerForm(body.l))) return json({ error: 'Lanzamiento no encontrado' }, 404);
    const form = await guardarForm(body.l, body.form || {}, s.user?.nombre || s.user?.email || s.role);
    return json({ form });
  } catch (e) {
    return errorResponse(e);
  }
}
