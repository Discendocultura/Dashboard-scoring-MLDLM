// Visitas de las páginas de los embudos (ver public/js/visitas.js): se guardan en D1 (tabla vistas_pagina), una fila
// por visitante, página y día. Sin D1 (NO_D1=1 en local) no se guarda nada.
import { db, esquema } from './store.js';
import { clienteActual } from './cliente.js';
import { dayInMadrid } from '../public/js/scoring.js';

const GUARDA_DIAS = 400; // se borran las de hace más de ~13 meses

export async function anotarVista({ url, visitante, origen, disp, contacto = '' }, ahora = Date.now()) {
  const d = db();
  if (!d) return;
  await esquema(d);
  const dia = dayInMadrid(new Date(ahora).toISOString());
  await d.prepare(`INSERT INTO vistas_pagina (cliente, url, visitante, dia, en, origen, disp, contacto) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (cliente, url, visitante, dia) DO UPDATE SET contacto = CASE WHEN vistas_pagina.contacto = '' THEN excluded.contacto ELSE vistas_pagina.contacto END`)
    .bind(clienteActual().id, url, visitante, dia, ahora, origen, disp, contacto).run();
  // De vez en cuando, limpieza de lo muy antiguo (sin una tarea aparte).
  if (Math.random() < 0.002) {
    const corte = new Date(ahora - GUARDA_DIAS * 86_400_000).toISOString().slice(0, 10);
    await d.prepare('DELETE FROM vistas_pagina WHERE cliente = ? AND dia < ?').bind(clienteActual().id, corte).run().catch(() => {});
  }
}

// Todo lo del panel en una sola ida a D1 (batch):
//   paginas: cada página con visitas en el periodo (las 60 con más visitantes): únicos, visitas (visitante-día),
//            identificados (leads con su id de GHL), móvil y origen.
//   serie:   visitantes únicos por día en las páginas de los pasos (o en todas, sin pasos).
//   pasos:   por paso, visitantes únicos y cuántos de ellos llegan al paso siguiente.
// pasos: [[url, url…], …]
export async function resumenVistas({ desde, hasta, pasos = [] }) {
  const d = db();
  const vacio = { paginas: [], serie: [], total: { unicos: 0, identificados: 0, movil: 0 }, pasos: pasos.map(() => ({ unicos: 0, siguen: 0 })) };
  if (!d) return vacio;
  await esquema(d);
  const c = clienteActual().id;
  const enRango = 'cliente = ? AND dia >= ? AND dia <= ?';
  const lista = (urls) => urls.map(() => '?').join(',');
  const todas = [...new Set(pasos.flat())];
  const stmts = [
    d.prepare(`SELECT url, COUNT(DISTINCT visitante) AS u, COUNT(*) AS v, COUNT(DISTINCT CASE WHEN contacto != '' THEN contacto END) AS id,
      SUM(CASE WHEN disp = 'm' THEN 1 ELSE 0 END) AS movil,
      SUM(CASE WHEN origen = 'ads' THEN 1 ELSE 0 END) AS o_ads, SUM(CASE WHEN origen = 'email' THEN 1 ELSE 0 END) AS o_email,
      SUM(CASE WHEN origen = 'redes' THEN 1 ELSE 0 END) AS o_redes, SUM(CASE WHEN origen = 'buscador' THEN 1 ELSE 0 END) AS o_buscador,
      SUM(CASE WHEN origen = 'web' THEN 1 ELSE 0 END) AS o_web, SUM(CASE WHEN origen = 'directo' THEN 1 ELSE 0 END) AS o_directo
      FROM vistas_pagina WHERE ${enRango} GROUP BY url ORDER BY u DESC LIMIT 60`).bind(c, desde, hasta),
    todas.length
      ? d.prepare(`SELECT dia, COUNT(DISTINCT visitante) AS n FROM vistas_pagina WHERE ${enRango} AND url IN (${lista(todas)}) GROUP BY dia`).bind(c, desde, hasta, ...todas)
      : d.prepare(`SELECT dia, COUNT(DISTINCT visitante) AS n FROM vistas_pagina WHERE ${enRango} GROUP BY dia`).bind(c, desde, hasta),
  ];
  // Todo el embudo (cada persona una vez, vea las páginas que vea): visitantes y leads identificados.
  stmts.push(todas.length
    ? d.prepare(`SELECT COUNT(DISTINCT visitante) AS u, COUNT(DISTINCT CASE WHEN contacto != '' THEN contacto END) AS id, COUNT(DISTINCT CASE WHEN disp = 'm' THEN visitante END) AS m FROM vistas_pagina WHERE ${enRango} AND url IN (${lista(todas)})`).bind(c, desde, hasta, ...todas)
    : d.prepare('SELECT 0 AS u, 0 AS id, 0 AS m'));
  pasos.forEach((p, i) => {
    stmts.push(d.prepare(`SELECT COUNT(DISTINCT visitante) AS n FROM vistas_pagina WHERE ${enRango} AND url IN (${lista(p)})`).bind(c, desde, hasta, ...p));
    const sig = pasos[i + 1];
    stmts.push(sig
      ? d.prepare(`SELECT COUNT(DISTINCT visitante) AS n FROM vistas_pagina WHERE ${enRango} AND url IN (${lista(sig)})
          AND visitante IN (SELECT visitante FROM vistas_pagina WHERE ${enRango} AND url IN (${lista(p)}))`).bind(c, desde, hasta, ...sig, c, desde, hasta, ...p)
      : d.prepare('SELECT 0 AS n'));
  });
  const res = await d.batch(stmts);
  const filas = (k) => res[k]?.results || [];
  const num = (v) => Number(v) || 0;
  return {
    paginas: filas(0).map((r) => ({
      url: r.url, unicos: num(r.u), visitas: num(r.v), identificados: num(r.id), movil: num(r.movil),
      origenes: { ads: num(r.o_ads), email: num(r.o_email), redes: num(r.o_redes), buscador: num(r.o_buscador), web: num(r.o_web), directo: num(r.o_directo) },
    })),
    serie: filas(1).map((r) => ({ dia: r.dia, n: num(r.n) })).sort((a, b) => a.dia.localeCompare(b.dia)),
    total: { unicos: num(filas(2)[0]?.u), identificados: num(filas(2)[0]?.id), movil: num(filas(2)[0]?.m) },
    pasos: pasos.map((_, i) => ({ unicos: num(filas(3 + i * 2)[0]?.n), siguen: num(filas(4 + i * 2)[0]?.n) })),
  };
}
