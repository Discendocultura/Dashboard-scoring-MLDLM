// Métricas → 🌐 Visitas: visitantes únicos de cada página del embudo, cuántos pasan de una a la siguiente, por día, de
// dónde llegan y desde qué dispositivo. Ver public/js/visitas.js (lo común) y handlers/paginas.js.
import { ORIGENES, pasosDeEmbudo, rangoDe } from './visitas.js';
import { crearMapa } from './mapa-calor.js';

const num = (n) => Number(n || 0).toLocaleString('es-ES');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const fechaCorta = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const COLOR = { ads: '#f05200', email: '#7c3aed', redes: '#db2777', buscador: '#0891b2', web: '#65a30d', directo: '#94a3b8' };

export function montarVisitas({ api, esc, notice, ls, ctx }) {
  // ctx(): { clave, tipo, nombre, urls: { nombre: url }, lanzamiento: { desde, hasta } | null, snippet, compradores() }
  const st = { preset: ls.get('lsd_vis_preset') || 'lanzamiento', datos: null, cargando: false, error: '', clave: '' };
  let box = null;
  const mapa = crearMapa({ api, esc, compradores: () => ctx().compradores?.() || null });

  const preset = () => (st.preset === 'lanzamiento' && !ctx().lanzamiento?.desde ? '30d' : st.preset);
  const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

  async function cargar() {
    const c = ctx();
    const rango = rangoDe(preset(), { hoy: hoy(), lanzamiento: c.lanzamiento });
    const pasos = pasosDeEmbudo(c.urls);
    const clave = `${c.clave}|${rango.desde}|${rango.hasta}`;
    st.clave = clave; st.cargando = true; st.error = ''; pintar();
    try {
      const qs = new URLSearchParams({ desde: rango.desde, hasta: rango.hasta, pasos: pasos.map((p) => p.urls.join('|')).join(',') });
      const d = await api(`/api/paginas?${qs}`);
      if (st.clave !== clave) return;
      st.datos = { ...d, rango, pasosDef: pasos };
    } catch (e) { st.error = e.message; }
    st.cargando = false;
    pintar();
  }

  // ---- Piezas ----
  function embudo(D) {
    const p0 = D.pasos[0]?.unicos || 0;
    const max = Math.max(1, ...D.pasos.map((p) => p.unicos));
    return `<div class="vp-flujo">${D.pasosDef.map((p, i) => {
      const r = D.pasos[i] || { unicos: 0, siguen: 0 };
      const sig = D.pasosDef[i + 1];
      return `<div class="vp-paso${r.unicos ? '' : ' vacio'}">
        <span class="vp-paso-n">${i + 1}</span>
        <strong title="${esc(p.urls.join(' · '))}">${esc(p.nombre)}</strong>
        <b class="vp-paso-v">${num(r.unicos)}</b><small>visitantes únicos${i && p0 ? ` · ${pct(r.unicos, p0)} % del inicio` : ''}</small>
        <span class="vp-paso-barra"><i style="width:${Math.max(r.unicos ? 4 : 0, pct(r.unicos, max))}%"></i></span>
        ${r.unicos ? '' : '<em>Sin visitas: ¿tiene el código de AlquimIA?</em>'}
      </div>${sig ? `<div class="vp-pasa${r.unicos ? '' : ' vacio'}" aria-hidden="${r.unicos ? 'false' : 'true'}"><span class="vp-flecha">→</span>${r.unicos ? `<b>${pct(r.siguen, r.unicos)} %</b><small>pasa</small><span class="vp-pierde">−${num(Math.max(0, r.unicos - r.siguen))}</span>` : ''}</div>` : ''}`;
    }).join('')}</div>`;
  }
  function grafica(D) {
    const dias = [];
    for (let t = Date.parse(`${D.rango.desde}T12:00:00Z`); t <= Date.parse(`${D.rango.hasta}T12:00:00Z`); t += 86_400_000) dias.push(new Date(t).toISOString().slice(0, 10));
    const por = new Map(D.serie.map((x) => [x.dia, x.n]));
    const vals = dias.map((d) => por.get(d) || 0);
    const max = Math.max(1, ...vals);
    const mejor = dias[vals.indexOf(Math.max(...vals))];
    return `<div class="vp-graf" style="--n:${dias.length}">${dias.map((d, i) => `<span class="vp-bar${d === mejor && vals[i] ? ' top' : ''}" title="${esc(fechaCorta(d))}: ${num(vals[i])} visitantes"><i style="height:${vals[i] ? Math.max(3, Math.round((vals[i] / max) * 100)) : 0}%"></i></span>`).join('')}</div>
      <div class="vp-graf-ejes"><span>${esc(fechaCorta(dias[0]))}</span>${vals.some(Boolean) ? `<span class="vp-graf-max">Mejor día: <b>${esc(fechaCorta(mejor))}</b> · ${num(Math.max(...vals))}</span>` : ''}<span>${esc(fechaCorta(dias.at(-1)))}</span></div>`;
  }
  const barraOrigen = (o) => {
    const t = Object.values(o).reduce((a, b) => a + b, 0);
    if (!t) return '<span class="muted small">–</span>';
    return `<span class="vp-orig" title="${ORIGENES.map(([k, l]) => `${l}: ${pct(o[k], t)} %`).join(' · ')}">${ORIGENES.filter(([k]) => o[k]).map(([k]) => `<i style="width:${(o[k] / t) * 100}%;background:${COLOR[k]}"></i>`).join('')}</span>`;
  };
  function tabla(D) {
    const deUrl = new Map(D.paginas.map((p) => [p.url, p]));
    const filas = D.pasosDef.flatMap((p) => p.urls.map((u, k) => ({ nombre: p.urls.length > 1 ? `${p.nombre} ${k === 0 ? '(orgánico)' : '(publicidad)'}` : p.nombre, url: u, d: deUrl.get(u) })));
    const otras = D.paginas.filter((p) => !D.pasosDef.some((x) => x.urls.includes(p.url))).slice(0, 12);
    const fila = (nombre, url, d) => `<tr${d ? '' : ' class="vp-sin"'}><td><strong>${esc(nombre)}</strong><small>${esc(url)}</small></td>
      <td class="num"><b>${d ? num(d.unicos) : '–'}</b></td><td class="num">${d ? num(d.visitas) : '–'}</td><td class="num">${d ? num(d.identificados) : '–'}</td>
      <td class="num">${d ? `${pct(d.movil, d.visitas)} %` : '–'}</td><td>${d ? barraOrigen(d.origenes) : ''}</td></tr>`;
    const cab = '<thead><tr><th>Página</th><th class="num" title="Personas distintas (cada navegador una vez)">Únicos</th><th class="num" title="Visitas: cada persona cuenta una vez al día">Visitas</th><th class="num" title="Leads que AlquimIA reconoce (con su ficha de GHL)">Leads</th><th class="num">Móvil</th><th>De dónde llegan</th></tr></thead>';
    return `<div class="table-scroll"><table class="metric-table vp-tabla">${cab}<tbody>${filas.map((f) => fila(f.nombre, f.url, f.d)).join('')}</tbody></table></div>
      <p class="vp-leyenda">${ORIGENES.map(([k, l, ico]) => `<span><i style="background:${COLOR[k]}"></i>${ico} ${esc(l)}</span>`).join('')}</p>
      ${otras.length ? `<details class="vp-otras"><summary>Otras páginas con el código de AlquimIA <span class="st-chip">${otras.length}</span></summary><div class="table-scroll"><table class="metric-table vp-tabla">${cab}<tbody>${otras.map((p) => fila(p.url.split('/').slice(1).join('/') || p.url, p.url, p)).join('')}</tbody></table></div></details>` : ''}`;
  }
  function instalar(c) {
    return `<section class="vp-instalar"><span class="vp-instalar-ico" aria-hidden="true">🧩</span><div>
      <h4>Para contar las visitas, el código de AlquimIA tiene que estar en cada página</h4>
      <p class="muted small">Lo más cómodo: en GHL, en los <strong>ajustes del embudo</strong> → <strong>Código de seguimiento</strong> (cabecera), pega esto una vez y valdrá para todas sus páginas. Si ya lo tienes en alguna página, no pasa nada por tenerlo también ahí.</p>
      <pre class="snippet">${esc(c.snippet)}</pre><button type="button" class="btn small" data-vp="copiar">📋 Copiar el código</button></div></section>`;
  }

  function pintar() {
    if (!box) return;
    const c = ctx();
    const D = st.datos;
    const presets = [...(c.lanzamiento?.desde ? [['lanzamiento', 'Este lanzamiento']] : []), ['hoy', 'Hoy'], ['7d', '7 días'], ['30d', '30 días'], ['90d', '90 días']];
    const t = D?.total || { unicos: 0, identificados: 0, movil: 0 };
    const orig = { ads: 0, email: 0, redes: 0, buscador: 0, web: 0, directo: 0 };
    // Cómo llegan al embudo: en su primera página (en las siguientes, casi todo es pasar de una página suya a otra).
    const entrada = new Set(D?.pasosDef?.[0]?.urls || (D?.paginas || []).map((p) => p.url));
    for (const p of D?.paginas || []) if (entrada.has(p.url)) for (const k of Object.keys(orig)) orig[k] += p.origenes[k];
    const totO = Object.values(orig).reduce((a, b) => a + b, 0);
    const top = ORIGENES.map(([k, l, ico]) => ({ k, l, ico, n: orig[k] })).sort((a, b) => b.n - a.n)[0];
    const fin = D?.pasos?.at(-1)?.unicos || 0;
    const sinNada = D && !D.paginas.length;
    box.innerHTML = `<section class="vp">
      <header class="vp-hero">
        <div class="vp-hero-top"><div><span class="vp-eyebrow">🌐 Visitas de tus páginas</span><h3>Quién entra en <em>«${esc(c.nombre)}»</em> y hasta dónde llega</h3>
          <p>Personas distintas en cada página (cada navegador cuenta una vez), de dónde vienen y cuántas pasan a la siguiente.</p></div>
          <div class="vp-periodo">${presets.map(([id, l]) => `<button type="button" class="vp-p${preset() === id ? ' on' : ''}" data-vp-preset="${id}">${l}</button>`).join('')}<button type="button" class="vp-p" data-vp="recargar" aria-label="Volver a cargar" title="Volver a cargar">↻</button></div></div>
        <div class="vp-stats">
          <div><small>Visitantes únicos</small><b>${D ? num(t.unicos) : '…'}</b><span>en las páginas del embudo</span></div>
          <div><small>Leads reconocidos</small><b>${D ? num(t.identificados) : '…'}</b><span>con su ficha de GHL</span></div>
          <div><small>Desde el móvil</small><b>${D ? `${pct(t.movil, t.unicos)} %` : '…'}</b><span>${D ? `${num(t.movil)} personas` : ''}</span></div>
          <div><small>Llegan sobre todo de</small><b>${D && totO ? `${top.ico} ${esc(top.l)}` : '–'}</b><span>${D && totO ? `${pct(top.n, totO)} % de quienes entran` : ''}</span></div>
          <div><small>Llegan al último paso</small><b>${D && D.pasos.length > 1 ? `${pct(fin, D.pasos[0].unicos)} %` : '–'}</b><span>${D && D.pasos.length > 1 ? `${num(fin)} de ${num(D.pasos[0].unicos)}` : ''}</span></div>
        </div>
      </header>
      <div class="vp-cuerpo">
        ${st.error ? `<p class="fb-error">⚠️ ${esc(st.error)}</p>` : ''}
        ${st.cargando && !D ? '<p class="muted">Cargando las visitas…</p>' : ''}
        ${D ? `
          ${D.pasosDef.length ? `<section class="vp-sec"><div class="vp-sec-cab"><h4>🧭 El recorrido</h4><span class="muted small">Del ${esc(fechaCorta(D.rango.desde))} al ${esc(fechaCorta(D.rango.hasta))} · cuántas personas ven cada página y cuántas siguen a la siguiente</span></div>${embudo(D)}</section>`
            : '<p class="ef-aviso">Este embudo aún no tiene enlaces de sus páginas en su configuración (⚙️): ponlos para ver el recorrido paso a paso.</p>'}
          <section class="vp-sec"><div class="vp-sec-cab"><h4>📈 Visitantes por día</h4><span class="muted small">Personas distintas cada día en las páginas del embudo</span></div>${grafica(D)}</section>
          <section class="vp-sec"><div class="vp-sec-cab"><h4>🔥 Mapa de calor</h4><span class="muted small">Dónde hacen clic, hasta dónde bajan y qué zonas miran más tiempo, sobre la página de verdad</span></div><div id="vp-mapa"></div></section>
          <section class="vp-sec"><div class="vp-sec-cab"><h4>📄 Cada página</h4></div>${tabla(D)}</section>
          ${sinNada || D.pasos.some((p) => !p.unicos) ? instalar(c) : ''}` : ''}
      </div>
    </section>`;
    if (D) mapa.pintar(box.querySelector('#vp-mapa'), { rango: D.rango, conMapa: D.conMapa || [], paginas: D.pasosDef.flatMap((p) => p.urls.map((u, k) => ({ url: u, nombre: p.urls.length > 1 ? `${p.nombre} ${k ? '(publicidad)' : '(orgánico)'}` : p.nombre }))) });
  }

  function enlazar() {
    box.addEventListener('click', async (e) => {
      const t = e.target.closest('[data-vp],[data-vp-preset]');
      if (!t) return;
      if (t.dataset.vpPreset) { st.preset = t.dataset.vpPreset; ls.set('lsd_vis_preset', st.preset); cargar(); return; }
      if (t.dataset.vp === 'recargar') { cargar(); return; }
      if (t.dataset.vp === 'copiar') {
        try { await navigator.clipboard.writeText(ctx().snippet); notice('Código copiado ✓'); } catch { window.prompt('Copia esto:', ctx().snippet); }
      }
    });
  }

  return {
    abrir(el) {
      if (!el) return;
      if (box !== el) { box = el; enlazar(); }
      st.datos = null;
      cargar();
    },
  };
}

