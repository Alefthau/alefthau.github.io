/* Estante · utilidades generales */
(function () {
  'use strict';
  const E = (window.Estante = window.Estante || {});

  E.$ = function (sel, root) { return (root || document).querySelector(sel); };
  E.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  E.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  E.ic = function (name, cls) {
    return '<svg class="ic ' + (cls || '') + '"><use href="#i-' + name + '"/></svg>';
  };

  E.uid = function () {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  };

  E.debounce = function (fn, ms) {
    let t = null;
    return function () {
      const args = arguments, ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms);
    };
  };

  E.fmtBytes = function (n) {
    if (!n && n !== 0) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0).replace('.', ',') + ' KB';
    return (n / 1024 / 1024).toFixed(n < 10485760 ? 1 : 0).replace('.', ',') + ' MB';
  };

  E.fmtNum = function (n) { return String(n).replace('.', ','); };

  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  E.MESES = MESES;
  E.DIAS = DIAS;
  E.cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  E.isoDate = function (d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  E.parseIso = function (iso) {
    const p = String(iso || '').split('-');
    return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1);
  };
  E.fmtDateLong = function (iso) {
    const d = E.parseIso(iso);
    return E.cap(DIAS[d.getDay()]) + ', ' + d.getDate() + ' de ' + MESES[d.getMonth()];
  };
  /* Día y mes, sin año: «26 de diciembre» (la fecha que va arriba en la librería) */
  E.fmtDayMonth = function (ts) {
    const d = ts ? new Date(ts) : new Date();
    return d.getDate() + ' de ' + MESES[d.getMonth()];
  };
  E.fmtMonthYear = function (iso) {
    const d = E.parseIso(iso);
    return E.cap(MESES[d.getMonth()]) + ' de ' + d.getFullYear();
  };
  E.fmtDayShort = function (iso) {
    const d = E.parseIso(iso);
    return E.cap(DIAS[d.getDay()]).slice(0, 3) + ' ' + d.getDate();
  };
  E.fmtTime = function (ts) {
    const d = new Date(ts);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };
  E.fmtRelative = function (ts) {
    if (!ts) return '';
    const diff = Date.now() - ts;
    if (diff < 60000) return 'hace un momento';
    if (diff < 3600000) return 'hace ' + Math.round(diff / 60000) + ' min';
    if (diff < 86400000) return 'hace ' + Math.round(diff / 3600000) + ' h';
    const d = new Date(ts);
    return d.getDate() + ' de ' + MESES[d.getMonth()];
  };

  E.greeting = function () {
    const h = new Date().getHours();
    if (h < 6) return 'Buenas noches';
    if (h < 12) return 'Buenos días';
    if (h < 20) return 'Buenas tardes';
    return 'Buenas noches';
  };

  /* Saludo con el nombre del perfil: «Buenas tardes, Clara.» (sin nombre: «Buenas tardes.») */
  E.greetLine = function (name) {
    name = (name || '').trim();
    return E.greeting() + (name ? ', ' + name : '') + '.';
  };
  E.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  E.raf = function (fn) { return requestAnimationFrame(fn); };

  E.naturalCompare = function (a, b) {
    return String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' });
  };

  E.stripAccents = function (s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  };

  E.htmlToText = function (html) {
    const d = document.createElement('div');
    d.innerHTML = html || '';
    d.querySelectorAll('script,style').forEach(function (n) { n.remove(); });
    d.querySelectorAll('br').forEach(function (n) { n.replaceWith(' '); });
    const BLOCK = /^(P|DIV|LI|UL|OL|H1|H2|H3|H4|H5|H6|BLOCKQUOTE|SECTION|ARTICLE|TR|TABLE|PRE|FIGCAPTION|HR)$/;
    let out = '';
    (function walk(node) {
      for (let i = 0; i < node.childNodes.length; i++) {
        const n = node.childNodes[i];
        if (n.nodeType === 3) { out += n.nodeValue; continue; }
        if (n.nodeType !== 1) continue;
        const b = BLOCK.test(n.tagName);
        if (b) out += ' ';
        walk(n);
        if (b) out += ' ';
      }
    })(d);
    return out.replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, ' ').replace(/\s+/g, ' ').trim();
  };

  E.wordCount = function (text) {
    const t = String(text || '').trim();
    return t ? t.split(/\s+/).length : 0;
  };

  E.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  /* ---- hojas modales y avisos ---- */
  E.screen = function () { return document.querySelector('#stage .screen'); };

  E.openSheet = function (html, opts) {
    opts = opts || {};
    const scr = E.screen();
    if (!scr) return null;
    E.closeSheet();
    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    const sheet = document.createElement('section');
    sheet.className = 'sheet' + (opts.cls ? ' ' + opts.cls : '');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.innerHTML = '<div class="handle" role="button" aria-label="Cerrar" title="Arrastra hacia la derecha para cerrar"></div><div class="sheet-body">' + html + '</div>';
    scr.appendChild(scrim);
    scr.appendChild(sheet);
    let closed = false, done = false;
    function finish() {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey);
      scrim.remove();
      sheet.remove();
      if (opts.onClose) opts.onClose();
    }
    function close(instant) {
      if (closed) return;
      closed = true;
      if (instant === true) { finish(); return; }
      // el cajón sale deslizándose hacia la derecha
      scrim.style.animation = 'fadeOut .2s ease-in forwards';
      sheet.style.animation = 'none';
      sheet.style.transition = 'transform .2s cubic-bezier(.45,0,.75,.35)';
      sheet.style.transform = 'translateX(100%)';
      setTimeout(finish, 200);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    scrim.addEventListener('click', close);
    sheet.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { close(); }); });
    // arrastrar el tirador vertical hacia la derecha para cerrar
    const handle = sheet.querySelector('.handle');
    let x0 = null, dx = 0, w = 1;
    handle.addEventListener('pointerdown', function (e) {
      x0 = e.clientX; dx = 0; w = sheet.offsetWidth || 1;
      sheet.style.animation = 'none';
      sheet.style.transition = 'none';
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* seguimos */ }
    });
    handle.addEventListener('pointermove', function (e) {
      if (x0 == null) return;
      dx = Math.max(0, (e.clientX - x0) / (E.scale || 1));
      sheet.style.transform = 'translateX(' + dx + 'px)';
      scrim.style.opacity = String(Math.max(0, 1 - dx / w));
    });
    function endDrag() {
      if (x0 == null) return;
      x0 = null;
      scrim.style.opacity = '';
      if (dx > 72) { close(); return; }
      sheet.style.transition = 'transform .22s cubic-bezier(.2,.75,.25,1)';
      sheet.style.transform = '';
    }
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
    return { el: sheet, close: close, scrim: scrim };
  };

  E.closeSheet = function () {
    const scr = E.screen();
    if (!scr) return;
    scr.querySelectorAll('.sheet,.scrim').forEach(function (n) { n.remove(); });
  };

  E.confirmSheet = function (o) {
    return new Promise(function (resolve) {
      const sh = E.openSheet(
        '<div class="sheet-head"><h2 class="serif">' + E.esc(o.title) + '</h2>' +
        '<button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
        '<p class="lead">' + o.text + '</p>' +
        '<div class="sheet-actions"><button class="btn ' + (o.danger ? 'btn-danger' : 'btn-primary') + '" id="cfOk">' + E.esc(o.ok || 'Aceptar') + '</button>' +
        '<button class="btn btn-ghost" data-close>' + E.esc(o.cancel || 'Cancelar') + '</button></div><div class="sheet-foot"></div>',
        { onClose: function () { resolve(false); } }
      );
      if (!sh) return resolve(false);
      sh.el.querySelector('#cfOk').addEventListener('click', function () { resolve(true); sh.close(); });
    });
  };

  let toastTimer = null, toastEl = null;
  E.toast = function (msg, opts) {
    opts = opts || {};
    const scr = E.screen();
    if (!scr) return;
    if (toastEl) { toastEl.remove(); toastEl = null; }
    clearTimeout(toastTimer);
    const t = document.createElement('div');
    t.className = 'toast' + (opts.cls ? ' ' + opts.cls : '');
    t.innerHTML = '<span class="tmsg">' + E.esc(msg) + '</span>' + (opts.action ? '<button>' + E.esc(opts.action) + '</button>' : '');
    scr.appendChild(t);
    toastEl = t;
    function hide() { if (t.parentNode) { t.classList.add('out'); setTimeout(function () { t.remove(); }, 200); } if (toastEl === t) toastEl = null; }
    if (opts.action) t.querySelector('button').addEventListener('click', function () { hide(); opts.onAction && opts.onAction(); });
    toastTimer = setTimeout(hide, opts.ms || (opts.action ? 5000 : 2600));
    return t;
  };

  E.loading = function (scr, text, pct) {
    let l = scr.querySelector('.loading');
    if (!l) {
      l = document.createElement('div');
      l.className = 'loading';
      l.innerHTML = '<div class="spinner"></div><p></p><div class="bar"><span></span></div>';
      scr.appendChild(l);
    }
    l.querySelector('p').textContent = text || 'Cargando…';
    const bar = l.querySelector('.bar');
    if (pct == null) bar.style.display = 'none';
    else { bar.style.display = 'block'; bar.firstChild.style.width = Math.round(pct * 100) + '%'; }
    return l;
  };
  E.stopLoading = function (scr) {
    if (!scr) return;
    scr.querySelectorAll('.loading').forEach(function (l) { l.remove(); });
  };

  /* Cabecera única de todas las pantallas: título a la izquierda, hora real centrada y acción a la derecha.
     La barra de estado de verdad (y la barra de inicio) las pone el móvil: aquí no se dibuja ninguna barra falsa. */
  E.head = function (opts) {
    opts = opts || {};
    return '<header class="app-head' + (opts.cls ? ' ' + opts.cls : '') + '">' +
      '<div class="ah-left">' + (opts.left || '') + '</div>' +
      '<div class="ah-clock" data-clock aria-hidden="true">' + E.fmtTime(Date.now()) + '</div>' +
      '<div class="ah-right">' + (opts.right || '') + '</div>' +
      '</header>';
  };
  /* Logo de la app: el icono oficial (libro abierto terracota sobre papel crema) en un cuadradito redondeado. */
  E.mark = function () {
    return '<span class="app-mark" aria-hidden="true"><img src="icons/mark-96.png" alt=""></span>';
  };
  /* Título de la cabecera, con el logo de la app a su izquierda. */
  E.headTitle = function (text, cls) {
    return E.mark() + '<h1 class="ah-title' + (cls ? ' ' + cls : '') + '">' + E.esc(text) + '</h1>';
  };

  E.nav = function (active) {
    const items = [['folders', 'folder', 'Carpetas'], ['library', 'bookopen', 'Leer'], ['journal', 'feather', 'Diario'], ['notes', 'note', 'Notas']];
    return '<nav class="nav">' + items.map(function (it) {
      return '<button class="nav-item' + (active === it[0] ? ' on' : '') + '" data-nav="' + it[0] + '"><span class="ico">' + E.ic(it[1]) + '</span>' + it[2] + '</button>';
    }).join('') + '</nav>';
  };

  E.bindNav = function (root, go) {
    (root || document).querySelectorAll('[data-nav]').forEach(function (b) {
      b.addEventListener('click', function () { go(b.dataset.nav); });
    });
  };

  E.coverHTML = function (book, opts) {
    opts = opts || {};
    const cls = 'cover' + (book.missing ? ' missing' : '') + (opts.cls ? ' ' + opts.cls : '');
    const style = opts.cw ? ' style="--cw:' + opts.cw + 'px"' : '';
    const badge = opts.badge ? '<span class="badge ' + E.esc(book.status) + '">' + E.STATUS[book.status].label + '</span>' : '';
    const nofile = book.missing ? '<span class="nofile">Sin archivo</span>' : '';
    if (book.coverBlob) {
      return '<div class="' + cls + '"' + style + '><img src="' + book._coverUrl + '" alt="" draggable="false">' + badge + nofile + '</div>';
    }
    return '<div class="' + cls + '"' + style + '>' + E.generatedCover(book) + badge + nofile + '</div>';
  };

  E.generatedCover = function (book) {
    const title = E.esc(book.title || 'Sin título');
    const author = E.esc(book.author || '');
    const words = (book.title || 'Sin título').split(/\s+/);
    const l1 = words.slice(0, 2).join(' ');
    const l2 = words.slice(2).join(' ');
    const initials = (book.author || 'E').trim().split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase();
    return '<svg viewBox="0 0 200 296" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<defs><linearGradient id="g' + book.id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F3E8D3"/><stop offset="1" stop-color="#E4D0B1"/></linearGradient></defs>' +
      '<rect width="200" height="296" fill="url(#g' + book.id + ')"/>' +
      '<rect x="9" y="9" width="182" height="278" fill="none" stroke="#B5653A" stroke-width="1" opacity=".45"/>' +
      '<rect x="0" y="0" width="16" height="296" fill="#B5653A" opacity=".85"/>' +
      '<text x="30" y="70" font-family="Fraunces" font-weight="600" font-size="26" fill="#2A2019">' + E.esc(l1) + '</text>' +
      (l2 ? '<text x="30" y="102" font-family="Fraunces" font-style="italic" font-size="25" fill="#2A2019">' + E.esc(l2) + '</text>' : '') +
      '<circle cx="150" cy="214" r="30" fill="none" stroke="#B5653A" stroke-width="1" opacity=".4"/>' +
      '<text x="150" y="221" text-anchor="middle" font-family="Fraunces" font-weight="600" font-size="20" fill="#B5653A">' + E.esc(initials) + '</text>' +
      '<text x="30" y="276" font-family="Inter" font-weight="600" font-size="8" letter-spacing="1.6" fill="#6E4B36">' + author.toUpperCase() + '</text>' +
      '</svg>';
  };

  E.STATUS = {
    leyendo: { label: 'Leyendo', cls: 'st-leyendo' },
    leido: { label: 'Leído', cls: 'st-leido' },
    proximo: { label: 'Próximo', cls: 'st-proximo' },
    porleer: { label: 'Por leer', cls: 'st-porleer' }
  };
  E.FORMAT_LABEL = { epub: 'EPUB', pdf: 'PDF', cbz: 'CBZ', cbr: 'CBR', docx: 'DOCX', doc: 'DOC', mobi: 'MOBI', fb2: 'FB2', txt: 'TXT', md: 'Markdown', rtf: 'RTF', azw3: 'AZW3' };
  E.ACCEPT_EXT = ['epub', 'pdf', 'cbz', 'cbr', 'docx', 'doc', 'mobi', 'fb2', 'txt', 'md', 'rtf', 'azw3'];
  E.ACCEPT_ATTR = '.epub,.pdf,.cbz,.cbr,.docx,.doc,.mobi,.fb2,.txt,.md,.rtf,.azw3';

  E.starsHTML = function (rating, cls) {
    let h = '<span class="stars ' + (cls || '') + '">';
    for (let i = 1; i <= 5; i++) h += '<svg class="ic' + (i <= rating ? '' : ' off') + '"><use href="#i-star"/></svg>';
    return h + '</span>';
  };

  E.plural = function (n, one, many) { return n === 1 ? one : many; };

  E.copy = function (o) { return JSON.parse(JSON.stringify(o)); };
  /* v2.0: copiar texto al portapapeles (con alternativa para WebView/navegadores sin Clipboard API) */
  E.copyText = function (text) {
    text = String(text == null ? '' : text);
    function legacy() {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.left = '-9999px'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        ta.remove();
        return !!ok;
      } catch (e) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacy(); });
    }
    return Promise.resolve(legacy());
  };
})();
