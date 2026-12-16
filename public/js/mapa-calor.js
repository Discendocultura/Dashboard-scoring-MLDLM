// Métricas → Visitas → 🔥 Mapa de calor de una página: la página de verdad (en un marco, sin contar la visita) y encima
// dónde hacen clic, hasta dónde bajan y qué zonas miran más tiempo, en móvil u ordenador y, si se sabe, solo quien compró
// o quien no. Ver agregarMapa (public/js/visitas.js) y handlers/paginas.js.
import { agregarMapa } from './visitas.js';

const ANCHO = { m: 390, e: 1280 };
const num = (n) => Number(n || 0).toLocaleString('es-ES');

// Paleta del calor: azul → turquesa → verde → amarillo → rojo (256 tonos).
let PALETA = null;
function paleta() {
  if (PALETA) return PALETA;
  const c = document.createElement('canvas'); c.width = 256; c.height = 1;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 256, 0);
  [[0, '#2563eb'], [0.3, '#06b6d4'], [0.5, '#22c55e'], [0.72, '#facc15'], [1, '#ef4444']].forEach(([p, col]) => gr.addColorStop(p, col));
  g.fillStyle = gr; g.fillRect(0, 0, 256, 1);
  PALETA = g.getImageData(0, 0, 256, 1).data;
  return PALETA;
}
// Pinta los puntos ([x 0–1, y 0–1]) como calor sobre el lienzo.
export function pintarCalor(canvas, puntos, radio) {
  const W = canvas.width; const H = canvas.height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  if (!puntos.length) return;
  const sombra = document.createElement('canvas'); sombra.width = W; sombra.height = H;
  const g = sombra.getContext('2d');
  const fuerza = Math.min(0.6, Math.max(0.08, 6 / Math.sqrt(puntos.length)));
  for (const [x, y] of puntos) {
    const px = x * W; const py = y * H;
    const gr = g.createRadialGradient(px, py, 0, px, py, radio);
    gr.addColorStop(0, `rgba(0,0,0,${fuerza})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(px - radio, py - radio, radio * 2, radio * 2);
  }
  const img = g.getImageData(0, 0, W, H);
  const d = img.data; const pal = paleta();
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (!a) continue;
    const k = a * 4;
    d[i] = pal[k]; d[i + 1] = pal[k + 1]; d[i + 2] = pal[k + 2]; d[i + 3] = Math.min(230, 60 + a * 1.3);
  }
  ctx.putImageData(img, 0, 0);
}

export function crearMapa({ api, esc, compradores }) {
  // compradores(): Set de ids de GHL de quien compró, o null si no se sabe en este embudo.
  const st = { url: '', disp: 'm', modo: 'clics', quien: 'todos', datos: null, clave: '', cargando: false, error: '' };
  let caja = null;
  let ctxPintado = null;

  async function cargar(ctxM) {
    const { rango } = ctxM;
    const clave = `${st.url}|${st.disp}|${rango.desde}|${rango.hasta}`;
    if (clave === st.clave && st.datos) return dibujar(ctxM);
    st.clave = clave; st.cargando = true; st.error = ''; dibujar(ctxM);
    try {
      const qs = new URLSearchParams({ mapa: st.url, desde: rango.desde, hasta: rango.hasta, disp: st.disp });
      const d = await api(`/api/paginas?${qs}`);
      if (st.clave !== clave) return;
      st.datos = d;
    } catch (e) { st.error = e.message; st.datos = null; }
    st.cargando = false;
    dibujar(ctxM);
  }

  function dibujar(ctxM) {
    if (!caja) return;
    const { paginas, conMapa } = ctxM;
    const disponibles = conMapa || [];
    const opciones = [...paginas.map((p) => ({ ...p, n: disponibles.find((x) => x.url === p.url) })), ...disponibles.filter((x) => !paginas.some((p) => p.url === x.url)).map((x) => ({ url: x.url, nombre: x.url, n: x }))];
    const comp = compradores();
    const A = st.datos ? agregarMapa(st.datos.visitas, { compradores: comp, quien: comp ? st.quien : 'todos' }) : null;
    const W = ANCHO[st.disp];
    const alto = Math.min(15000, A?.alto || (st.disp === 'm' ? 5200 : 3800));
    const ancho = Math.min(caja.clientWidth - 8 || 700, st.disp === 'm' ? 420 : 900);
    const esc_ = Math.min(1, ancho / W);
    const vistaUrl = st.url ? `https://${st.url}?lsd_preview=1` : '';
    const zonaTop = A ? A.atencion.indexOf(Math.max(...A.atencion)) : -1;
    caja.innerHTML = `<div class="mc">
      <div class="mc-ctl">
        <label class="mc-pag"><span>Página</span><select data-mc="url">${opciones.map((o) => `<option value="${esc(o.url)}"${o.url === st.url ? ' selected' : ''}>${esc(o.nombre)}${o.n ? ` · ${num(o.n.m + o.n.e)} visitas` : ' · sin datos aún'}</option>`).join('')}</select></label>
        <div class="mc-seg">${[['m', '📱 Móvil'], ['e', '🖥 Ordenador']].map(([k, l]) => `<button type="button" class="${st.disp === k ? 'on' : ''}" data-mc-disp="${k}">${l}</button>`).join('')}</div>
        <div class="mc-seg">${[['clics', 'Clics'], ['bajan', 'Hasta dónde bajan'], ['atencion', 'Atención']].map(([k, l]) => `<button type="button" class="${st.modo === k ? 'on' : ''}" data-mc-modo="${k}">${l}</button>`).join('')}</div>
        ${comp ? `<div class="mc-seg">${[['todos', 'Todos'], ['compran', '✅ Compran'], ['no', 'No compran']].map(([k, l]) => `<button type="button" class="${st.quien === k ? 'on' : ''}" data-mc-quien="${k}">${l}</button>`).join('')}</div>` : ''}
      </div>
      ${st.error ? `<p class="fb-error">⚠️ ${esc(st.error)}</p>` : ''}
      ${!st.url ? '<p class="muted">Aún no hay páginas con mapa.</p>' : `
      <div class="mc-cuerpo">
        <aside class="mc-datos">
          <div><small>Visitas en el mapa</small><b>${A ? num(A.n) : '…'}</b>${st.datos && st.datos.total > st.datos.visitas.length ? `<span>las ${num(st.datos.visitas.length)} más recientes de ${num(st.datos.total)}</span>` : ''}</div>
          <div><small>Bajan de media</small><b>${A ? `${A.medio} %` : '…'}</b><span>de la página</span></div>
          <div><small>Llegan al final</small><b>${A ? `${A.final} %` : '…'}</b><span>ven el 90 % o más</span></div>
          <div><small>Clics</small><b>${A ? num(A.clics.length) : '…'}</b></div>
          <div><small>Zona más mirada</small><b>${A && zonaTop >= 0 && A.atencion[zonaTop] ? `${zonaTop * 5}–${zonaTop * 5 + 5} %` : '–'}</b>${A && zonaTop >= 0 && A.atencion[zonaTop] ? `<span>${String(A.atencion[zonaTop]).replace('.', ',')} s de media</span>` : ''}</div>
          ${A && !A.n ? '<p class="muted small">Sin visitas con mapa en este periodo y dispositivo. El mapa se guarda cuando alguien sale de la página.</p>' : ''}
          <a class="btn ghost small" href="https://${esc(st.url)}" target="_blank" rel="noopener">Abrir la página ↗</a>
          <p class="muted small">Si la página no se ve en el recuadro, GHL no deja mostrarla dentro de AlquimIA: los datos de la izquierda y las bandas siguen valiendo.</p>
        </aside>
        <div class="mc-marco ${st.disp}" style="width:${Math.round(W * esc_)}px">
          <div class="mc-escena" style="height:${Math.round(alto * esc_)}px">
            <iframe src="${esc(vistaUrl)}" title="Vista de la página" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin" scrolling="no" tabindex="-1" style="width:${W}px;height:${alto}px;transform:scale(${esc_})"></iframe>
            ${st.modo === 'clics' ? `<canvas class="mc-calor" width="${Math.round(W * esc_)}" height="${Math.round(alto * esc_)}"></canvas>` : ''}
            ${st.modo === 'bajan' && A ? `<div class="mc-bandas">${A.llegan.map((p, i) => `<i style="background:rgba(${p >= 75 ? '34,197,94' : p >= 50 ? '250,204,21' : p >= 25 ? '249,115,22' : '239,68,68'},${0.18 + (1 - p / 100) * 0.4})"></i>`).join('')}</div>
              ${[25, 50, 75].map((q) => { const i = Math.max(0, A.llegan.findIndex((p) => p < q)); return i > 0 ? `<span class="mc-linea" style="top:${(i / 20) * 100}%"><b>Solo el ${q} % llega hasta aquí</b></span>` : ''; }).join('')}` : ''}
            ${st.modo === 'atencion' && A ? (() => { const mx = Math.max(0.1, ...A.atencion); return `<div class="mc-bandas">${A.atencion.map((s) => `<i style="background:rgba(239,68,68,${(s / mx) * 0.55})"><em>${s ? `${String(s).replace('.', ',')} s` : ''}</em></i>`).join('')}</div>`; })() : ''}
            ${st.cargando ? '<span class="mc-cargando">Cargando el mapa…</span>' : ''}
          </div>
        </div>
      </div>`}
    </div>`;
    if (st.modo === 'clics' && A) {
      const cv = caja.querySelector('.mc-calor');
      if (cv) pintarCalor(cv, A.clics, Math.max(14, Math.round(26 * esc_ * (st.disp === 'm' ? 1.2 : 1.6))));
    }
  }

  return {
    pintar(contenedor, ctxM) {
      if (caja !== contenedor) {
        caja = contenedor;
        caja.addEventListener('click', (e) => {
          const b = e.target.closest('[data-mc-disp],[data-mc-modo],[data-mc-quien]');
          if (!b) return;
          if (b.dataset.mcDisp) { st.disp = b.dataset.mcDisp; return cargar(ctxPintado); }
          if (b.dataset.mcModo) { st.modo = b.dataset.mcModo; return dibujar(ctxPintado); }
          if (b.dataset.mcQuien) { st.quien = b.dataset.mcQuien; return dibujar(ctxPintado); }
        });
        caja.addEventListener('change', (e) => { if (e.target.dataset.mc === 'url') { st.url = e.target.value; cargar(ctxPintado); } });
      }
      ctxPintado = ctxM;
      const urls = [...ctxM.paginas.map((p) => p.url), ...(ctxM.conMapa || []).map((x) => x.url)];
      if (!urls.includes(st.url)) {
        // La primera con datos (y si ninguna, la primera del embudo); en el dispositivo con más visitas.
        const con = (ctxM.conMapa || []).find((x) => ctxM.paginas.some((p) => p.url === x.url)) || (ctxM.conMapa || [])[0];
        st.url = con?.url || urls[0] || '';
        if (con) st.disp = con.e > con.m ? 'e' : 'm';
      }
      st.clave = '';
      if (st.url) cargar(ctxM); else dibujar(ctxM);
    },
  };
}
