// Plan → Tareas → «🧠 Análisis del lanzamiento»: qué lanzamiento se analiza y el prompt para Claude con el conector.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lanzamientoAAnalizar, promptAnalisis } from '../public/js/analisis-ia.js';
import { PLANTILLA } from '../public/js/tareas.js';

const L = [
  ['oct26', { name: 'Octubre 2026', inicioCaptacion: '2026-10-21', fechaDirecto: '2026-10-29', cierreCarrito: '2026-11-02T23:59' }],
  ['jun26', { name: 'Junio 2026', inicioCaptacion: '2026-06-01', fechaDirecto: '2026-06-10', cierreCarrito: '2026-06-15T23:59' }],
  ['mar26', { name: 'Marzo 2026', inicioCaptacion: '2026-03-01', fechaDirecto: '2026-03-10', cierreCarrito: '2026-03-15T23:59' }],
  ['nov25', { name: 'Noviembre 2025', inicioCaptacion: '2025-11-01', fechaDirecto: '2025-11-10', cierreCarrito: '2025-11-15T23:59' }],
];

test('en preparación se analiza el último que cerró, comparado con los dos anteriores', () => {
  const a = lanzamientoAAnalizar(L, 'oct26', '2026-10-11');
  assert.equal(a.objetivo[0], 'jun26');
  assert.deepEqual(a.anteriores.map(([c]) => c), ['mar26', 'nov25']);
  assert.equal(a.cerrado, false);
});

test('si el abierto ya cerró, se analiza él', () => {
  const a = lanzamientoAAnalizar(L, 'oct26', '2026-11-05');
  assert.equal(a.objetivo[0], 'oct26');
  assert.equal(a.cerrado, true);
  assert.deepEqual(a.anteriores.map(([c]) => c), ['jun26', 'mar26']);
});

test('sin ninguno cerrado: nada que analizar', () => {
  assert.equal(lanzamientoAAnalizar([L[0]], 'oct26', '2026-10-11').objetivo, null);
  assert.equal(lanzamientoAAnalizar([], '', '2026-10-11').objetivo, null);
});

test('prompt de lanzamiento: herramientas del conector, análisis fase a fase, páginas, anuncios y avatar', () => {
  const a = lanzamientoAAnalizar(L, 'oct26', '2026-10-11');
  const p = promptAnalisis({ cliente: { id: 'mldlm', nombre: 'Me lo dijo la matrona' }, producto: 'Raíces', objetivo: a.objetivo, anteriores: a.anteriores, siguiente: { code: 'oct26', name: 'Octubre 2026' } });
  assert.match(p, /«Junio 2026» \(código jun26\) de Me lo dijo la matrona \(programa «Raíces»\)/);
  assert.match(p, /el siguiente, «Octubre 2026» \(código oct26\)/);
  assert.match(p, /ver_embudos \(cliente: "mldlm"\)/);
  assert.match(p, /analisis_por_fases \(lanzamiento: "jun26"\): ES LA BASE DEL ANÁLISIS/);
  assert.match(p, /metricas_embudo del lanzamiento jun26 y de «Marzo 2026» \(código mar26\) y «Noviembre 2025» \(código nov25\)/);
  for (const t of ['perfil_comprador (jun26)', 'anuncios_que_venden (jun26)', 'encuesta_para_copy (jun26)', 'emails_lanzamiento (jun26)', 'datos_informe (jun26)', 'tareas_lanzamiento (jun26, incluir_hechas: true)', 'marca_y_narrativa (jun26)']) assert.ok(p.includes(t), t);
  for (const f of ['CAPTACIÓN', 'BIENVENIDA Y COMUNIDAD', 'CALENTAMIENTO', 'EVENTO', 'CARRITO Y VENTA']) assert.ok(p.includes(f), f);
  assert.match(p, /grupo de WhatsApp/);
  assert.match(p, /mapa de calor/);
  assert.match(p, /✅ Qué funciona \(mantener\)/);
  assert.match(p, /CUELLO DE BOTELLA/);
  assert.match(p, /AVATAR COMPRADOR/);
  assert.match(p, /ANTI-PERFIL/);
  assert.match(p, /MEJORAS PRIORIZADAS/);
  assert.match(p, /ICE/);
  assert.match(p, /OBJETIVOS PARA EL PRÓXIMO LANZAMIENTO/);
  assert.match(p, /CHECKLIST DE PREPARACIÓN/);
  assert.match(p, /DATOS QUE FALTAN/);
  assert.match(p, /si un dato no cambia ninguna decisión, no lo comentes/);
  assert.match(p, /directo 2026-06-10, cierre 2026-06-15/);
  assert.doesNotMatch(p, /\n{3,}/);
});

test('prompt adaptado a VSL, venta directa y meteórico: sus fases y sus herramientas', () => {
  const vsl = promptAnalisis({ tipo: 'vsl', cliente: { id: 'mldlm', nombre: 'MLDLM' }, embudo: { id: 'raices-vsl', nombre: 'VSL Raíces' } });
  assert.match(vsl, /embudo VSL \(vídeo de venta\) «VSL Raíces» \(id raices-vsl\)/);
  assert.match(vsl, /analisis_por_fases \(embudo: "raices-vsl", periodo: "30d" y después "90d"/);
  assert.match(vsl, /anuncios_que_venden \(embudo: "raices-vsl"\)/);
  for (const f of ['TRÁFICO Y CAPTACIÓN', 'CONSUMO DEL VÍDEO', 'LLAMADA', 'COMPRA']) assert.ok(vsl.includes(f), f);
  assert.doesNotMatch(vsl, /perfil_comprador|encuesta_para_copy|CHECKLIST DE PREPARACIÓN/);
  assert.match(vsl, /OBJETIVOS PARA LOS PRÓXIMOS 30 DÍAS/);
  const dir = promptAnalisis({ tipo: 'directa', embudo: { id: 'guia', nombre: 'Guía' } });
  for (const f of ['TRÁFICO', 'PÁGINA DE VENTA', 'PAGO, BUMPS Y UPSELLS', 'COMPRA Y RENTABILIDAD']) assert.ok(dir.includes(f), f);
  const met = promptAnalisis({ tipo: 'meteorico', meteorico: { code: 'flash1', name: 'Flash' } });
  assert.match(met, /meteórico «Flash» \(código flash1\)/);
  assert.match(met, /analisis_por_fases \(lanzamiento: "flash1"\)/);
});

test('tarea de preparación en la plantilla', () => {
  assert.ok(PLANTILLA.some((t) => t.fase === 'preparacion' && /Analizar con Claude el lanzamiento anterior/.test(t.titulo)));
});
