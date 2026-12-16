// Navegación de un embudo: en vez de pestañas, subpestañas y apartados, 6 secciones con nombres de andar por casa,
// cada una con su color y su icono, y dentro sus páginas, todas a un clic (en el menú de la izquierda; en el móvil,
// abajo). Cada página es una vista de siempre (VIEWS de app.js): aquí solo se ordenan y se les pone nombre.

export const SECCIONES = [
  { id: 'resultados', label: 'Resultados', ico: 'trend', color: '#2563eb', desc: 'Cómo va: cifras, visitas de las páginas y el directo' },
  { id: 'personas', label: 'Leads', ico: 'users', color: '#16a34a', desc: 'Tus leads y a quién escribir o llamar hoy' },
  { id: 'anuncios', label: 'Anuncios', ico: 'megaphone', color: '#ea580c', desc: 'Cómo van en Meta y cuáles traen ventas' },
  { id: 'crear', label: 'Crear con IA', ico: 'rocket', color: '#db2777', desc: 'Páginas, emails, anuncios, encuesta y mensajes con IA' },
  { id: 'organizar', label: 'Organizar', ico: 'calendar', color: '#0d9488', desc: 'Planificador, calendario, tareas y carrito' },
  { id: 'entender', label: 'Análisis', ico: 'claude', color: '#7c3aed', desc: 'Quién compra, comparar y analizar con Claude' },
];

// Cada vista: su sección, su nombre en el menú, su icono y una frase de qué es.
export const PAGINAS = {
  metricas: { sec: 'resultados', label: 'Cifras', ico: 'trend', desc: 'Registros, ventas, facturación, ROAS y el embudo de conversión' },
  vmetricas: { sec: 'resultados', label: 'Cifras', ico: 'trend', desc: 'Registros, ventas, facturación y ROAS de la VSL' },
  dmetricas: { sec: 'resultados', label: 'Cifras', ico: 'trend', desc: 'Ventas, ticket medio, CPA y ROAS' },
  meteoricos: { sec: 'resultados', label: 'Meteóricos', ico: 'zap', desc: 'Las ofertas relámpago y sus ventas' },
  moferta: { sec: 'resultados', label: 'La oferta', ico: 'gift', desc: 'La oferta del meteórico, su página y su cuenta atrás' },
  xofertas: { sec: 'resultados', label: 'Ofertas', ico: 'gift', desc: 'Qué ofrecer a cada alumno' },
  visitas: { sec: 'resultados', label: 'Visitas', ico: 'globe', desc: 'Visitantes de cada página, el recorrido y el mapa de calor' },
  endirecto: { sec: 'resultados', label: 'En directo', ico: 'live', desc: 'El webinar en directo, minuto a minuto' },
  leads: { sec: 'personas', label: 'Todos los leads', ico: 'users', desc: 'Cada persona registrada con su temperatura' },
  vleads: { sec: 'personas', label: 'Todos los leads', ico: 'users', desc: 'Cada persona registrada en la VSL' },
  dclientes: { sec: 'personas', label: 'Compradoras', ico: 'cart', desc: 'Quién ha comprado y qué' },
  xalumnos: { sec: 'personas', label: 'Alumnos', ico: 'users', desc: 'Tus alumnos y qué más pueden comprar' },
  hoy: { sec: 'personas', label: 'A quién escribir hoy', ico: 'sun2', desc: 'La lista del día, por prioridad' },
  dhoy: { sec: 'personas', label: 'A quién escribir hoy', ico: 'sun2', desc: 'La lista del día, por prioridad' },
  xhoy: { sec: 'personas', label: 'A quién llamar', ico: 'target', desc: 'Alumnos a los que ofrecer algo hoy' },
  llamadas: { sec: 'personas', label: 'Llamadas', ico: 'phone', desc: 'Las llamadas de valoración y sus resultados' },
  dpipeline: { sec: 'personas', label: 'Pipeline', ico: 'layout', desc: 'Las etapas del pipeline de GHL' },
  mensajes: { sec: 'personas', label: 'Mensajes de WhatsApp', ico: 'whatsapp', desc: 'Las plantillas y los mensajes 1:1' },
  labia: { sec: 'personas', label: 'LabIA', ico: 'whatsapp', desc: 'El setter con IA: su pipeline y a quién escribir' },
  publicidad: { sec: 'anuncios', label: 'Cómo van', ico: 'megaphone', desc: 'Campañas, conjuntos y anuncios de Meta con sus ventas reales' },
  avatar: { sec: 'anuncios', label: 'Los que venden', ico: 'crown', desc: 'Los anuncios que traen compradoras' },
  vanuncios: { sec: 'anuncios', label: 'Los que venden', ico: 'crown', desc: 'Los anuncios que traen compradoras' },
  danuncios: { sec: 'anuncios', label: 'Los que venden', ico: 'crown', desc: 'Los anuncios que traen compradoras' },
  utms: { sec: 'anuncios', label: 'UTMs', ico: 'target', desc: 'Qué lead trae cada anuncio' },
  montaje: { sec: 'crear', label: 'Montaje paso a paso', ico: 'rocket', desc: 'El lanzamiento fase a fase con Claude' },
  paginas: { sec: 'crear', label: 'Páginas', ico: 'layout', desc: 'Un prompt por página, con tu marca' },
  encuestaf: { sec: 'crear', label: 'Encuesta', ico: 'survey', desc: 'El formulario de la encuesta con tus colores' },
  emailsia: { sec: 'crear', label: 'Emails', ico: 'mail', desc: 'Toda la secuencia de emails' },
  imagenes: { sec: 'crear', label: 'Imágenes', ico: 'image', desc: 'Las imágenes de cada momento' },
  anuncios: { sec: 'crear', label: 'Anuncios', ico: 'megaphone', desc: 'Guiones, creatividades y la fábrica de variaciones' },
  grupowa: { sec: 'crear', label: 'Grupo de WhatsApp', ico: 'whatsapp', desc: 'Los mensajes del grupo, a SendFlow' },
  automatizaciones: { sec: 'crear', label: 'Automatizaciones', ico: 'gear', desc: 'Los workflows de GHL' },
  objetivos: { sec: 'organizar', label: 'Planificador', ico: 'target', desc: 'Objetivos, inversión y previsión' },
  calendario: { sec: 'organizar', label: 'Calendario', ico: 'calendar', desc: 'Las fechas de todo' },
  tareas: { sec: 'organizar', label: 'Tareas', ico: 'list', desc: 'Lo que tiene que hacer el equipo' },
  carrito: { sec: 'organizar', label: 'Carrito', ico: 'cart', desc: 'Cada día del carrito' },
  avatarc: { sec: 'entender', label: 'Quién compra', ico: 'survey', desc: 'El perfil del comprador' },
  comparar: { sec: 'entender', label: 'Comparar', ico: 'compare', desc: 'Frente a los anteriores' },
  rendimiento: { sec: 'entender', label: 'Equipo', ico: 'users', desc: 'Lo que hace cada persona del equipo' },
  claude: { sec: 'entender', label: 'Analizar con Claude', ico: 'claude', desc: 'El análisis fase a fase con mejoras' },
};
// Orden de las páginas dentro de cada sección.
const ORDEN = Object.keys(PAGINAS);

export const seccionDe = (vista) => PAGINAS[vista]?.sec || null;
export const infoSeccion = (id) => SECCIONES.find((s) => s.id === id) || null;

// Las secciones con las páginas que se pueden ver (en su orden): [{ ...seccion, paginas: [{ vista, ...info }] }].
export function arbol(permitidas = []) {
  const ok = new Set(permitidas);
  return SECCIONES.map((s) => ({ ...s, paginas: ORDEN.filter((v) => ok.has(v) && PAGINAS[v].sec === s.id).map((v) => ({ vista: v, ...PAGINAS[v] })) }))
    .filter((s) => s.paginas.length);
}

// Menú del embudo (en la barra de la izquierda): las secciones y, abierta, la de la página actual (o la que se abra).
//   o: { permitidas, actual, abierta, badges: { [vista]: texto }, icon(nombre), esc }
export function htmlArbol({ permitidas, actual, abierta, badges = {}, icon, esc }) {
  const secs = arbol(permitidas);
  const abiertaId = abierta || seccionDe(actual);
  return `<nav class="nv" aria-label="Secciones del embudo">${secs.map((s) => {
    const on = s.id === abiertaId;
    const tieneActual = s.paginas.some((p) => p.vista === actual);
    const aviso = s.paginas.map((p) => badges[p.vista]).filter(Boolean)[0];
    return `<div class="nv-sec${on ? ' abierta' : ''}${tieneActual ? ' actual' : ''}" style="--sc:${s.color}">
      <button type="button" class="nv-sec-cab" data-nv-sec="${s.id}" aria-expanded="${on}" title="${esc(s.desc)}">
        <span class="nv-sec-ico" aria-hidden="true">${icon(s.ico)}</span><span class="nv-sec-txt">${esc(s.label)}</span>${aviso && !on ? `<span class="nv-badge">${esc(aviso)}</span>` : ''}<span class="nv-flecha" aria-hidden="true"></span>
      </button>
      <div class="nv-pags"${on ? '' : ' hidden'}>${s.paginas.map((p) => `<button type="button" class="nv-pag${p.vista === actual ? ' on' : ''}" data-nv-vista="${p.vista}" title="${esc(p.desc)}"${p.vista === actual ? ' aria-current="page"' : ''}>
        <span class="nv-pag-ico" aria-hidden="true">${icon(p.ico)}</span><span class="nv-pag-txt">${esc(p.label)}</span>${badges[p.vista] ? `<span class="nv-badge">${esc(badges[p.vista])}</span>` : ''}</button>`).join('')}</div>
    </div>`;
  }).join('')}</nav>`;
}

// Cabecera de la página: la sección con su color, el nombre de la página y qué es.
export function htmlTitulo({ vista, icon, esc, embudo = '' }) {
  const p = PAGINAS[vista];
  const s = p && infoSeccion(p.sec);
  if (!p || !s) return '';
  return `<div class="nv-titulo" style="--sc:${s.color}">
    <span class="nv-titulo-ico" aria-hidden="true">${icon(p.ico)}</span>
    <div class="nv-titulo-txt"><span class="nv-titulo-sec">${esc(s.label)}${embudo ? ` · ${esc(embudo)}` : ''}</span><h2>${esc(p.label)}</h2><p>${esc(p.desc)}</p></div>
  </div>`;
}

// Móvil: la barra de abajo (hasta 4 secciones y «Todo») y el panel con las páginas como baldosas grandes.
export function htmlBarraMovil({ permitidas, actual, icon, esc }) {
  const secs = arbol(permitidas);
  const cur = seccionDe(actual);
  const vis = secs.slice(0, secs.length > 5 ? 4 : 5);
  const resto = secs.length > vis.length;
  return vis.map((s) => `<button type="button" class="nm-item${s.id === cur ? ' on' : ''}" data-nvm-sec="${s.id}" style="--sc:${s.color}"${s.id === cur ? ' aria-current="page"' : ''}>${icon(s.ico)}<span>${esc(s.label.replace(' con IA', ''))}</span></button>`).join('')
    + (resto ? `<button type="button" class="nm-item${vis.some((s) => s.id === cur) ? '' : ' on'}" data-nvm-todo aria-expanded="false"><span class="nm-mas-ico" aria-hidden="true">☰</span><span>Todo</span></button>` : '');
}
export function htmlPanelMovil({ permitidas, actual, solo = null, icon, esc }) {
  const secs = arbol(permitidas).filter((s) => !solo || s.id === solo);
  return `<p class="nm-mas-t">${solo ? esc(infoSeccion(solo)?.label || '') : 'Todo el embudo'}</p>${secs.map((s) => `<div class="nvm-sec" style="--sc:${s.color}">
    ${solo ? '' : `<h4><span class="nv-sec-ico" aria-hidden="true">${icon(s.ico)}</span>${esc(s.label)}</h4>`}
    <div class="nvm-grid">${s.paginas.map((p) => `<button type="button" class="nvm-pag${p.vista === actual ? ' on' : ''}" data-nvm-vista="${p.vista}"><span class="nv-pag-ico" aria-hidden="true">${icon(p.ico)}</span><b>${esc(p.label)}</b><small>${esc(p.desc)}</small></button>`).join('')}</div>
  </div>`).join('')}`;
}
