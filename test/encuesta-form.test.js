// 📋 Encuesta propia de AlquimIA (Crear → Encuesta, lanzamientos): tipos de los campos de GHL, validación de las
// respuestas, tema con los colores de la marca y el recorrido completo (el equipo la diseña y la activa; la lead la
// rellena; las respuestas van a sus campos de GHL con la etiqueta de encuesta, sin tocar su nombre ni su móvil).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { tipoDeCampo, sanitizeForm, formPorDefecto, validarRespuestas, temaDe, contraste, resumenEnvios, codigoInsertar, enlaceDirecto } from '../public/js/encuesta-form.js';

const ENV = { GHL_MOCK: '1', ADMIN_PASSWORD: 'admin', SETTER_PASSWORD: 'setter', SESSION_SECRET: 'test-secret-test-secret' };
let route;
before(async () => {
  const { setEnv } = await import('../lib/env.js');
  const { crearD1Local } = await import('../lib/d1-local.js');
  ENV.DB = crearD1Local();
  setEnv(ENV);
  ({ route } = await import('../lib/router.js'));
});
async function call(path, { method = 'GET', body, cookie } = {}) {
  const res = await route(new Request(`http://localhost${path}`, {
    method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'text/plain' }, body: body ? JSON.stringify(body) : undefined,
  }), ENV);
  return { status: res.status, headers: res.headers, text: res.headers.get('content-type')?.includes('html') ? await res.text() : '', data: res.headers.get('content-type')?.includes('json') ? await res.json() : null };
}
const login = async (password) => {
  const res = await route(new Request('http://localhost/api/login', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ password }) }), ENV);
  return res.headers.get('set-cookie')?.split(';')[0];
};

const CAMPOS = [
  { id: 'edad', name: '¿Edad?', tipo: 'NUMERICAL' },
  { id: 'tiempo', name: '¿Cuánto tiempo?', tipo: 'SINGLE_OPTIONS', opciones: ['Poco', 'Mucho'] },
  { id: 'probado', name: '¿Qué has probado?', tipo: 'CHECKBOX', opciones: ['Tiras', 'Libros', 'Médico'] },
  { id: 'bloqueo', name: '¿Qué te bloquea?', tipo: 'LARGE_TEXT' },
  { id: 'fecha', name: 'Compra', tipo: 'FILE_UPLOAD' },
];

test('tipos: cada campo de GHL a su tipo de pregunta (los que no sirven, fuera)', () => {
  assert.equal(tipoDeCampo('SINGLE_OPTIONS'), 'una');
  assert.equal(tipoDeCampo('CHECKBOX'), 'varias');
  assert.equal(tipoDeCampo('NUMERICAL'), 'numero');
  assert.equal(tipoDeCampo('LARGE_TEXT'), 'largo');
  assert.equal(tipoDeCampo('TEXT'), 'corto');
  assert.equal(tipoDeCampo('FILE_UPLOAD'), null);
  const f = formPorDefecto([{ id: 'edad', name: '¿Edad?' }, { id: 'fecha', name: 'x' }, { id: 'probado', name: '¿Probado?' }], CAMPOS);
  assert.deepEqual(f.preguntas.map((p) => [p.id, p.tipo]), [['edad', 'numero'], ['probado', 'varias']]);
  assert.deepEqual(f.preguntas[1].opciones, ['Tiras', 'Libros', 'Médico']);
  assert.equal(f.activo, false);
  // Repetidas y de más, fuera; textos por defecto.
  const g = sanitizeForm({ preguntas: [{ id: 'edad' }, { id: 'edad' }, { id: 'bloqueo', obligatoria: false }], redirigir: 'http://inseguro', color1: 'rojo' }, CAMPOS);
  assert.equal(g.preguntas.length, 2);
  assert.equal(g.preguntas[1].obligatoria, false);
  assert.equal(g.redirigir, '');
  assert.equal(g.color1, '');
  assert.ok(g.titulo && g.graciasTitulo);
});

test('validación: obligatorias, opciones válidas, números en su rango', () => {
  const f = sanitizeForm({ preguntas: [{ id: 'edad', min: 18, max: 60 }, { id: 'tiempo' }, { id: 'probado' }, { id: 'bloqueo', obligatoria: false }] }, CAMPOS);
  assert.equal(validarRespuestas(f, { tiempo: 'Poco', probado: ['Tiras'] }).id, 'edad');
  assert.match(validarRespuestas(f, { edad: '70', tiempo: 'Poco', probado: ['Tiras'] }).error, /Entre 18 y 60/);
  assert.equal(validarRespuestas(f, { edad: '30', tiempo: 'Inventada', probado: ['Tiras'] }).id, 'tiempo');
  assert.equal(validarRespuestas(f, { edad: '30', tiempo: 'Poco', probado: ['Tiras', 'Hackeo'] }).id, 'probado');
  const ok = validarRespuestas(f, { edad: '30,5', tiempo: 'Poco', probado: ['Tiras', 'Libros', 'Tiras'] });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.valores, [{ id: 'edad', value: 30.5 }, { id: 'tiempo', value: 'Poco' }, { id: 'probado', value: ['Tiras', 'Libros'] }]);
});

test('tema: los colores de la marca, siempre legibles; los del formulario mandan', () => {
  const t = temaDe({}, { color1: '#0e7c66', color2: '#f2c14e', logo: 'https://x.test/logo.png', fuenteTitulos: 'Playfair Display' });
  assert.equal(t.c1, '#0e7c66');
  assert.equal(t.c2, '#f2c14e');
  assert.equal(t.logo, 'https://x.test/logo.png');
  assert.equal(t.fuenteTitulos, 'Playfair Display');
  assert.ok(contraste(t.tinta, t.acento) >= 3);
  assert.ok(contraste(t.texto, t.fondo) >= 4.5);
  assert.equal(temaDe({ color1: '#222222' }, { color1: '#0e7c66' }).c1, '#222222');
  assert.equal(temaDe({}, {}).c1, '#f05200'); // sin marca: los de AlquimIA
  const o = temaDe({ oscuro: true }, { color1: '#ffee00' });
  assert.equal(o.texto, '#ffffff');
  assert.equal(o.tinta, '#1c1917'); // amarillo claro: texto oscuro encima
});

test('resumen y código para GHL', () => {
  const f = sanitizeForm({ preguntas: [{ id: 'tiempo' }, { id: 'edad' }, { id: 'bloqueo' }] }, CAMPOS);
  const hoy = '2026-11-29';
  const at = Date.parse(`${hoy}T10:00:00Z`);
  const r = resumenEnvios(f, [{ at, r: { tiempo: 'Mucho', edad: 30, bloqueo: 'El estrés' } }, { at, r: { tiempo: 'Mucho', edad: 40 } }, { at: at - 86_400_000, r: { tiempo: 'Poco' } }], { hoy });
  assert.equal(r.total, 3);
  assert.equal(r.hoyN, 2);
  assert.equal(r.dias.length, 14);
  assert.deepEqual(r.preguntas[0].opciones[0], { o: 'Mucho', n: 2, pct: 67 });
  assert.equal(r.preguntas[1].media, 35);
  assert.deepEqual(r.preguntas[2].ultimas, ['El estrés']);
  assert.equal(codigoInsertar('https://a.test', 'nov', 'mldlm'), '<div data-lsd-encuesta></div>\n<script src="https://a.test/encuesta.js?l=nov&c=mldlm" defer></script>');
  assert.equal(enlaceDirecto('https://a.test', 'nov'), 'https://a.test/encuesta?l=nov&cid={{contact.id}}');
});

test('recorrido: el equipo la diseña y la activa; la lead la rellena y va a sus campos de GHL con la etiqueta', async () => {
  const { getConfig, saveConfig } = await import('../lib/config-store.js');
  const actual = await getConfig({ fresh: true });
  await saveConfig({ ...actual, launches: { ...actual.launches, enc: { name: 'Nov', registroTag: 'registro-webinar-demo', encuestaTag: 'demo-encuesta', encuesta: [{ id: 'jgsgct0q45CnzoAL0QG0', name: '¿Cuánto tiempo?' }, { id: '0lVfpThUn3rOkt5nalEp', name: '¿Edad?' }] } } });
  const admin = await login('admin');
  const setter = await login('setter');

  // Sin activar: la lead no la ve.
  assert.equal((await call('/api/encuesta?l=enc')).data.activo, false);
  assert.equal((await call('/api/encuesta-form?l=enc', { cookie: setter })).status, 403);
  const g = await call('/api/encuesta-form?l=enc', { cookie: admin });
  assert.equal(g.status, 200, JSON.stringify(g.data));
  assert.equal(g.data.nuevo, true);
  assert.deepEqual(g.data.form.preguntas.map((p) => p.tipo), ['una', 'numero']);
  assert.ok(g.data.campos.some((c) => c.id === 'v4zDuixEurBx4MY7JofI'));

  // El equipo añade una pregunta de varias opciones, cambia el título y la activa.
  const form = { ...g.data.form, activo: true, titulo: 'Tu camino', preguntas: [...g.data.form.preguntas, { id: 'v4zDuixEurBx4MY7JofI', texto: '¿Qué has probado?', obligatoria: false }], etiquetaExtra: 'encuesta-alquimia' };
  assert.equal((await call('/api/encuesta-form', { method: 'POST', cookie: setter, body: { op: 'guardar', l: 'enc', form } })).status, 403);
  const s = await call('/api/encuesta-form', { method: 'POST', cookie: admin, body: { op: 'guardar', l: 'enc', form } });
  assert.equal(s.status, 200);
  assert.equal(s.data.form.preguntas.length, 3);

  // Lo que ve la lead: sin nombres de campos de GHL.
  const pub = await call('/api/encuesta?l=enc');
  assert.equal(pub.data.activo, true);
  assert.equal(pub.data.form.titulo, 'Tu camino');
  assert.equal(pub.data.form.preguntas[0].campo, undefined);
  assert.ok(pub.data.tema.c1);
  assert.equal(pub.headers.get('access-control-allow-origin'), '*');

  // Con su id de GHL: a sus campos, con las etiquetas; su nombre y su móvil no cambian.
  const ghl = await import('../lib/ghl.js');
  const antes = await ghl.getContact('mock00001');
  const bien = { 'jgsgct0q45CnzoAL0QG0': 'Más de 1 año', '0lVfpThUn3rOkt5nalEp': '34', 'v4zDuixEurBx4MY7JofI': ['Leer libros'] };
  assert.equal((await call('/api/encuesta', { method: 'POST', body: { l: 'enc', cid: 'mock00001', respuestas: { ...bien, 'jgsgct0q45CnzoAL0QG0': 'Inventada' } } })).data.error, 'respuesta');
  const r = await call('/api/encuesta', { method: 'POST', body: { l: 'enc', cid: 'mock00001', nombre: 'Otra', respuestas: bien } });
  assert.equal(r.data.ok, true);
  const despues = await ghl.getContact('mock00001');
  assert.equal(despues.cf.jgsgct0q45CnzoAL0QG0, 'Más de 1 año');
  assert.equal(despues.cf['0lVfpThUn3rOkt5nalEp'], 34);
  assert.deepEqual(despues.cf.v4zDuixEurBx4MY7JofI, ['Leer libros']);
  assert.ok(despues.tags.includes('demo-encuesta') && despues.tags.includes('encuesta-alquimia'));
  assert.equal(despues.name, antes.name);
  assert.equal(despues.phone, antes.phone);

  // Sin id ni email: se le pide el email. Con un email nuevo, se crea con su nombre.
  assert.equal((await call('/api/encuesta', { method: 'POST', body: { l: 'enc', respuestas: bien } })).data.error, 'email');
  const n = await call('/api/encuesta', { method: 'POST', body: { l: 'enc', email: 'Nueva.Lead@Example.com', nombre: 'Nueva', respuestas: bien } });
  assert.equal(n.data.ok, true);
  const nueva = await ghl.getContact(n.data.cid);
  assert.equal(nueva.email, 'nueva.lead@example.com');
  assert.ok(nueva.tags.includes('demo-encuesta'));
  // Campo trampa para bots.
  assert.equal((await call('/api/encuesta', { method: 'POST', body: { l: 'enc', cid: 'mock00002', hp: 'x', respuestas: bien } })).data.error, 'bot');

  // El panel ve las respuestas.
  const res = (await call('/api/encuesta-form?l=enc', { cookie: admin })).data;
  assert.equal(res.resumen.total, 2);
  assert.equal(res.resumen.preguntas[0].opciones.find((o) => o.o === 'Más de 1 año').n, 2);
  assert.equal(res.recientes.length, 2);

  // La página propia.
  const pag = await call('/encuesta?l=enc"><script>');
  assert.equal(pag.status, 200);
  assert.match(pag.text, /data-lsd-encuesta/);
  assert.match(pag.text, /src="\/encuesta\.js\?l=encscript"/);
  assert.equal((await call('/encuesta?l=enc&c=no-existe')).status, 404);
});
