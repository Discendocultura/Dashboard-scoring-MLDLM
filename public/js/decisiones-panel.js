// ⚖️ Decisiones (menú de la izquierda, debajo de Operativa): la línea de tiempo de las decisiones del cliente, cada una
// con su impacto medido (antes → después y su veredicto), un resumen arriba, filtros y el formulario para anotarlas.
// Ver public/js/decisiones.js (lo común) y handlers/decisiones.js.
import { TIPOS, ESTADOS, METRICAS, metrica, resumen, formatoValor, periodos, sanitizeDecision } from './decisiones.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = (d) => { const [a, m, dd] = d.split('-').map(Number); return `${dd} de ${MESES[m - 1]} de ${a}`; };
const hoyMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

export function montarDecisiones({ api, esc, notice, ctx }) {
  // ctx(): { cliente: nombre, embudos: [{ id, nombre, tipo }], lanzamientos: [{ code, name, embudo }] }
  const st = { lista: null, impactos: {}, filtro: { estado: '', embudo: '', tipo: '' }, editando: null, cargando: false, error: '' };
  let box = null;

  async function cargar() {
    st.cargando = true; st.error = ''; pintar();
    try { st.lista = (await api('/api/decisiones')).decisiones || []; } catch (e) { st.error = e.message; }
    st.cargando = false;
    pintar();
    medirVisibles();
  }
  // El impacto de cada decisión visible, de tres en tres (cada una puede consultar Meta).
  async function medirVisibles() {
    const pend = filtradas().filter((d) => !st.impactos[d.id]).slice(0, 40);
    const cola = [...pend];
    const trabajador = async () => {
      while (cola.length) {
        const d = cola.shift();
        try { st.impactos[d.id] = (await api(`/api/decisiones?impacto=${encodeURIComponent(d.id)}`)).impacto; } catch { st.impactos[d.id] = { error: true }; }
        const el = box?.querySelector(`[data-dc-imp="${d.id}"]`);
        if (el) el.outerHTML = impactoHtml(d);
      }
    };
    await Promise.all([trabajador(), trabajador(), trabajador()]);
  }

  const filtradas = () => (st.lista || []).filter((d) => (!st.filtro.estado || d.estado === st.filtro.estado) && (!st.filtro.embudo || d.embudo === st.filtro.embudo) && (!st.filtro.tipo || d.tipo === st.filtro.tipo));
  const nombreEmbudo = (id) => (id ? ctx().embudos.find((e) => e.id === id)?.nombre || id : 'Todo el cliente');
  const tipo = (id) => TIPOS.find((t) => t.id === id) || TIPOS.at(-1);
  const estado = (id) => ESTADOS.find((e) => e.id === id) || ESTADOS[0];

  function impactoHtml(d) {
    const m = metrica(d.metrica);
    const imp = st.impactos[d.id];
    const nombre = m.id === 'manual' ? d.manual?.nombre || 'Número' : m.label;
    if (!imp) return `<div class="dc-imp cargando" data-dc-imp="${esc(d.id)}"><span class="dc-imp-m">${esc(nombre)}</span><span class="dc-spin" aria-hidden="true"></span><span class="muted small">Midiendo el impacto…</span></div>`;
    if (imp.error) return `<div class="dc-imp" data-dc-imp="${esc(d.id)}"><span class="dc-imp-m">${esc(nombre)}</span><span class="muted small">No se ha podido medir ahora.</span></div>`;
    const v = imp.veredicto || {};
    const p = imp.periodos || periodos(d.fecha, d.ventana, hoyMadrid());
    const fmt = (x) => (m.id === 'manual' ? (x == null ? '–' : Number(x).toLocaleString('es-ES')) : formatoValor(m.id, x));
    const max = Math.max(Math.abs(imp.antes || 0), Math.abs(imp.despues || 0)) || 1;
    const progreso = p.estado === 'midiendo' ? `<div class="dc-prog" title="Días medidos desde la decisión"><i style="width:${Math.round((p.despues.dias / d.ventana) * 100)}%"></i><span>Midiendo · día ${p.despues.dias} de ${d.ventana}</span></div>` : '';
    return `<div class="dc-imp ${esc(v.id || '')}" data-dc-imp="${esc(d.id)}">
      <div class="dc-imp-cab"><span class="dc-imp-m">${esc(nombre)}${m.tipo === 'dia' ? ' <small>(media por día)</small>' : ''}</span><span class="dc-ver ${esc(v.id || '')}">${esc(v.ico || '')} ${esc(v.label || '')}${v.pctTxt && v.id !== 'futura' ? ` · ${esc(v.pctTxt)}` : ''}</span></div>
      ${imp.antes != null || imp.despues != null ? `<div class="dc-barras">
        <div><small>Antes${m.id === 'manual' ? '' : ` · ${p.antes.dias} días`}</small><span class="dc-barra antes"><i style="width:${Math.round((Math.abs(imp.antes || 0) / max) * 100)}%"></i></span><b>${esc(fmt(imp.antes))}</b></div>
        <div><small>Después${m.id === 'manual' ? '' : ` · ${p.despues.dias} días`}</small><span class="dc-barra despues"><i style="width:${Math.round((Math.abs(imp.despues || 0) / max) * 100)}%"></i></span><b>${esc(fmt(imp.despues))}</b></div>
      </div>` : ''}
      ${progreso}
      ${imp.nota ? `<p class="muted small">${esc(imp.nota)}</p>` : ''}
      ${v.id === 'poca' ? `<p class="muted small">Muestra pequeña (${esc(String(imp.muestraAntes ?? '–'))} → ${esc(String(imp.muestraDespues ?? '–'))} ${esc(m.base)}): espera a que haya más datos antes de decidir.</p>` : ''}
    </div>`;
  }

  function tarjeta(d) {
    const t = tipo(d.tipo);
    const e = estado(d.estado);
    return `<article class="dcs-card" style="--tc:${t.color}" data-dc="${esc(d.id)}">
      <span class="dc-punto" aria-hidden="true">${t.ico}</span>
      <div class="dc-card-cab">
        <span class="dcs-chip tipo">${t.ico} ${esc(t.label)}</span>
        <span class="dcs-chip">${esc(nombreEmbudo(d.embudo))}${d.code ? ` · ${esc(ctx().lanzamientos.find((l) => l.code === d.code)?.name || d.code)}` : ''}</span>
        <span class="dc-fecha">${esc(fechaLarga(d.fecha))}</span>
        <span class="dc-estado ${esc(d.estado)}">${e.ico} ${esc(e.label)}</span>
      </div>
      <h4>${esc(d.titulo)}</h4>
      ${d.porque ? `<p class="dc-porque"><b>Por qué:</b> ${esc(d.porque)}</p>` : ''}
      ${d.esperado ? `<p class="dc-esperado">🎯 Se espera: <b>${esc(d.esperado)}</b></p>` : ''}
      ${impactoHtml(d)}
      ${d.aprendizaje ? `<p class="dc-aprend">💡 <b>Aprendido:</b> ${esc(d.aprendizaje)}</p>` : ''}
      <div class="dc-acc">
        <div class="dc-estados" role="group" aria-label="Estado">${ESTADOS.map((x) => `<button type="button" class="${x.id === d.estado ? 'on' : ''}" data-dc-estado="${esc(d.id)}|${x.id}" title="${esc(x.label)}">${x.ico}<span>${esc(x.label)}</span></button>`).join('')}</div>
        <span class="dc-acc-der">${d.origen === 'claude' ? '<span class="dcs-chip claude">Anotada por Claude</span>' : d.por ? `<span class="muted small">${esc(d.por)}</span>` : ''}<button type="button" class="btn ghost small" data-dc-editar="${esc(d.id)}">✏️ Editar</button><button type="button" class="btn ghost small" data-dc-borrar="${esc(d.id)}" aria-label="Borrar">🗑️</button></span>
      </div>
    </article>`;
  }

  function formulario(d) {
    const c = ctx();
    const lanz = c.lanzamientos.filter((l) => l.embudo === d.embudo);
    const m = metrica(d.metrica);
    return `<form class="card dc-form" data-dc-form>
      <h3>${st.lista?.some((x) => x.id === d.id) ? '✏️ Editar la decisión' : '＋ Nueva decisión'}</h3>
      <label class="field dc-ancho"><span>¿Qué se decide?</span><input name="titulo" maxlength="200" required value="${esc(d.titulo === 'Decisión sin título' ? '' : d.titulo)}" placeholder="Ej.: Subir el precio del VIP de 27 € a 47 €"></label>
      <label class="field dc-ancho"><span>¿Por qué? (el dato o la idea de la que sale)</span><textarea name="porque" rows="2" maxlength="1500" placeholder="Ej.: el 40 % de los VIP compra el programa; con más precio filtramos mejor">${esc(d.porque)}</textarea></label>
      <div class="field dc-ancho"><span>Tipo</span><div class="dc-tipos">${TIPOS.map((t) => `<label class="dc-tipo" style="--tc:${t.color}"><input type="radio" name="tipo" value="${t.id}"${t.id === d.tipo ? ' checked' : ''}><span>${t.ico} ${esc(t.label)}</span></label>`).join('')}</div></div>
      <label class="field"><span>¿Dónde?</span><select name="embudo"><option value="">Todo el cliente</option>${c.embudos.map((e) => `<option value="${esc(e.id)}"${e.id === d.embudo ? ' selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></label>
      ${lanz.length ? `<label class="field"><span>Lanzamiento (opcional)</span><select name="code"><option value="">—</option>${lanz.map((l) => `<option value="${esc(l.code)}"${l.code === d.code ? ' selected' : ''}>${esc(l.name || l.code)}</option>`).join('')}</select></label>` : '<input type="hidden" name="code" value="">'}
      <label class="field"><span>¿Qué número debería mover?</span><select name="metrica">${METRICAS.map((x) => `<option value="${x.id}"${x.id === d.metrica ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>
      <label class="field"><span>¿Cuánto esperas?</span><input name="esperado" maxlength="80" value="${esc(d.esperado)}" placeholder="Ej.: −20 % · de 4 € a 3 €"></label>
      <label class="field"><span>¿Desde qué día?</span><input type="date" name="fecha" value="${esc(d.fecha)}"></label>
      <label class="field"><span>Días para medir (antes y después)</span><input type="number" name="ventana" min="3" max="60" value="${d.ventana}"></label>
      ${m.id === 'manual' ? `<div class="dc-manual dc-ancho"><label class="field"><span>¿Qué número?</span><input name="m_nombre" maxlength="60" value="${esc(d.manual?.nombre || '')}" placeholder="Ej.: % de asistencia al directo"></label>
        <label class="field"><span>Antes</span><input name="m_antes" inputmode="decimal" value="${d.manual?.antes ?? ''}"></label><label class="field"><span>Después</span><input name="m_despues" inputmode="decimal" value="${d.manual?.despues ?? ''}"></label>
        <label class="field"><span>Es mejor que…</span><select name="m_mejor"><option value="sube"${d.manual?.mejor !== 'baja' ? ' selected' : ''}>suba</option><option value="baja"${d.manual?.mejor === 'baja' ? ' selected' : ''}>baje</option></select></label></div>` : `<p class="muted small dc-ancho">AlquimIA lo medirá sola: ${esc(m.label)} en los ${d.ventana} días de antes frente a los ${d.ventana} de después${m.fuente === 'ventas' ? ' (ventas de todo el cliente)' : m.fuente === 'meta' ? ' (campañas de Meta del embudo)' : ' (páginas del embudo)'}.</p>`}
      <label class="field dc-ancho"><span>¿Qué hemos aprendido? (al cerrarla)</span><textarea name="aprendizaje" rows="2" maxlength="1500">${esc(d.aprendizaje)}</textarea></label>
      <div class="dc-form-acc dc-ancho"><button type="button" class="btn ghost" data-dc="cancelar">Cancelar</button><button type="submit" class="btn primary">💾 Guardar la decisión</button></div>
    </form>`;
  }

  function pintar() {
    if (!box) return;
    const c = ctx();
    const r = resumen(st.lista || []);
    const lista = filtradas();
    // Agrupadas por mes, de la más reciente a la más antigua.
    const grupos = [];
    for (const d of lista) {
      const mes = d.fecha.slice(0, 7);
      const g = grupos.at(-1);
      if (g?.mes === mes) g.ds.push(d); else grupos.push({ mes, ds: [d] });
    }
    const chip = (k, v, label, n) => `<button type="button" class="dc-fil${st.filtro[k] === v ? ' on' : ''}" data-dc-fil="${k}|${v}">${label}${n != null ? ` <b>${n}</b>` : ''}</button>`;
    box.innerHTML = `<section class="dc">
      <header class="dc-hero">
        <div class="dc-hero-top"><div><span class="dc-eyebrow">⚖️ Decisiones</span><h3>Lo que decidimos en <em>${esc(c.cliente)}</em> y qué pasó después</h3>
          <p>Anota cada decisión con el número que debería mover: AlquimIA compara solo los días de antes con los de después y te dice si funcionó.</p></div>
          <button type="button" class="btn primary dc-nueva" data-dc="nueva">＋ Nueva decisión</button></div>
        <div class="dc-stats">
          <div><small>Decisiones</small><b>${r.total}</b></div>
          <div><small>🧪 Probando</small><b>${r.probando}</b></div>
          <div><small>✅ Funcionan</small><b>${r.funciona}</b></div>
          <div><small>❌ No funcionan</small><b>${r.noFunciona}</b></div>
          <div class="dc-anillo-c"><span class="dc-anillo" style="--p:${r.acierto ?? 0}"><b>${r.acierto != null ? `${r.acierto}%` : '–'}</b></span><small>de acierto<br>(de las ya cerradas)</small></div>
        </div>
      </header>
      <div class="dc-cuerpo">
        ${st.editando ? formulario(st.editando) : ''}
        ${st.error ? `<p class="fb-error">⚠️ ${esc(st.error)}</p>` : ''}
        ${!st.lista && st.cargando ? '<p class="muted">Cargando las decisiones…</p>' : ''}
        ${st.lista ? `<div class="dc-filtros">
          <div class="dc-fils">${chip('estado', '', 'Todas', r.total)}${ESTADOS.map((e) => chip('estado', e.id, `${e.ico} ${e.label}`, (st.lista || []).filter((d) => d.estado === e.id).length)).join('')}</div>
          <div class="dc-sels"><select data-dc-sel="embudo" aria-label="Embudo"><option value="">Todos los embudos</option>${c.embudos.map((e) => `<option value="${esc(e.id)}"${st.filtro.embudo === e.id ? ' selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select>
            <select data-dc-sel="tipo" aria-label="Tipo"><option value="">Todos los tipos</option>${TIPOS.map((t) => `<option value="${t.id}"${st.filtro.tipo === t.id ? ' selected' : ''}>${t.ico} ${esc(t.label)}</option>`).join('')}</select></div>
        </div>
        ${!lista.length ? `<div class="dcs-vacio"><span aria-hidden="true">⚖️</span><h4>${st.lista.length ? 'Ninguna decisión con estos filtros' : 'Aún no hay decisiones'}</h4><p class="muted">${st.lista.length ? 'Cambia los filtros para ver otras.' : 'Anota la primera: qué decidís, por qué y qué número debería mover. Claude también puede anotarlas cuando le apruebas una propuesta.'}</p>${st.lista.length ? '' : '<button type="button" class="btn primary" data-dc="nueva">＋ Nueva decisión</button>'}</div>`
          : `<div class="dc-linea">${grupos.map((g) => `<div class="dc-mes"><h4 class="dc-mes-t">${esc(MESES[Number(g.mes.slice(5)) - 1])} ${g.mes.slice(0, 4)}</h4>${g.ds.map(tarjeta).join('')}</div>`).join('')}</div>`}` : ''}
      </div>
    </section>`;
  }

  async function guardar(form) {
    const f = new FormData(form);
    const g = (k) => String(f.get(k) ?? '');
    const d = { ...st.editando, titulo: g('titulo'), porque: g('porque'), tipo: g('tipo'), embudo: g('embudo'), code: g('code'), metrica: g('metrica'), esperado: g('esperado'), fecha: g('fecha'), ventana: g('ventana'), aprendizaje: g('aprendizaje'),
      ...(g('metrica') === 'manual' ? { manual: { nombre: g('m_nombre'), antes: g('m_antes'), despues: g('m_despues'), mejor: g('m_mejor') } } : {}) };
    if (!d.titulo.trim()) { notice('Escribe qué se decide.', true); return; }
    try {
      const r = await api('/api/decisiones', { method: 'POST', body: { op: 'guardar', decision: d } });
      st.lista = [...(st.lista || []).filter((x) => x.id !== r.decision.id), r.decision].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado - a.creado);
      delete st.impactos[r.decision.id];
      st.editando = null;
      notice('Decisión guardada ✓ · AlquimIA medirá su impacto');
      pintar(); medirVisibles();
    } catch (e) { notice(e.message, true); }
  }

  function enlazar() {
    box.addEventListener('click', async (e) => {
      const t = e.target.closest('[data-dc],[data-dc-fil],[data-dc-estado],[data-dc-editar],[data-dc-borrar]');
      if (!t) return;
      if (t.dataset.dc === 'nueva') { st.editando = sanitizeDecision({ metrica: 'cpl', tipo: 'anuncios', embudo: st.filtro.embudo }, { hoy: hoyMadrid() }); pintar(); box.querySelector('[name=titulo]')?.focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      if (t.dataset.dc === 'cancelar') { st.editando = null; pintar(); return; }
      if (t.dataset.dcFil) { const [k, v] = t.dataset.dcFil.split('|'); st.filtro[k] = v; pintar(); medirVisibles(); return; }
      if (t.dataset.dcEditar) { st.editando = { ...st.lista.find((x) => x.id === t.dataset.dcEditar) }; pintar(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      if (t.dataset.dcBorrar) {
        if (!window.confirm('¿Borrar esta decisión?')) return;
        try { await api('/api/decisiones', { method: 'POST', body: { op: 'borrar', id: t.dataset.dcBorrar } }); st.lista = st.lista.filter((x) => x.id !== t.dataset.dcBorrar); pintar(); } catch (err) { notice(err.message, true); }
        return;
      }
      if (t.dataset.dcEstado) {
        const [id, est] = t.dataset.dcEstado.split('|');
        const d = st.lista.find((x) => x.id === id);
        if (!d || d.estado === est) return;
        try {
          const r = await api('/api/decisiones', { method: 'POST', body: { op: 'guardar', decision: { ...d, estado: est } } });
          Object.assign(d, r.decision); pintar();
          if (est === 'funciona' || est === 'no-funciona') notice(`Marcada como «${est === 'funciona' ? 'Funciona' : 'No funciona'}». Si quieres, anota lo aprendido en «Editar».`);
        } catch (err) { notice(err.message, true); }
      }
    });
    box.addEventListener('change', (e) => {
      const sel = e.target.dataset.dcSel;
      if (sel) { st.filtro[sel] = e.target.value; pintar(); medirVisibles(); return; }
      const form = e.target.closest('[data-dc-form]');
      // Cambiar el embudo (sus lanzamientos) o la métrica (números a mano) repinta el formulario con lo escrito.
      if (form && ['embudo', 'metrica'].includes(e.target.name)) {
        const f = new FormData(form);
        Object.assign(st.editando, Object.fromEntries([...f.entries()].filter(([k]) => !k.startsWith('m_'))));
        if (e.target.name === 'embudo') st.editando.code = '';
        pintar();
      }
    });
    box.addEventListener('submit', (e) => { const form = e.target.closest('[data-dc-form]'); if (form) { e.preventDefault(); guardar(form); } });
  }

  return {
    abrir(el) {
      if (!el) return;
      if (box !== el) { box = el; enlazar(); }
      st.impactos = {};
      cargar();
    },
  };
}
