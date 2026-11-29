// Crear → 📋 Encuesta (solo embudos de lanzamiento): el formulario de encuesta propio de AlquimIA, con los colores de
// la marca. Diseño (con vista previa en vivo), Respuestas (gráficas) y Publicar (código para GHL y enlace).
// Ver public/js/encuesta-form.js (lo común) y public/encuesta.js (el formulario que ve la lead).
import { TIPOS, ESTILOS, MAX_PREGUNTAS, temaDe, codigoInsertar, enlaceDirecto, sanitizeForm, tipoDeCampo } from './encuesta-form.js';

const hace = (ms) => {
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return 'ahora';
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
};

export function montarEncuestaForm({ api, esc, notice, puedeConfig, ctx, irALeadsEncuesta }) {
  // ctx(): { code, nombre, cliente }
  const st = { code: '', datos: null, form: null, sucio: false, pestana: 'diseno', disp: 'movil', cargando: false, error: '', guardando: false };
  let box = null;
  let vista = null;
  let tPrev = 0;

  const cargarScript = () => new Promise((ok) => {
    if (window.LsdEncuesta) return ok();
    const s = document.createElement('script');
    s.src = '/encuesta.js'; s.onload = () => ok(); s.onerror = () => ok();
    document.head.appendChild(s);
  });

  async function cargar() {
    const { code } = ctx();
    st.code = code; st.cargando = true; st.error = ''; pintar();
    try {
      const [d] = await Promise.all([api(`/api/encuesta-form?l=${encodeURIComponent(code)}`), cargarScript()]);
      if (ctx().code !== code) return;
      st.datos = d; st.form = structuredClone(d.form); st.sucio = false;
    } catch (e) { st.error = e.message; }
    st.cargando = false;
    pintar();
  }

  const tema = () => temaDe(st.form, st.datos?.marca || {});
  const libres = () => (st.datos?.campos || []).filter((c) => !st.form.preguntas.some((p) => p.id === c.id));
  const cambiar = (fn, { repintar = true } = {}) => { fn(st.form); st.sucio = true; if (repintar) pintar(); else { pintarBarra(); previa(); } };

  // ---- Vista previa (el mismo formulario que verá la lead) ----
  function previa() {
    clearTimeout(tPrev);
    tPrev = setTimeout(() => {
      const host = box?.querySelector('#ef-previa');
      if (!host || !window.LsdEncuesta) return;
      const f = sanitizeForm(st.form, st.datos.campos);
      host.replaceWith(Object.assign(document.createElement('div'), { id: 'ef-previa' }));
      vista = window.LsdEncuesta.montar(box.querySelector('#ef-previa'), { form: f, tema: temaDe(f, st.datos.marca || {}), marca: st.datos.marca?.nombre || ctx().nombre }, { vista: true });
    }, 120);
  }

  // ---- Pintar ----
  function cabecera() {
    const d = st.datos; const r = d.resumen; const t = tema();
    const pct = d.registrados ? Math.round(((d.encuestados ?? r.total) / d.registrados) * 100) : null;
    const maxDia = Math.max(1, ...r.dias.map((x) => x.n));
    return `<header class="ef-hero" style="--c1:${t.c1};--c2:${t.c2};--ac:${t.acento}">
      <div class="ef-hero-top">
        <div><span class="ef-eyebrow">📋 Encuesta propia · sin el formulario de GHL</span>
          <h3>La encuesta de <em>«${esc(ctx().nombre)}»</em></h3>
          <p>Con los colores de tu marca, una pregunta por pantalla. Las respuestas van a los mismos campos de GHL y se pone la etiqueta de encuesta: Leads, Métricas y el scoring siguen igual.</p></div>
        <label class="ef-activa${st.form.activo ? ' on' : ''}"><input type="checkbox" data-ef="activo"${st.form.activo ? ' checked' : ''}${puedeConfig() ? '' : ' disabled'}><span class="ef-sw" aria-hidden="true"></span><span>${st.form.activo ? 'Activa' : 'Borrador'}</span></label>
      </div>
      <div class="ef-stats">
        <div><small>Respuestas</small><b>${r.total}</b></div>
        <div><small>Hoy</small><b>${r.hoyN}</b></div>
        <div class="ef-anillo-c"><span class="ef-anillo" style="--p:${pct ?? 0}"><b>${pct != null ? `${pct}%` : '–'}</b></span><small>de los registrados la han rellenado${d.registrados ? ` (${d.encuestados ?? r.total} de ${d.registrados})` : ''}</small></div>
        <div class="ef-spark" title="Respuestas de los últimos 14 días">${r.dias.map((x) => `<i style="height:${Math.max(6, Math.round((x.n / maxDia) * 100))}%" title="${esc(x.dia)}: ${x.n}"${x.n ? '' : ' class="cero"'}></i>`).join('')}<small>últimos 14 días</small></div>
      </div>
      <nav class="ef-tabs" role="tablist">${[['diseno', '✏️ Diseño'], ['respuestas', '📊 Respuestas'], ['publicar', '🔗 Publicar']].map(([id, l]) => `<button type="button" role="tab" class="ef-tab${st.pestana === id ? ' on' : ''}" data-ef-tab="${id}" aria-selected="${st.pestana === id}">${l}</button>`).join('')}</nav>
    </header>`;
  }

  function tarjetaPregunta(p, i) {
    const n = st.form.preguntas.length;
    return `<article class="ef-q" data-q="${esc(p.id)}">
      <div class="ef-q-cab"><span class="ef-q-n">${i + 1}</span><span class="ef-q-tipo">${TIPOS[p.tipo]?.ico || ''} ${esc(TIPOS[p.tipo]?.label || p.tipo)}</span>
        <span class="ef-q-campo" title="Campo de GHL donde se guarda">↳ ${esc(p.campo)}</span>
        <span class="ef-q-acc"><button type="button" class="ef-ico" data-ef-mover="${i}|-1" ${i ? '' : 'disabled'} aria-label="Subir">↑</button><button type="button" class="ef-ico" data-ef-mover="${i}|1" ${i < n - 1 ? '' : 'disabled'} aria-label="Bajar">↓</button><button type="button" class="ef-ico peligro" data-ef-quitar="${i}" aria-label="Quitar la pregunta">✕</button></span></div>
      <input class="ef-q-texto" data-ef-q="${i}|texto" maxlength="240" value="${esc(p.texto)}" placeholder="La pregunta, tal como la verá">
      <input class="ef-q-ayuda" data-ef-q="${i}|ayuda" maxlength="240" value="${esc(p.ayuda)}" placeholder="Aclaración debajo (opcional)">
      ${p.opciones ? `<div class="ef-q-ops">${p.opciones.length ? p.opciones.map((o, k) => `<span><b>${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[k] || '·'}</b>${esc(o)}</span>`).join('') : '<em>Este campo de GHL no tiene opciones: añádelas en GHL (Ajustes → Campos personalizados).</em>'}</div>` : ''}
      ${p.tipo === 'numero' ? `<div class="ef-q-rango"><label>Mínimo <input type="number" data-ef-q="${i}|min" value="${p.min ?? ''}"></label><label>Máximo <input type="number" data-ef-q="${i}|max" value="${p.max ?? ''}"></label></div>` : ''}
      <label class="ef-chk"><input type="checkbox" data-ef-q="${i}|obligatoria"${p.obligatoria ? ' checked' : ''}> Obligatoria</label>
    </article>`;
  }

  function diseno() {
    const f = st.form; const m = st.datos.marca || {};
    const libresL = libres();
    const sw = [m.color1, m.color2, m.color3].filter((c) => /^#[0-9a-f]{6}$/i.test(c || ''));
    return `<div class="ef-dis">
      <div class="ef-ed">
        <section class="ef-sec"><h4>👋 Pantalla de inicio</h4>
          <label class="field"><span>Título</span><input data-ef-f="titulo" maxlength="120" value="${esc(f.titulo)}"></label>
          <label class="field"><span>Texto</span><textarea data-ef-f="intro" rows="3" maxlength="500">${esc(f.intro)}</textarea></label>
          <div class="ef-2"><label class="field"><span>Botón</span><input data-ef-f="boton" maxlength="40" value="${esc(f.boton)}"></label><label class="field"><span>Cuánto se tarda</span><input data-ef-f="duracion" maxlength="30" value="${esc(f.duracion)}"></label></div>
        </section>
        <section class="ef-sec"><h4>💬 Preguntas <span class="st-chip">${f.preguntas.length} / ${MAX_PREGUNTAS}</span></h4>
          <p class="muted small">Cada pregunta es un campo personalizado de GHL: la respuesta se guarda ahí. Las opciones salen del campo.</p>
          <div class="ef-qs">${f.preguntas.map(tarjetaPregunta).join('') || '<p class="muted">Sin preguntas todavía.</p>'}</div>
          ${f.preguntas.length < MAX_PREGUNTAS ? `<label class="ef-add"><span>＋ Añadir pregunta</span><select data-ef="anadir"><option value="">Elige un campo de GHL…</option>${libresL.map((c) => `<option value="${esc(c.id)}">${TIPOS[tipoDeCampo(c.tipo)]?.ico || ''} ${esc(c.name)}</option>`).join('')}</select></label>` : ''}
        </section>
        <section class="ef-sec"><h4>🎉 Al terminar</h4>
          <label class="field"><span>Título</span><input data-ef-f="graciasTitulo" maxlength="120" value="${esc(f.graciasTitulo)}"></label>
          <label class="field"><span>Texto</span><textarea data-ef-f="graciasTexto" rows="2" maxlength="500">${esc(f.graciasTexto)}</textarea></label>
          <label class="field"><span>Llevarla después a… <small>(opcional, https)</small></span><input data-ef-f="redirigir" maxlength="1000" value="${esc(f.redirigir)}" placeholder="https://… (p. ej. la página de gracias o del grupo de WhatsApp)"></label>
          <label class="field"><span>Etiqueta extra en GHL <small>(opcional; la de encuesta del lanzamiento se pone siempre)</small></span><input data-ef-f="etiquetaExtra" maxlength="80" value="${esc(f.etiquetaExtra)}" placeholder="p. ej. encuesta-alquimia"></label>
        </section>
        <section class="ef-sec"><h4>🎨 Aspecto</h4>
          <div class="ef-estilos">${ESTILOS.map(([id, l]) => `<button type="button" class="ef-estilo${f.estilo === id ? ' on' : ''}" data-ef-estilo="${id}"><span class="ef-estilo-ico" aria-hidden="true">${id === 'tarjetas' ? '▭▭▭' : '☰'}</span>${esc(l)}</button>`).join('')}</div>
          <div class="ef-colores">
            <label><span>Color principal</span><span class="ef-col"><input type="color" data-ef-col="color1" value="${esc(f.color1 || tema().c1)}"><code>${esc(f.color1 || 'el de la marca')}</code></span></label>
            <label><span>Color secundario</span><span class="ef-col"><input type="color" data-ef-col="color2" value="${esc(f.color2 || tema().c2)}"><code>${esc(f.color2 || 'el de la marca')}</code></span></label>
            ${f.color1 || f.color2 ? '<button type="button" class="btn ghost small" data-ef="colores-marca">↺ Usar los de la marca</button>' : ''}
          </div>
          ${sw.length ? `<p class="muted small ef-sw-marca">Colores de tu marca: ${sw.map((c) => `<i style="background:${c}" title="${c}"></i>`).join('')}</p>` : '<p class="muted small">Pon los colores y el logo de la marca en <strong>Equipo → Marca</strong> y el formulario los usará solo.</p>'}
          <label class="ef-chk"><input type="checkbox" data-ef-f="oscuro"${f.oscuro ? ' checked' : ''}> Fondo oscuro</label>
        </section>
      </div>
      <aside class="ef-prev">
        <div class="ef-prev-cab"><strong>Vista previa</strong><span class="ef-disp">${[['movil', 'Móvil'], ['escritorio', 'Ordenador']].map(([id, l]) => `<button type="button" class="${st.disp === id ? 'on' : ''}" data-ef-disp="${id}">${l}</button>`).join('')}</span><button type="button" class="btn ghost small" data-ef="reiniciar">↺ Desde el principio</button></div>
        <div class="ef-marco ${st.disp}"><div id="ef-previa"></div></div>
        <p class="muted small">Así la verá la lead. Pulsa y responde: la vista previa no envía nada.</p>
      </aside>
    </div>`;
  }

  function respuestas() {
    const r = st.datos.resumen; const t = tema();
    if (!r.total) return `<div class="ef-vacio"><span>📭</span><h4>Aún no hay respuestas</h4><p class="muted">Cuando las leads rellenen la encuesta, aquí verás cómo responden, pregunta a pregunta.</p></div>`;
    return `<div class="ef-res" style="--c1:${t.c1};--c2:${t.c2}">
      ${r.preguntas.map((q, i) => `<section class="ef-rq"><div class="ef-rq-cab"><span class="ef-q-n">${i + 1}</span><h4>${esc(q.texto)}</h4><span class="muted small">${q.n} respuestas</span></div>
        ${q.opciones ? `<div class="ef-barras">${q.opciones.map((o, k) => `<div class="ef-barra${k === 0 && o.n ? ' top' : ''}"><span class="ef-barra-t">${esc(o.o)}</span><span class="ef-barra-p"><i style="width:${o.pct}%"></i></span><b>${o.pct}%</b><small>${o.n}</small></div>`).join('')}</div>`
          : q.tipo === 'numero' ? `<div class="ef-num"><div><small>Media</small><b>${q.media ?? '–'}</b></div><div><small>Mínimo</small><b>${q.min ?? '–'}</b></div><div><small>Máximo</small><b>${q.max ?? '–'}</b></div></div>`
          : `<ul class="ef-citas">${q.ultimas.map((x) => `<li>«${esc(x)}»</li>`).join('') || '<li class="muted">Sin respuestas de texto.</li>'}</ul>`}
      </section>`).join('')}
      <section class="ef-rq ef-recientes"><div class="ef-rq-cab"><h4>🕒 Las últimas</h4></div><ul>${st.datos.recientes.map((x) => `<li><span class="ef-av" style="--h:${[...(x.nombre || '?')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0)}">${esc((x.nombre || '?')[0].toUpperCase())}</span><span>${esc(x.nombre || 'Alguien')}</span><small class="muted">${hace(x.at)}</small></li>`).join('')}</ul>
        ${irALeadsEncuesta ? '<button type="button" class="btn small" data-ef="leads">Ver quién la ha rellenado en Leads → Encuesta</button>' : ''}</section>
    </div>`;
  }

  function publicar() {
    const { code, cliente } = ctx();
    const origin = location.origin;
    const cod = codigoInsertar(origin, code, cliente);
    const enl = enlaceDirecto(origin, code, cliente);
    const tag = st.datos.encuestaTag;
    return `<div class="ef-pub">
      ${!st.form.activo ? '<p class="ef-aviso">⏸️ La encuesta está en <strong>borrador</strong>: actívala arriba para que la vean las leads.</p>' : ''}
      ${!tag ? '<p class="ef-aviso">🏷️ Este lanzamiento no tiene <strong>etiqueta de encuesta</strong> (Configuración del lanzamiento → Captación). Sin ella, las respuestas se guardan en GHL pero Leads no sabrá quién la ha rellenado.</p>' : `<p class="muted small">Al responder, se pone la etiqueta <code>${esc(tag)}</code>${st.form.etiquetaExtra ? ` y <code>${esc(st.form.etiquetaExtra)}</code>` : ''}.</p>`}
      <div class="ef-pub-grid">
        <article class="ef-pub-c"><span class="ef-pub-n">1</span><h4>En una página de GHL</h4><p class="muted small">En la página de la encuesta (o en la de gracias), añade un elemento <strong>Código personalizado</strong> y pega esto. Reconoce a la lead si llega con <code>?contact_id=</code> o si ya pasó por tus páginas con el código de AlquimIA.</p>
          <pre class="snippet">${esc(cod)}</pre><button type="button" class="btn primary" data-ef-copiar="cod">📋 Copiar el código</button></article>
        <article class="ef-pub-c"><span class="ef-pub-n">2</span><h4>O con un enlace</h4><p class="muted small">Para el botón de un email o WhatsApp, o para que GHL la lleve aquí tras registrarse. <code>{{contact.id}}</code> la identifica sin pedir el email.</p>
          <pre class="snippet">${esc(enl)}</pre><p><button type="button" class="btn" data-ef-copiar="enl">🔗 Copiar el enlace</button> <a class="btn ghost" href="${esc(enl.replace('&cid={{contact.id}}', ''))}" target="_blank" rel="noopener">Abrir ↗</a></p></article>
      </div>
      <p class="muted small">Si quien entra no viene identificada, al final se le pide el email (con la verificación anti-bots, si está configurada). A quien ya existe en GHL nunca se le cambia el nombre ni el móvil: solo los campos de la encuesta.</p>
    </div>`;
  }

  function pintarBarra() {
    const b = box?.querySelector('.ef-guardar');
    if (b) b.hidden = !st.sucio;
  }
  function pintar() {
    if (!box) return;
    if (st.cargando && !st.datos) { box.innerHTML = '<section class="card ef"><p class="muted">Cargando la encuesta…</p></section>'; return; }
    if (st.error) { box.innerHTML = `<section class="card ef"><p class="fb-error">⚠️ ${esc(st.error)}</p></section>`; return; }
    if (!st.datos) return;
    box.innerHTML = `<section class="ef">${cabecera()}<div class="ef-cuerpo">${st.pestana === 'respuestas' ? respuestas() : st.pestana === 'publicar' ? publicar() : diseno()}</div>
      ${puedeConfig() ? `<div class="ef-guardar"${st.sucio ? '' : ' hidden'}><span>Tienes cambios sin guardar</span><button type="button" class="btn ghost small" data-ef="descartar">Descartar</button><button type="button" class="btn primary" data-ef="guardar"${st.guardando ? ' disabled' : ''}>${st.guardando ? 'Guardando…' : '💾 Guardar'}</button></div>` : ''}</section>`;
    if (st.pestana === 'diseno') previa();
  }

  async function guardar() {
    st.guardando = true; pintar();
    try {
      const r = await api('/api/encuesta-form', { method: 'POST', body: { op: 'guardar', l: st.code, form: st.form } });
      st.form = structuredClone(r.form); st.datos.form = r.form; st.sucio = false;
      notice(st.form.activo ? 'Encuesta guardada ✓ · ya está activa' : 'Encuesta guardada ✓ (en borrador)');
    } catch (e) { notice(e.message, true); }
    st.guardando = false; pintar();
  }

  function enlazar() {
    box.addEventListener('click', async (e) => {
      const t = e.target.closest('[data-ef],[data-ef-tab],[data-ef-mover],[data-ef-quitar],[data-ef-estilo],[data-ef-disp],[data-ef-copiar]');
      if (!t || t.tagName === 'SELECT') return;
      if (t.dataset.efTab) { st.pestana = t.dataset.efTab; pintar(); return; }
      if (t.dataset.efDisp) { st.disp = t.dataset.efDisp; pintar(); return; }
      if (t.dataset.efEstilo) { cambiar((f) => { f.estilo = t.dataset.efEstilo; }); return; }
      if (t.dataset.efMover) { const [i, d] = t.dataset.efMover.split('|').map(Number); cambiar((f) => { const [q] = f.preguntas.splice(i, 1); f.preguntas.splice(i + d, 0, q); }); return; }
      if (t.dataset.efQuitar) { cambiar((f) => { f.preguntas.splice(Number(t.dataset.efQuitar), 1); }); return; }
      if (t.dataset.efCopiar) {
        const { code, cliente } = ctx();
        const v = t.dataset.efCopiar === 'cod' ? codigoInsertar(location.origin, code, cliente) : enlaceDirecto(location.origin, code, cliente);
        try { await navigator.clipboard.writeText(v); notice('Copiado ✓'); } catch { window.prompt('Copia esto:', v); }
        return;
      }
      const a = t.dataset.ef;
      if (a === 'guardar') return guardar();
      if (a === 'descartar') { st.form = structuredClone(st.datos.form); st.sucio = false; pintar(); return; }
      if (a === 'reiniciar') { vista?.reiniciar(); return; }
      if (a === 'colores-marca') { cambiar((f) => { f.color1 = ''; f.color2 = ''; }); return; }
      if (a === 'leads') { irALeadsEncuesta?.(); }
    });
    box.addEventListener('change', (e) => {
      const el = e.target;
      if (el.dataset.ef === 'activo') { cambiar((f) => { f.activo = el.checked; }); return; }
      if (el.dataset.ef === 'anadir' && el.value) {
        const c = st.datos.campos.find((x) => x.id === el.value);
        if (c) cambiar((f) => { f.preguntas.push({ id: c.id, texto: c.name, campo: c.name, tipo: '', obligatoria: true }); f.preguntas = sanitizeForm(f, st.datos.campos).preguntas; });
        return;
      }
      if (el.dataset.efCol) { cambiar((f) => { f[el.dataset.efCol] = el.value; }); return; }
      if (el.dataset.efF === 'oscuro') { cambiar((f) => { f.oscuro = el.checked; }); return; }
      if (el.dataset.efQ?.endsWith('|obligatoria')) { const i = Number(el.dataset.efQ.split('|')[0]); cambiar((f) => { f.preguntas[i].obligatoria = el.checked; }, { repintar: false }); }
    });
    box.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset.efF && el.dataset.efF !== 'oscuro') { cambiar((f) => { f[el.dataset.efF] = el.value; }, { repintar: false }); return; }
      if (el.dataset.efQ && !el.dataset.efQ.endsWith('|obligatoria')) {
        const [i, k] = el.dataset.efQ.split('|');
        cambiar((f) => { f.preguntas[Number(i)][k] = k === 'min' || k === 'max' ? (el.value === '' ? null : Number(el.value)) : el.value; }, { repintar: false });
      }
    });
  }

  return {
    abrir(el) {
      if (!el) return;
      if (box !== el) { box = el; enlazar(); }
      if (st.sucio && st.code === ctx().code) { pintar(); return; }
      cargar();
    },
  };
}
