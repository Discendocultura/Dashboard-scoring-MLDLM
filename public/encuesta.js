/*
 * Encuesta de AlquimIA (formulario propio en vez del nativo de GHL), con los colores de la marca.
 * En una página de GHL (bloque de código personalizado):
 *     <div data-lsd-encuesta></div>
 *     <script src="https://TU-DASHBOARD/encuesta.js?l=CODIGO&c=CLIENTE" defer></script>
 * o el enlace directo: https://TU-DASHBOARD/encuesta?l=CODIGO&c=CLIENTE&cid={{contact.id}}
 * Reconoce a la lead por ?cid= / ?contact_id= / ?email= en la URL o por lo que recuerda tracker.js; si no, le pide el
 * email al final. Las respuestas van a sus campos de GHL y se le pone la etiqueta de encuesta del lanzamiento.
 * El panel de AlquimIA usa window.LsdEncuesta.montar(host, datos, { vista: true }) para la vista previa.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  var SRC = script && script.src ? new URL(script.src) : null;
  var API = SRC ? SRC.origin : location.origin;
  var LANZ = SRC ? SRC.searchParams.get('l') || '' : '';
  var CLIENTE = SRC ? SRC.searchParams.get('c') || '' : '';
  var STORE = 'lsd_identity';
  var LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  // Sin comillas dobles: va dentro de style="…".
  var SISTEMA = "system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

  function conCliente(p) { return CLIENTE ? p + (p.indexOf('?') >= 0 ? '&' : '?') + 'c=' + encodeURIComponent(CLIENTE) : p; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function leer(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function guardar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }
  function valido(v) { return v && !/^\{\{/.test(v) ? v : ''; }
  function quien() {
    var p = new URLSearchParams(location.search);
    var cid = valido(p.get('cid') || p.get('contact_id') || '');
    var email = valido((p.get('email') || '').trim().toLowerCase());
    var s = leer(STORE) || {};
    return { cid: cid || s.cid || '', email: email || s.email || '' };
  }
  function cargarFuentes(t) {
    var f = [t.fuenteTitulos, t.fuenteTexto].filter(Boolean);
    if (!f.length || document.getElementById('lsd-enc-fuentes')) return;
    var l = document.createElement('link');
    l.id = 'lsd-enc-fuentes'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?' + f.map(function (x) { return 'family=' + encodeURIComponent(x) + ':wght@400;600;700;800'; }).join('&') + '&display=swap';
    document.head.appendChild(l);
  }

  var CSS = [
    ':host{all:initial;display:block}',
    '*{box-sizing:border-box}',
    '.e{--r:22px;position:relative;font-family:var(--fx);color:var(--texto);background:var(--fondo);border-radius:28px;overflow:hidden;isolation:isolate;padding:clamp(18px,4vw,40px);min-height:520px;display:grid;place-items:center;-webkit-font-smoothing:antialiased}',
    '.e.completa{border-radius:0;min-height:100vh;min-height:100dvh;padding:clamp(16px,5vw,56px)}',
    '.bg{position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none}',
    '.bg i{position:absolute;border-radius:50%;filter:blur(60px);opacity:.55;animation:flota 18s ease-in-out infinite alternate}',
    '.bg i:nth-child(1){width:55%;aspect-ratio:1;left:-12%;top:-18%;background:var(--c1)}',
    '.bg i:nth-child(2){width:48%;aspect-ratio:1;right:-14%;bottom:-20%;background:var(--c2);animation-delay:-6s}',
    '.bg i:nth-child(3){width:30%;aspect-ratio:1;right:18%;top:8%;background:var(--ac);opacity:.28;animation-delay:-11s}',
    '.bg::after{content:"";position:absolute;inset:0;background:radial-gradient(transparent 0,var(--fondo) 85%);opacity:.35}',
    '@keyframes flota{to{transform:translate(6%,8%) scale(1.12)}}',
    '.card{position:relative;width:min(680px,100%);background:var(--panel);border:1px solid var(--borde);border-radius:var(--r);box-shadow:0 30px 80px -30px rgba(0,0,0,.35),0 2px 0 rgba(255,255,255,.4) inset;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);padding:clamp(22px,4.5vw,44px)}',
    '.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px;min-height:28px}',
    '.marca{display:flex;align-items:center;gap:10px;font-weight:700;font-size:14px;opacity:.85}',
    '.marca img{max-height:34px;max-width:140px;object-fit:contain}',
    '.cuenta{font-size:13px;font-weight:700;opacity:.6;font-variant-numeric:tabular-nums}',
    '.barra{position:absolute;left:0;right:0;top:0;height:6px;background:var(--pista);border-radius:var(--r) var(--r) 0 0;overflow:hidden}',
    '.barra b{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--c1),var(--c2));border-radius:0 6px 6px 0;transition:width .5s cubic-bezier(.2,.8,.2,1)}',
    '.pant{animation:entra .45s cubic-bezier(.2,.8,.2,1) both}',
    '.pant.atras{animation-name:entraAtras}',
    '@keyframes entra{from{opacity:0;transform:translateY(18px)}}',
    '@keyframes entraAtras{from{opacity:0;transform:translateY(-18px)}}',
    'h1,h2{font-family:var(--ft);letter-spacing:-.02em;margin:0;line-height:1.12}',
    'h1{font-size:clamp(28px,5vw,44px);font-weight:800}',
    'h2{font-size:clamp(22px,3.6vw,31px);font-weight:750}',
    '.intro p{font-size:clamp(16px,2.2vw,19px);line-height:1.55;opacity:.82;margin:14px 0 0;white-space:pre-line}',
    '.chips{display:flex;flex-wrap:wrap;gap:8px;margin:22px 0 28px}',
    '.chip{display:inline-flex;align-items:center;gap:6px;padding:7px 13px;border-radius:999px;background:var(--suave);font-size:13.5px;font-weight:600}',
    '.num{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--ac2);margin-bottom:12px}',
    '.num span{display:inline-grid;place-items:center;min-width:26px;height:26px;padding:0 6px;border-radius:9px;background:var(--ac);color:var(--tinta);letter-spacing:0}',
    '.ayuda{margin:10px 0 0;font-size:15px;opacity:.7;line-height:1.45}',
    '.ops{display:grid;gap:10px;margin-top:24px}',
    '.ops.dos{grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}',
    '.op{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:16px;background:var(--opbg);border:1.5px solid var(--borde);cursor:pointer;font-size:16.5px;font-weight:550;line-height:1.3;transition:transform .15s,border-color .15s,background .15s,box-shadow .15s}',
    '.op:hover{transform:translateY(-2px);border-color:var(--ac);box-shadow:0 10px 24px -14px var(--sombra)}',
    '.op:focus-visible{outline:3px solid var(--ac);outline-offset:2px}',
    '.op .k{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:9px;border:1.5px solid var(--borde);font-size:13px;font-weight:800;opacity:.75;transition:all .15s}',
    '.op .t{flex:1}',
    '.op .v{flex:none;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;opacity:0;transform:scale(.4);transition:all .2s;background:var(--tinta);color:var(--ac);font-size:14px;font-weight:900}',
    '.op.on{background:linear-gradient(135deg,var(--ac),var(--c2));border-color:transparent;color:var(--tinta);box-shadow:0 14px 30px -14px var(--sombra)}',
    '.op.on .k{border-color:currentColor;opacity:1;background:rgba(255,255,255,.18)}',
    '.op.on .v{opacity:1;transform:scale(1)}',
    '.op.pulso{animation:pulso .35s}',
    '@keyframes pulso{50%{transform:scale(1.025)}}',
    '.campo{margin-top:26px}',
    'input,textarea{width:100%;font:inherit;font-size:clamp(19px,3vw,24px);color:inherit;background:transparent;border:0;border-bottom:2px solid var(--borde);padding:10px 2px;outline:none;transition:border-color .2s;border-radius:0}',
    'input:focus,textarea:focus{border-color:var(--ac)}',
    'textarea{resize:vertical;min-height:110px;font-size:18px;line-height:1.5;border:2px solid var(--borde);border-radius:16px;padding:14px 16px;background:var(--opbg)}',
    'input::placeholder,textarea::placeholder{color:inherit;opacity:.38}',
    '.numctl{display:flex;align-items:center;gap:14px}',
    '.numctl input{text-align:center;font-size:clamp(34px,6vw,52px);font-weight:800;max-width:200px;font-variant-numeric:tabular-nums}',
    'input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}input[type=number]{-moz-appearance:textfield;appearance:textfield}',
    '.numctl button{all:unset;cursor:pointer;width:48px;height:48px;border-radius:50%;display:grid;place-items:center;font-size:24px;font-weight:700;background:var(--suave);transition:transform .15s}',
    '.numctl button:hover{transform:scale(1.08)}',
    '.cont{font-size:12.5px;opacity:.5;text-align:right;margin-top:6px}',
    '.acc{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:30px;flex-wrap:wrap}',
    '.btn{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;gap:10px;padding:15px 26px;border-radius:14px;font-weight:750;font-size:17px;color:var(--tinta);background:linear-gradient(135deg,var(--ac),var(--c2));box-shadow:0 16px 34px -14px var(--sombra);transition:transform .15s,box-shadow .15s,opacity .15s}',
    '.btn:hover{transform:translateY(-2px);box-shadow:0 22px 40px -16px var(--sombra)}',
    '.btn:focus-visible{outline:3px solid var(--ac);outline-offset:3px}',
    '.btn[disabled]{opacity:.55;cursor:default;transform:none}',
    '.btn .fl{transition:transform .2s}.btn:hover .fl{transform:translateX(3px)}',
    '.pista{font-size:12.5px;opacity:.5}.pista kbd{font:inherit;font-weight:700;padding:1px 6px;border-radius:5px;background:var(--suave)}',
    '.atr{all:unset;cursor:pointer;font-size:14.5px;font-weight:600;opacity:.6;padding:6px 2px}.atr:hover{opacity:1}',
    '.err{margin-top:14px;color:#c0362c;background:rgba(192,54,44,.09);padding:10px 14px;border-radius:12px;font-size:14.5px;font-weight:600;animation:sacude .4s}',
    '.oscuro .err{color:#ffb4a8;background:rgba(255,120,100,.14)}',
    '@keyframes sacude{20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}',
    '.spin{width:18px;height:18px;border-radius:50%;border:2.5px solid currentColor;border-right-color:transparent;animation:gira .7s linear infinite}',
    '@keyframes gira{to{transform:rotate(360deg)}}',
    '.ok{text-align:center;padding:12px 0}',
    '.ok .ico{width:96px;height:96px;margin:0 auto 22px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(135deg,var(--ac),var(--c2));color:var(--tinta);box-shadow:0 0 0 12px var(--suave),0 24px 50px -18px var(--sombra);animation:pop .6s cubic-bezier(.2,1.6,.4,1) both}',
    '.ok .ico svg{width:46px;height:46px}.ok .ico path{stroke-dasharray:40;stroke-dashoffset:40;animation:traza .5s .35s forwards}',
    '@keyframes pop{from{transform:scale(.2);opacity:0}}@keyframes traza{to{stroke-dashoffset:0}}',
    '.ok p{font-size:18px;line-height:1.55;opacity:.8;margin:14px auto 0;max-width:46ch;white-space:pre-line}',
    '.conf{position:absolute;inset:0;pointer-events:none;overflow:hidden;border-radius:inherit}',
    '.conf i{position:absolute;top:-12px;width:9px;height:14px;border-radius:2px;animation:cae 2.6s cubic-bezier(.3,.6,.4,1) forwards}',
    '@keyframes cae{to{transform:translateY(720px) rotate(540deg);opacity:0}}',
    '.lista .bloque{padding:22px 0;border-top:1px solid var(--borde)}.lista .bloque:first-of-type{border-top:0}',
    '.ident{display:grid;gap:18px;margin-top:22px}',
    '.ident label{display:grid;gap:4px;font-size:13px;font-weight:700;opacity:.75}',
    '.priv{font-size:12.5px;opacity:.55;margin-top:16px;line-height:1.5}',
    '.ts{margin-top:16px}',
    '.vacia{text-align:center;opacity:.7;font-size:16px}',
    '@media (max-width:520px){.op{font-size:15.5px;padding:13px 14px}.btn{width:100%;justify-content:center}.acc{flex-direction:column-reverse;align-items:stretch}.pista{display:none}}',
    '@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}',
  ].join('\n');

  // Variables de color del tema: claras u oscuras, siempre legibles.
  function vars(t) {
    var o = Boolean(t.oscuro);
    return [
      '--c1:' + t.c1, '--c2:' + t.c2, '--ac:' + t.acento, '--ac2:' + (o ? '#ffffff' : t.acento), '--tinta:' + t.tinta,
      '--fondo:' + t.fondo, '--texto:' + t.texto,
      '--panel:' + (o ? 'rgba(20,16,30,.55)' : 'rgba(255,255,255,.82)'),
      '--opbg:' + (o ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.75)'),
      '--borde:' + (o ? 'rgba(255,255,255,.16)' : 'rgba(28,25,23,.12)'),
      '--suave:' + (o ? 'rgba(255,255,255,.1)' : 'rgba(28,25,23,.06)'),
      '--pista:' + (o ? 'rgba(255,255,255,.1)' : 'rgba(28,25,23,.07)'),
      '--sombra:' + t.acento + '99',
      '--ft:' + (t.fuenteTitulos ? "'" + t.fuenteTitulos + "'," : t.fuenteTexto ? "'" + t.fuenteTexto + "'," : '') + SISTEMA, '--fx:' + (t.fuenteTexto ? "'" + t.fuenteTexto + "'," : '') + SISTEMA,
    ].join(';');
  }

  // host: el elemento; d: { form, tema, marca, siteKey }; opts: { vista: true (sin enviar), completa: true }
  function montar(host, d, opts) {
    opts = opts || {};
    var f = d.form; var t = d.tema || {};
    cargarFuentes(t);
    var root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    var yo = opts.vista ? { cid: 'vista', email: '' } : quien();
    var pide = !yo.cid && !yo.email; // pedir el email al final
    var P = f.preguntas || [];
    var lista = f.estilo === 'lista';
    var st = { i: -1, r: {}, err: '', enviando: false, email: yo.email, nombre: '', ts: '', dir: 1, hecho: false };
    var total = P.length + (pide ? 1 : 0);

    function progreso() { return st.hecho ? 100 : st.i < 0 ? 0 : Math.round((Math.min(st.i, total) / total) * 100); }
    function cab() {
      return '<div class="barra"><b style="width:' + progreso() + '%"></b></div><div class="top"><div class="marca">' +
        (t.logo ? '<img src="' + esc(t.logo) + '" alt="' + esc(d.marca || '') + '" referrerpolicy="no-referrer">' : d.marca ? esc(d.marca) : '') + '</div>' +
        (st.i >= 0 && !st.hecho && !lista ? '<span class="cuenta">' + Math.min(st.i + 1, total) + ' / ' + total + '</span>' : '') + '</div>';
    }
    function ops(p) {
      var v = st.r[p.id]; var varias = p.tipo === 'varias';
      var on = function (o) { return varias ? (v || []).indexOf(o) >= 0 : v === o; };
      return '<div class="ops' + ((p.opciones || []).length > 5 ? ' dos' : '') + '" role="' + (varias ? 'group' : 'radiogroup') + '">' + (p.opciones || []).map(function (o, k) {
        return '<button type="button" class="op' + (on(o) ? ' on' : '') + '" data-op="' + esc(p.id) + '" data-v="' + esc(o) + '" role="' + (varias ? 'checkbox' : 'radio') + '" aria-checked="' + on(o) + '">' +
          '<span class="k">' + (LETRAS[k] || '·') + '</span><span class="t">' + esc(o) + '</span><span class="v">✓</span></button>';
      }).join('') + '</div>';
    }
    function entrada(p) {
      var v = st.r[p.id];
      if (p.tipo === 'una' || p.tipo === 'varias') return ops(p);
      if (p.tipo === 'numero') return '<div class="campo numctl"><button type="button" data-mas="' + esc(p.id) + '|-1" aria-label="Menos">−</button><input type="number" inputmode="decimal" data-in="' + esc(p.id) + '" value="' + esc(v == null ? '' : v) + '"' + (p.min != null ? ' min="' + p.min + '"' : '') + (p.max != null ? ' max="' + p.max + '"' : '') + ' placeholder="0"><button type="button" data-mas="' + esc(p.id) + '|1" aria-label="Más">+</button></div>';
      if (p.tipo === 'largo') return '<div class="campo"><textarea data-in="' + esc(p.id) + '" maxlength="2000" placeholder="Escribe aquí tu respuesta…">' + esc(v || '') + '</textarea><div class="cont">' + String(v || '').length + ' / 2000</div></div>';
      if (p.tipo === 'fecha') return '<div class="campo"><input type="date" data-in="' + esc(p.id) + '" value="' + esc(v || '') + '"></div>';
      return '<div class="campo"><input type="text" data-in="' + esc(p.id) + '" maxlength="300" value="' + esc(v || '') + '" placeholder="Escribe aquí tu respuesta…"></div>';
    }
    function pregunta(p, n) {
      return '<div class="num"><span>' + n + '</span> Pregunta' + (p.obligatoria ? '' : ' · opcional') + '</div><h2>' + esc(p.texto) + '</h2>' + (p.ayuda ? '<p class="ayuda">' + esc(p.ayuda) + '</p>' : '') + entrada(p);
    }
    function ident() {
      return '<div class="num"><span>✉</span> Último paso</div><h2>¿A qué email te enviamos todo?</h2><p class="ayuda">Así guardamos tus respuestas en tu ficha.</p>' +
        '<div class="ident"><label>Tu email<input type="email" data-id="email" autocomplete="email" value="' + esc(st.email) + '" placeholder="tu@email.com"></label>' +
        '<label>Tu nombre<input type="text" data-id="nombre" autocomplete="given-name" value="' + esc(st.nombre) + '" placeholder="Tu nombre"></label></div>' +
        '<slot name="ts"></slot><p class="priv">Tus respuestas solo se usan para preparar el contenido pensando en ti.</p>';
    }
    function botonSig(txt) {
      return '<button type="button" class="btn" data-acc="sig"' + (st.enviando ? ' disabled' : '') + '>' + (st.enviando ? '<span class="spin"></span> Enviando…' : esc(txt) + ' <span class="fl">→</span>') + '</button>';
    }
    function pintar() {
      var cuerpo;
      if (!P.length) cuerpo = '<p class="vacia">Esta encuesta aún no tiene preguntas.</p>';
      else if (st.hecho) {
        cuerpo = '<div class="ok"><div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg></div><h1>' + esc(f.graciasTitulo) + '</h1><p>' + esc(f.graciasTexto) + '</p>' +
          (f.redirigir && !opts.vista ? '<p style="font-size:14px;opacity:.6">Te llevamos a la siguiente página…</p>' : '') + '</div>';
      } else if (st.i < 0) {
        cuerpo = '<div class="intro"><h1>' + esc(f.titulo) + '</h1><p>' + esc(f.intro) + '</p><div class="chips"><span class="chip">⏱ ' + esc(f.duracion) + '</span><span class="chip">💬 ' + P.length + (P.length === 1 ? ' pregunta' : ' preguntas') + '</span></div>' +
          '<div class="acc"><span></span><button type="button" class="btn" data-acc="empezar">' + esc(f.boton) + ' <span class="fl">→</span></button></div></div>';
      } else if (lista) {
        cuerpo = '<div class="lista"><h1 style="font-size:clamp(24px,4vw,34px);margin-bottom:6px">' + esc(f.titulo) + '</h1>' + P.map(function (p, k) { return '<div class="bloque" data-b="' + esc(p.id) + '">' + pregunta(p, k + 1) + '</div>'; }).join('') +
          (pide ? '<div class="bloque">' + ident() + '</div>' : '') + (st.err ? '<div class="err" role="alert">' + esc(st.err) + '</div>' : '') +
          '<div class="acc"><span></span>' + botonSig('Enviar') + '</div></div>';
      } else {
        var esId = st.i >= P.length;
        var p = P[st.i];
        var ultimo = st.i === total - 1;
        cuerpo = (esId ? ident() : pregunta(p, st.i + 1)) + (st.err ? '<div class="err" role="alert">' + esc(st.err) + '</div>' : '') +
          '<div class="acc"><button type="button" class="atr" data-acc="atras">← Atrás</button>' +
          '<span style="display:flex;align-items:center;gap:14px">' + (!esId && p.tipo !== 'largo' ? '<span class="pista">pulsa <kbd>Enter ↵</kbd></span>' : '') + botonSig(ultimo ? 'Enviar' : 'Siguiente') + '</span></div>';
      }
      root.innerHTML = '<style>' + CSS + '</style><div class="e' + (opts.completa ? ' completa' : '') + (t.oscuro ? ' oscuro' : '') + '" style="' + vars(t) + '"><div class="bg"><i></i><i></i><i></i></div>' +
        '<div class="card">' + cab() + '<div class="pant' + (st.dir < 0 ? ' atras' : '') + '">' + cuerpo + '</div></div>' + (st.hecho ? confeti() : '') + '</div>';
      var foco = root.querySelector('[data-in],[data-id="email"]');
      if (foco && !lista && !opts.vista) setTimeout(function () { try { foco.focus({ preventScroll: true }); } catch (e) { /* nada */ } }, 60);
      if (pide && !opts.vista && d.siteKey && (lista ? st.i >= 0 : st.i >= P.length)) turnstile();
    }
    function confeti() {
      var cs = [t.c1, t.c2, t.acento, '#ffd166', '#ffffff'];
      var h = '';
      for (var k = 0; k < 46; k++) h += '<i style="left:' + Math.round(Math.random() * 100) + '%;background:' + cs[k % cs.length] + ';animation-delay:' + (Math.random() * 0.6).toFixed(2) + 's;transform:rotate(' + Math.round(Math.random() * 180) + 'deg)"></i>';
      return '<div class="conf" aria-hidden="true">' + h + '</div>';
    }
    // Turnstile no funciona dentro del Shadow DOM: va en un hijo del host, que se ve en <slot name="ts">.
    function turnstile() {
      var holder = host.querySelector('[slot="ts"]');
      if (holder) return;
      holder = document.createElement('div'); holder.setAttribute('slot', 'ts'); holder.style.marginTop = '16px'; host.appendChild(holder);
      var render = function () { try { window.turnstile.render(holder, { sitekey: d.siteKey, callback: function (tk) { st.ts = tk; }, 'expired-callback': function () { st.ts = ''; } }); } catch (e) { /* sin casilla */ } };
      if (window.turnstile) return render();
      var sc = document.createElement('script');
      sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'; sc.async = true; sc.onload = render;
      document.head.appendChild(sc);
    }
    function respondida(p) { var v = st.r[p.id]; return !(v == null || v === '' || (Array.isArray(v) && !v.length)); }
    function validar(p) {
      if (!respondida(p)) return p.obligatoria ? (p.tipo === 'una' || p.tipo === 'varias' ? 'Elige una opción para seguir.' : 'Escribe tu respuesta para seguir.') : '';
      if (p.tipo === 'numero') { var n = Number(String(st.r[p.id]).replace(',', '.')); if (!isFinite(n)) return 'Escribe un número.'; if ((p.min != null && n < p.min) || (p.max != null && n > p.max)) return 'Pon un número entre ' + (p.min != null ? p.min : '…') + ' y ' + (p.max != null ? p.max : '…') + '.'; }
      return '';
    }
    function ir(n) { st.dir = n > st.i ? 1 : -1; st.i = n; st.err = ''; pintar(); }
    function sig() {
      if (st.enviando) return;
      if (lista) {
        for (var k = 0; k < P.length; k++) { var e = validar(P[k]); if (e) { st.err = 'Pregunta ' + (k + 1) + ': ' + e; pintar(); var b = root.querySelector('[data-b="' + P[k].id + '"]'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; } }
        return enviar();
      }
      if (st.i < P.length) { var er = validar(P[st.i]); if (er) { st.err = er; pintar(); return; } }
      if (st.i >= total - 1) return enviar();
      ir(st.i + 1);
    }
    function enviar() {
      if (pide) {
        st.email = (st.email || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(st.email)) { st.err = 'Escribe un email válido.'; pintar(); return; }
        if (d.siteKey && !st.ts && !opts.vista) { st.err = 'Marca la casilla de verificación para enviar.'; pintar(); return; }
      }
      if (opts.vista) { st.hecho = true; pintar(); return; }
      st.enviando = true; st.err = ''; pintar();
      fetch(API + conCliente('/api/encuesta'), { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ l: LANZ, cid: yo.cid, email: yo.cid ? '' : st.email || yo.email, nombre: st.nombre, respuestas: st.r, turnstile: st.ts, hp: '' }) })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (r) {
          st.enviando = false;
          if (r.ok) {
            guardar(STORE, Object.assign({}, leer(STORE) || {}, { cid: r.cid, email: st.email || yo.email || undefined }));
            st.hecho = true; pintar();
            try { host.dispatchEvent(new CustomEvent('lsd-encuesta-enviada', { bubbles: true, detail: { cid: r.cid } })); } catch (e) { /* nada */ }
            if (r.redirigir) setTimeout(function () { var u = new URL(r.redirigir); u.searchParams.set('cid', r.cid); location.href = u.toString(); }, 2200);
            return;
          }
          if (r.error === 'respuesta' && !lista) { for (var k = 0; k < P.length; k++) if (P[k].id === r.id) { st.i = k; break; } }
          if (r.error === 'email' && !pide) { pide = true; total = P.length + 1; st.i = P.length; }
          if (r.error === 'turnstile' && window.turnstile) { try { window.turnstile.reset(); } catch (e) { /* nada */ } st.ts = ''; }
          st.err = r.error === 'respuesta' ? r.mensaje : r.error === 'email' ? 'Escribe tu email para guardar tus respuestas.' : r.error === 'turnstile' ? 'La verificación ha caducado: márcala otra vez.' : r.error === 'rate' ? 'Demasiados intentos: espera unos minutos.' : r.error === 'cerrada' ? 'Esta encuesta ya está cerrada.' : 'No se ha podido enviar. Inténtalo otra vez.';
          pintar();
        })
        .catch(function () { st.enviando = false; st.err = 'Sin conexión: inténtalo otra vez.'; pintar(); });
    }
    function elegir(id, v, el) {
      var p = P.filter(function (x) { return x.id === id; })[0]; if (!p) return;
      if (p.tipo === 'varias') { var a = (st.r[id] || []).slice(); var k = a.indexOf(v); if (k >= 0) a.splice(k, 1); else a.push(v); st.r[id] = a; st.err = ''; pintarOps(p); return; }
      st.r[id] = v; st.err = ''; pintarOps(p);
      if (!lista) setTimeout(function () { if (P[st.i] && P[st.i].id === id) sig(); }, 380);
    }
    // Sin repintar todo (para que la animación de la opción se vea).
    function pintarOps(p) {
      var v = st.r[p.id];
      root.querySelectorAll('[data-op="' + p.id + '"]').forEach(function (b) {
        var on = p.tipo === 'varias' ? (v || []).indexOf(b.getAttribute('data-v')) >= 0 : v === b.getAttribute('data-v');
        b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
        if (on) { b.classList.remove('pulso'); void b.offsetWidth; b.classList.add('pulso'); }
      });
      var er = root.querySelector('.err'); if (er) er.remove();
    }
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-op],[data-acc],[data-mas]'); if (!b) return;
      if (b.hasAttribute('data-op')) return elegir(b.getAttribute('data-op'), b.getAttribute('data-v'), b);
      if (b.hasAttribute('data-mas')) {
        var pr = b.getAttribute('data-mas').split('|'); var p = P.filter(function (x) { return x.id === pr[0]; })[0];
        var n = (Number(st.r[pr[0]]) || (p && p.min) || 0) + Number(pr[1]);
        if (p && p.min != null) n = Math.max(p.min, n); if (p && p.max != null) n = Math.min(p.max, n);
        st.r[pr[0]] = n; var inp = root.querySelector('[data-in="' + pr[0] + '"]'); if (inp) inp.value = n; return;
      }
      var a = b.getAttribute('data-acc');
      if (a === 'empezar') return ir(0);
      if (a === 'atras') return ir(st.i - 1);
      if (a === 'sig') return sig();
    });
    root.addEventListener('input', function (e) {
      var id = e.target.getAttribute('data-in');
      if (id) { st.r[id] = e.target.value; var c = e.target.parentNode.querySelector('.cont'); if (c) c.textContent = e.target.value.length + ' / 2000'; return; }
      var k = e.target.getAttribute('data-id');
      if (k === 'email') st.email = e.target.value; if (k === 'nombre') st.nombre = e.target.value;
    });
    root.addEventListener('keydown', function (e) {
      if (st.hecho || lista) return;
      if (e.key === 'Enter' && !e.shiftKey && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); if (st.i < 0) ir(0); else sig(); return; }
      var p = P[st.i];
      if (p && (p.tipo === 'una' || p.tipo === 'varias') && /^[a-z]$/i.test(e.key) && e.target.tagName !== 'INPUT' && !e.metaKey && !e.ctrlKey) {
        var o = (p.opciones || [])[LETRAS.indexOf(e.key.toUpperCase())]; if (o != null) elegir(p.id, o);
      }
    });
    pintar();
    return { reiniciar: function () { st.i = -1; st.r = {}; st.hecho = false; st.err = ''; pintar(); } };
  }

  window.LsdEncuesta = { montar: montar };

  // En una página: busca los huecos y pide el formulario a AlquimIA.
  function iniciar() {
    var huecos = document.querySelectorAll('[data-lsd-encuesta]');
    if (!huecos.length || !LANZ) return;
    fetch(API + conCliente('/api/encuesta?l=' + encodeURIComponent(LANZ)))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        huecos.forEach(function (h) {
          if (h.getAttribute('data-lsd-montada')) return;
          h.setAttribute('data-lsd-montada', '1');
          if (!d.activo) { h.innerHTML = '<p style="font-family:system-ui;text-align:center;opacity:.7;padding:40px 16px">Esta encuesta no está disponible ahora mismo.</p>'; return; }
          montar(h, d, { completa: h.getAttribute('data-pantalla') === 'completa' });
        });
      })
      .catch(function () { /* sin conexión: no se pinta */ });
  }
  if (SRC && LANZ) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar(); }
})();
