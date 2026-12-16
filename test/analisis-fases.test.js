// Herramienta «analisis_por_fases» del conector: todo lo que AlquimIA sabe de un embudo, fase a fase, con tasas de
// paso, lift, visitas de cada página, recorrido y mapa de calor (compradores frente a no compradores).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { bloquePaginas, resumenMapa, textoEmbudo, urlsDeEmbudo } from '../lib/analisis-fases.js';

const ENV = { GHL_MOCK: '1', ADMIN_PASSWORD: 'admin', SETTER_PASSWORD: 'setter', SESSION_SECRET: 'test-secret-test-secret' };
let route;
before(async () => {
  const { setEnv } = await import('../lib/env.js');
  const { crearD1Local } = await import('../lib/d1-local.js');
  ENV.DB = crearD1Local();
  setEnv(ENV);
  ({ route } = await import('../lib/router.js'));
});
const post = (body) => route(new Request('http://localhost/api/paginas', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body) }), ENV);

test('piezas: páginas de cada tipo, recorrido, mapa y embudo de VSL', () => {
  assert.deepEqual(Object.keys(urlsDeEmbudo('vsl', { vslUrl: 'a', ventaUrl: 'b' })).slice(0, 2), ['Página del vídeo (VSL)', 'Compra']);
  assert.match(bloquePaginas({ pasos: [] }), /no tiene los enlaces de sus páginas/);
  const t = Array.from({ length: 20 }, (_, i) => (i === 3 ? 12 : 0));
  const visitas = [{ c: 'c1', k: [[500, 100]], p: 100, t, h: 1000 }, { c: 'c2', k: [[500, 900]], p: 30, t, h: 1000 }];
  const r = resumenMapa('Venta', 'm', visitas, new Set(['c1']));
  assert.equal(r.compran.final, 100);
  assert.equal(r.no.medio, 30);
  assert.equal(r.zona, '15–20 % (12 s)');
  assert.equal(r.clicsArriba, 50);
  const b = bloquePaginas({ pasos: [{ nombre: 'Venta', urls: ['a.com/venta'] }], vistas: { total: { unicos: 10, identificados: 4, movil: 7 }, paginas: [{ url: 'a.com/venta', unicos: 10, visitas: 12, identificados: 4, movil: 8, origenes: { ads: 6, email: 0, redes: 0, buscador: 0, web: 0, directo: 6 } }], pasos: [{ unicos: 10, siguen: 0 }] }, mapas: [r] });
  assert.match(b, /\| 1 \| Venta \| 10 \|/);
  assert.match(b, /\| Venta \| Móvil \| 2 \| 65 % \| 50 % \|/);
  assert.match(b, /100 % \/ 100 % \(1\)/);
  const e = textoEmbudo({ tipo: 'vsl', nombre: 'VSL', r: { periodo: { desde: '2026-11-01', hasta: '2026-11-30' }, kpis: { registros: 200, ventas: 10, roas: 2.5, cpl: 4 }, funnel: [['Registros', 200], ['Vieron el vídeo', 120], ['Compraron', 10]] } });
  assert.match(e, /\| Vieron el vídeo \| 120 \| 60 % \| 60 % \|/);
  assert.match(e, /roas 2,5x/);
});

test('conector: un lanzamiento fase a fase, con sus páginas y su mapa de calor', async () => {
  const { getConfig, saveConfig } = await import('../lib/config-store.js');
  const actual = await getConfig({ fresh: true });
  await saveConfig({ ...actual, launches: { ...actual.launches, fz: { name: 'Fases', registroTag: 'registro-webinar-demo', compraTag: 'clienta-raices', encuestaTag: 'demo-encuesta', inicioCaptacion: '2026-01-01', fechaDirecto: '2026-02-01', cierreCarrito: '2026-02-08T23:59', registroUrl: 'https://f.com/registro', graciasUrl: 'https://f.com/gracias', raicesUrl: 'https://f.com/venta' } } });
  // Visitas de hoy (fuera del periodo del lanzamiento, que acabó): no cuentan en él.
  await post({ op: 'vista', u: 'f.com/registro', v: 'vFASES01' });
  const { runCliente } = await import('../lib/cliente.js');
  const { TOOLS } = await import('../lib/mcp-tools.js');
  const tool = TOOLS.find((t) => t.name === 'analisis_por_fases');
  assert.ok(tool && !tool.escribe);
  const txt = await runCliente({ id: 'mldlm', nombre: 'MLDLM', principal: true }, () => tool.run({ lanzamiento: 'fz' }, { s: { role: 'admin' } }));
  for (const h of ['## Fase 1 · Captación', '## Fase 2 · Comunidad', '## Fase 3 · Calentamiento', '## Fase 4 · Evento', '## Fase 5 · Carrito', '## Páginas: visitas, recorrido y mapa de calor']) assert.ok(txt.includes(h), h);
  assert.match(txt, /Media de conversión registro → compra/);
  assert.match(txt, /Lift vs\. media|Sin datos/);
  assert.match(txt, /Encuesta: /);
  assert.match(txt, /sin campaña de SendFlow conectada/);
  assert.match(txt, /Sin visitas registradas en el periodo/); // la visita de hoy no es del periodo del lanzamiento
  assert.doesNotMatch(txt, /@example\.com/); // nada de datos personales
  // Sin permiso de métricas, no.
  await assert.rejects(runCliente({ id: 'mldlm', nombre: 'MLDLM', principal: true }, () => tool.run({ lanzamiento: 'fz' }, { s: { role: 'setter', permisos: [] } })));
});
