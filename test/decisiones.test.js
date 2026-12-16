// ⚖️ Decisiones: se anotan (a mano o por Claude), se miden solas (antes frente a después) y se ven en su línea de tiempo.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeDecision, periodos, valorMetrica, veredicto, resumen, formatoValor, impactoManual } from '../public/js/decisiones.js';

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
  const res = await route(new Request(`http://localhost${path}`, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'text/plain' }, body: body ? JSON.stringify(body) : undefined }), ENV);
  return { status: res.status, data: await res.json().catch(() => null) };
}
const login = async (password) => (await route(new Request('http://localhost/api/login', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ password }) }), ENV)).headers.get('set-cookie')?.split(';')[0];

test('periodos: los días de antes y los de después (hasta hoy), y si aún se está midiendo', () => {
  assert.deepEqual(periodos('2026-12-10', 7, '2026-12-30'), { antes: { desde: '2026-12-03', hasta: '2026-12-09', dias: 7 }, despues: { desde: '2026-12-10', hasta: '2026-12-16', dias: 7 }, estado: 'lista' });
  const m = periodos('2026-12-10', 7, '2026-12-12');
  assert.equal(m.estado, 'midiendo');
  assert.equal(m.despues.dias, 3);
  assert.equal(periodos('2026-12-20', 7, '2026-12-12').estado, 'futura');
});

test('métricas y veredicto: por día o tasa, para bien o para mal, con poca muestra se avisa', () => {
  assert.deepEqual(valorMetrica('cpl', { gasto: 300, registrosMeta: 100 }, 7), { valor: 3, muestra: 100 });
  assert.equal(valorMetrica('ctr', { impresiones: 10000, clics: 150 }, 7).valor, 1.5);
  assert.equal(valorMetrica('ventas', { ventas: 14 }, 7).valor, 2);
  assert.equal(veredicto({ antes: 4, despues: 3, mejor: 'baja' }).id, 'mejor');
  assert.equal(veredicto({ antes: 4, despues: 5, mejor: 'baja' }).id, 'peor');
  assert.equal(veredicto({ antes: 100, despues: 102, mejor: 'sube' }).id, 'igual');
  assert.equal(veredicto({ antes: 1, despues: 3, mejor: 'sube', poca: true }).id, 'poca');
  assert.equal(veredicto({ antes: 4, despues: 3, mejor: 'baja' }).pctTxt, '-25 %');
  assert.equal(formatoValor('cpl', 3.456), '3,46 €');
  assert.equal(impactoManual({ manual: { antes: 20, despues: 30, mejor: 'sube' } }).veredicto.id, 'mejor');
});

test('limpieza y resumen', () => {
  const d = sanitizeDecision({ titulo: '  Subir el VIP  ', metrica: 'inventada', ventana: 999, estado: 'raro', fecha: 'ayer' }, { hoy: '2026-12-16' });
  assert.equal(d.titulo, 'Subir el VIP');
  assert.equal(d.metrica, 'manual');
  assert.equal(d.ventana, 60);
  assert.equal(d.estado, 'probando');
  assert.equal(d.fecha, '2026-12-16');
  assert.match(d.id, /^d[a-z0-9]+$/);
  assert.deepEqual(resumen([{ estado: 'funciona' }, { estado: 'funciona' }, { estado: 'no-funciona' }, { estado: 'probando' }]), { total: 4, probando: 1, funciona: 2, noFunciona: 1, descartadas: 0, acierto: 67 });
});

test('recorrido: el equipo anota, AlquimIA mide los visitantes antes y después, Claude las lee y anota', async () => {
  const admin = await login('admin');
  const { getConfig, saveConfig } = await import('../lib/config-store.js');
  const actual = await getConfig({ fresh: true });
  await saveConfig({ ...actual, embudos: [...(actual.embudos || []).filter((e) => e.id !== 'dlz'), { id: 'dlz', tipo: 'lanzamientos', nombre: 'Lanz' }], launches: { ...actual.launches, dec: { name: 'Dec', embudo: 'dlz', registroTag: 'registro-webinar-demo', registroUrl: 'https://d.com/registro' } } });
  // Visitas: 10 al día antes de la decisión y 20 al día después.
  const { runCliente } = await import('../lib/cliente.js');
  const { anotarVista } = await import('../lib/visitas-paginas.js');
  const dia = (s) => Date.parse(`${s}T12:00:00Z`);
  await runCliente({ id: 'mldlm', nombre: 'MLDLM', principal: true }, async () => {
    for (let d = 1; d <= 6; d++) {
      for (let i = 0; i < 10; i++) await anotarVista({ url: 'd.com/registro', visitante: `vA${d}x${i}xx`, origen: 'ads', disp: 'm' }, dia(`2026-11-0${d}`));
      for (let i = 0; i < 20; i++) await anotarVista({ url: 'd.com/registro', visitante: `vB${d}x${i}xx`, origen: 'ads', disp: 'm' }, dia(`2026-11-${String(6 + d).padStart(2, '0')}`));
    }
  });
  // Sin sesión, no.
  assert.equal((await call('/api/decisiones')).status, 401);
  const g = await call('/api/decisiones', { method: 'POST', cookie: admin, body: { op: 'guardar', decision: { titulo: 'Nuevo titular en el registro', porque: 'el 70 % no baja del primer pantallazo', tipo: 'pagina', embudo: 'dlz', code: 'dec', metrica: 'visitantes', esperado: '+50 %', fecha: '2026-11-07', ventana: 6 } } });
  assert.equal(g.status, 200);
  const id = g.data.decision.id;
  assert.equal((await call('/api/decisiones', { method: 'POST', cookie: admin, body: { op: 'guardar', decision: { titulo: 'x', embudo: 'no-existe' } } })).status, 400);
  const imp = (await call(`/api/decisiones?impacto=${id}`, { cookie: admin })).data.impacto;
  assert.equal(imp.antes, 10);
  assert.equal(imp.despues, 20);
  assert.equal(imp.veredicto.id, 'mejor');
  assert.equal(imp.veredicto.pctTxt, '+100 %');
  assert.equal(imp.periodos.estado, 'lista');
  // Cambiar el estado y lo aprendido.
  const e = await call('/api/decisiones', { method: 'POST', cookie: admin, body: { op: 'guardar', decision: { ...g.data.decision, estado: 'funciona', aprendizaje: 'El titular con la cifra engancha más' } } });
  assert.equal(e.data.decision.estado, 'funciona');
  assert.equal(e.data.decision.creado, g.data.decision.creado);

  // Claude: las lee (con su impacto) y anota una aprobada.
  const { TOOLS } = await import('../lib/mcp-tools.js');
  const tool = (n) => TOOLS.find((t) => t.name === n);
  const enCli = (fn) => runCliente({ id: 'mldlm', nombre: 'MLDLM', principal: true }, fn);
  const r = await enCli(() => tool('decisiones').run({}, { s: { role: 'admin' } }));
  assert.equal(r.total, 1);
  assert.equal(r.decisiones[0].impacto.veredicto, 'Ha mejorado');
  assert.ok(tool('anotar_decision').escribe);
  const a = await enCli(() => tool('anotar_decision').run({ titulo: 'Subir +25 % el conjunto Testimonios', porque: 'ROAS real 3,2x', metrica: 'cpl', embudo: 'dlz' }, { s: { role: 'admin' } }));
  assert.equal(a.ok, true);
  const lista = (await call('/api/decisiones', { cookie: admin })).data.decisiones;
  assert.equal(lista.length, 2);
  assert.equal(lista.find((x) => x.origen === 'claude').por, 'Claude');
  // Borrar.
  await call('/api/decisiones', { method: 'POST', cookie: admin, body: { op: 'borrar', id } });
  assert.equal((await call('/api/decisiones', { cookie: admin })).data.decisiones.length, 1);
});
