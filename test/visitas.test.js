// 🌐 Visitas de las páginas de los embudos: direcciones normalizadas, origen de cada visita, pasos del embudo, periodos
// y el recorrido completo (tracker.js manda la visita; el panel ve únicos, leads, móvil, origen y cuántos pasan).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { normUrl, origenDe, pasosDeEmbudo, rangoDe, agregarMapa } from '../public/js/visitas.js';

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
  return { status: res.status, headers: res.headers, data: await res.json().catch(() => null) };
}
const login = async (password) => {
  const res = await route(new Request('http://localhost/api/login', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ password }) }), ENV);
  return res.headers.get('set-cookie')?.split(';')[0];
};

test('direcciones: sin protocolo, www, parámetros ni barra final', () => {
  assert.equal(normUrl('https://www.MiDominio.com/Registro/?utm_source=x#a'), 'midominio.com/registro');
  assert.equal(normUrl('midominio.com'), 'midominio.com');
  assert.equal(normUrl('javascript:alert(1)'), '');
  assert.equal(normUrl(''), '');
});

test('origen: anuncios, email, redes, buscadores, otras webs y directo', () => {
  assert.equal(origenDe({ f: 1 }), 'ads');
  assert.equal(origenDe({ s: 'fb', m: 'paid' }), 'ads');
  assert.equal(origenDe({ s: 'ghl', m: 'email' }), 'email');
  assert.equal(origenDe({ s: 'instagram', m: 'bio' }), 'redes');
  assert.equal(origenDe({ r: 'l.instagram.com' }), 'redes');
  assert.equal(origenDe({ r: 'www.google.es' }), 'buscador');
  assert.equal(origenDe({ r: 'otroblog.com' }), 'web');
  assert.equal(origenDe({ r: 'midominio.com', host: 'midominio.com' }), 'directo'); // de una página suya a otra
  assert.equal(origenDe({}), 'directo');
});

test('pasos: las dos de registro juntas; fuera WhatsApp y Zoom; periodos', () => {
  const p = pasosDeEmbudo({ 'Página de registro': 'https://a.com/registro', 'Página de registro (publicidad)': 'https://a.com/registro-ads', 'Página de gracias': 'https://a.com/gracias', 'Grupo de WhatsApp': 'https://chat.whatsapp.com/xyz', 'Directo': 'https://zoom.us/j/1', 'Página de venta': 'https://a.com/venta', 'Vacía': '' });
  assert.deepEqual(p.map((x) => [x.nombre, x.urls]), [['Página de registro', ['a.com/registro', 'a.com/registro-ads']], ['Página de gracias', ['a.com/gracias']], ['Página de venta', ['a.com/venta']]]);
  assert.deepEqual(rangoDe('7d', { hoy: '2026-12-16' }), { desde: '2026-12-10', hasta: '2026-12-16' });
  assert.deepEqual(rangoDe('lanzamiento', { hoy: '2026-12-16', lanzamiento: { desde: '2026-12-01', hasta: '2026-12-31' } }), { desde: '2026-12-01', hasta: '2026-12-16' });
  assert.deepEqual(rangoDe('lanzamiento', { hoy: '2026-12-16' }), { desde: '2026-11-17', hasta: '2026-12-16' }); // sin lanzamiento: 30 días
});

test('recorrido: las visitas llegan de tracker.js y el panel ve únicos, leads, móvil, origen y cuántos pasan', async () => {
  const vista = (u, v, extra = {}) => call('/api/paginas', { method: 'POST', body: { op: 'vista', u, v, ...extra } });
  // 4 personas en el registro (una repite: cuenta una vez), 2 pasan a gracias, 1 a venta.
  const r = await vista('www.a.com/registro/', 'vAAAAAA1', { f: 1, d: 'm' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  await vista('a.com/registro', 'vAAAAAA1', { f: 1, d: 'm' });
  await vista('a.com/registro', 'vAAAAAA2', { s: 'ghl', m: 'email' });
  await vista('a.com/registro-ads', 'vAAAAAA3', { f: 1, d: 'm' });
  await vista('a.com/registro', 'vAAAAAA4', { r: 'www.google.com' });
  await vista('a.com/gracias', 'vAAAAAA1', { cid: 'mock00001', r: 'a.com', d: 'm' });
  await vista('a.com/gracias', 'vAAAAAA3', { cid: 'mock00003', r: 'a.com' });
  await vista('a.com/venta', 'vAAAAAA1', { cid: 'mock00001', r: 'a.com', d: 'm' });
  await vista('otra.com/blog', 'vAAAAAA9');
  // Basura: no se guarda.
  assert.equal((await vista('nada', 'vAAAAAA1')).status, 400);
  assert.equal((await vista('a.com/x', 'id raro!')).status, 400);

  const admin = await login('admin');
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const qs = new URLSearchParams({ desde: hoy, hasta: hoy, pasos: 'a.com/registro|a.com/registro-ads,a.com/gracias,a.com/venta' });
  // Sin sesión, no.
  assert.equal((await call(`/api/paginas?${qs}`)).status, 401);
  const g = await call(`/api/paginas?${qs}`, { cookie: admin });
  assert.equal(g.status, 200);
  assert.deepEqual(g.data.pasos, [{ unicos: 4, siguen: 2 }, { unicos: 2, siguen: 1 }, { unicos: 1, siguen: 0 }]);
  assert.deepEqual(g.data.total, { unicos: 4, identificados: 2, movil: 2 });
  const reg = g.data.paginas.find((p) => p.url === 'a.com/registro');
  assert.equal(reg.unicos, 3);
  assert.equal(reg.visitas, 3);
  assert.deepEqual(reg.origenes, { ads: 1, email: 1, redes: 0, buscador: 1, web: 0, directo: 0 });
  assert.equal(g.data.paginas.find((p) => p.url === 'a.com/gracias').origenes.directo, 2); // de otra página suya
  assert.ok(g.data.paginas.some((p) => p.url === 'otra.com/blog'));
  assert.deepEqual(g.data.serie, [{ dia: hoy, n: 4 }]);
  assert.equal((await call('/api/paginas?desde=2026-12-10&hasta=2026-12-01', { cookie: admin })).status, 400);
});

test('mapa de calor: clics, hasta dónde bajan, atención y compradores frente a no compradores', async () => {
  const t = (zona) => Array.from({ length: 20 }, (_, i) => (i === zona ? 10 : 0));
  const visitas = [
    { c: 'comp1', k: [[500, 1000]], p: 100, t: t(0), h: 2000 },
    { c: '', k: [[250, 500], [750, 1500]], p: 40, t: t(2), h: 2000 },
    { c: 'otro', k: [], p: 20, t: t(2), h: 4000 },
  ];
  const a = agregarMapa(visitas);
  assert.equal(a.n, 3);
  assert.equal(a.alto, 2000);
  assert.deepEqual(a.clics, [[0.5, 0.5], [0.25, 0.25], [0.75, 0.75]]);
  assert.equal(a.llegan[0], 100); // todos ven el principio
  assert.equal(a.llegan[19], 33); // solo uno llega al final
  assert.equal(a.final, 33);
  assert.equal(a.medio, 53);
  assert.equal(a.atencion[2], 6.7);
  const comp = agregarMapa(visitas, { compradores: new Set(['comp1']), quien: 'compran' });
  assert.equal(comp.n, 1);
  assert.equal(agregarMapa(visitas, { compradores: new Set(['comp1']), quien: 'no' }).n, 2);

  // Por la API: tracker.js lo manda al salir; se limpia lo raro; el panel lo lee por página y dispositivo.
  const mapa = (v, extra) => call('/api/paginas', { method: 'POST', body: { op: 'mapa', u: 'https://b.com/venta', v, d: 'm', h: 3000, ...extra } });
  assert.equal((await mapa('vMAPA001', { p: 80, t: t(3), k: [[100, 200], [2000, -5], 'x', [500]], cid: 'mock00007' })).status, 200);
  await mapa('vMAPA001', { p: 50, t: t(4), k: [] }); // el mismo día otra vez: se queda lo más completo
  await mapa('vMAPA002', { p: 30, t: t(1), k: [[900, 2900]], d: 'e' });
  const admin = await login('admin');
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const m = await call(`/api/paginas?mapa=b.com/venta&desde=${hoy}&hasta=${hoy}&disp=m`, { cookie: admin });
  assert.equal(m.status, 200);
  assert.equal(m.data.total, 1);
  assert.deepEqual(m.data.visitas[0], { c: 'mock00007', k: [[100, 200], [1000, 0]], p: 80, t: t(4), h: 3000 });
  const g = await call(`/api/paginas?desde=${hoy}&hasta=${hoy}`, { cookie: admin });
  assert.deepEqual(g.data.conMapa.find((x) => x.url === 'b.com/venta'), { url: 'b.com/venta', m: 1, e: 1 });
  assert.equal((await call(`/api/paginas?mapa=b.com/venta&desde=${hoy}&hasta=${hoy}`)).status, 401);
});
