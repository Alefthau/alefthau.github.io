/* Estante · Lector (02, 03, 06) */
(function () {
  'use strict';
  const E = window.Estante;
  E.Screens = E.Screens || {};

  const SIZE_MIN = 14, SIZE_MAX = 32;
  const FLIP_MS = 430, SLIDE_MS = 290, FADE_MS = 240;

  function prefersDark() { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
  function effTheme(t) { if (t === 'auto') return prefersDark() ? 'dark' : 'sepia'; return t || 'sepia'; }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function raf(fn) { return requestAnimationFrame(fn); }

  E.openReader = function (id) {
    const b = E.getBook(id);
    if (!b) return;
    // listo: el libro ya está copiado (navegador) o su contenido ya se abrió antes en esta sesión
    if (E.BookFile.ready(b)) { E.Router.go('reader', { id: id }); return Promise.resolve(); }
    if (!E.BookFile.has(b)) {
      E.toast('«' + (b.title || 'Este libro') + '» aún no tiene archivo en este móvil. Añádelo de nuevo (mismo nombre y tamaño) y se unirá a su ficha.', { action: 'Ir a Carpetas', ms: 5600, onAction: function () { E.Router.tab('folders'); } });
      return Promise.resolve();
    }
    // lectura perezosa: se lee el archivo real ahora (de su carpeta del móvil o descargándolo de la nube)
    const scr = E.screen ? E.screen() : null;
    const cloud = b.ref && b.ref.kind === 'cloud' && !b.ref.uri;
    if (scr) E.loading(scr, (cloud ? 'Descargando «' : 'Abriendo «') + (b.title || 'libro') + '»…');
    return E.BookFile.load(b).then(function () {
      if (scr) E.stopLoading(scr);
      E.Router.go('reader', { id: id });
    }).catch(function (e) {
      if (scr) E.stopLoading(scr);
      const msg = (e && e.message && e.message !== 'nofile') ? e.message : 'No se pudo abrir el archivo del libro.';
      E.toast(msg, { action: 'Ir a Carpetas', ms: 6000, onAction: function () { E.Router.tab('folders'); } });
    });
  };

  E.Screens.reader = {
    render: function (root, params) {
      const book = E.getBook(params.id);
      if (!book) { E.toast('Ese libro ya no está en tu estantería'); E.Router.back(); return {}; }
      const content = E.BookFile ? E.BookFile.contentOf(book) : book.content;
      if (!content) { E.toast('«' + (book.title || 'Este libro') + '» aún no tiene archivo en este móvil. Añádelo de nuevo desde Carpetas.'); E.Router.back(); return {}; }

      const st = E.S.settings.reader = E.S.settings.reader || { size: 20, theme: 'sepia', turn: 'flip' };
      if (!st.size) st.size = 19; if (!st.theme) st.theme = 'sepia'; if (!st.turn) st.turn = 'flip';
      if (!st.font) st.font = 'newsreader'; if (!st.margin) st.margin = 'normal'; if (!st.lh) st.lh = 'normal'; if (!st.mode) st.mode = 'paginated';
      const fixed = content.type === 'fixed';
      const kind = fixed ? (content.kind || 'pdf') : 'reflow';
      if (fixed && kind !== 'cbr' && !E.BookFile.fileOf(book)) { E.toast('El archivo de este libro no está disponible. Vuelve a añadirlo desde Carpetas.'); E.Router.back(); return {}; }

      let page = 0, total = 1, vw = 0, vh = 0;
      let chapters = fixed ? [] : (content.chapters || []);
      let chapterStart = [], chapterPages = [];
      let anim = null, queued = 0, animTimer = null, animStop = null;
      let saveTimer = null, destroyed = false, mq = null, mqHandler = null;
      let pdfDoc = null, pdfTask = null, zip = null, cbzNames = [], cbzUrl = null, cbzToken = 0;
      let startLoc = (book.progress && book.progress.loc) || null;
      let anns = [], sel = null, menuDown = false, menuEl = null, plain = [], hitTimer = 0, scrollRaf = 0;
      const isScroll = function () { return !fixed && st.mode === 'scroll'; };
      function applyReaderClasses() {
        ['font-newsreader', 'font-fraunces', 'font-inter', 'm-narrow', 'm-normal', 'm-wide', 'lh-compact', 'lh-normal', 'lh-wide', 'scrollmode'].forEach(function (c) { root.classList.remove(c); });
        if (fixed) return;
        root.classList.add('font-' + st.font, 'm-' + st.margin, 'lh-' + st.lh);
        if (st.mode === 'scroll') root.classList.add('scrollmode');
      }

      root.className = 'screen reader ' + effTheme(st.theme) + (fixed ? ' fixed' : '') + (fixed ? '' : ' font-' + st.font + ' m-' + st.margin + ' lh-' + st.lh + (st.mode === 'scroll' ? ' scrollmode' : ''));
      root.innerHTML =
        '<div class="page">' +
          '<div class="runhead"><span>' + E.esc(book.title) + '</span><span>' + E.esc(book.author || '') + '</span></div>' +
          (fixed ? '<div class="viewport"><div class="fx" id="fx"></div></div>'
                 : '<div class="viewport"><div class="flow read" style="--fs:' + st.size + 'px"></div></div><div class="folio">1</div>') +
        '</div>' +
        '<div class="r-top"><button class="r-btn" id="rBack" aria-label="Salir del libro" title="Salir del libro">' + E.ic('chevL') + '</button>' +
          '<div class="r-clock" data-clock aria-hidden="true">' + E.fmtTime(Date.now()) + '</div>' +
          '<div class="r-right">' + (fixed ? '' : '<button class="r-btn" id="rFind" aria-label="Buscar en el libro" title="Buscar en el libro">' + E.ic('search') + '</button>') + (fixed ? '' : '<button class="aa" id="rAa" aria-label="Ajustes de lectura">Aa</button>') +
          (fixed ? '' : '<button class="r-btn" id="rBm" aria-label="Marcapáginas" aria-pressed="false" title="Marcapáginas">' + E.ic('bookmark') + '</button>') + '</div></div>' +
        '<div class="r-bot">' +
          '<button class="r-btn r-pg prev" id="rPrev" aria-label="Página anterior" title="Página anterior">' + E.ic('chevL') + '</button>' +
          '<button class="r-btn r-pg next" id="rNext" aria-label="Página siguiente" title="Página siguiente">' + E.ic('chevR') + '</button>' +
          '<div class="labels"><span id="rLabL">1 de 1 páginas</span><span id="rLabR">0 % leído</span></div><div class="track"><span id="rTrack" style="width:0%"></span></div></div>' +
        '<div class="curl"><svg viewBox="0 0 64 64"><defs><linearGradient id="foldG" x1="0" y1="1" x2="1" y2="0"><stop offset="0" class="f1"/><stop offset=".55" class="f2"/><stop offset="1" class="f3"/></linearGradient></defs><path d="M0 64 L64 0 L64 64 Z" fill="url(#foldG)"/><path d="M0 64 L64 0" class="fl" stroke-width="1" fill="none"/></svg></div>';

      const $ = function (s) { return root.querySelector(s); };
      const viewport = $('.viewport');
      const flow = $('.flow');
      const fx = $('#fx');
      const folio = $('.folio');
      const labL = $('#rLabL'), labR = $('#rLabR'), track = $('#rTrack');
      const bmBtn = $('#rBm');
      const prevBtn = $('#rPrev'), nextBtn = $('#rNext');

      /* ---------- tema ---------- */
      function applyTheme() {
        const t = effTheme(st.theme);
        root.classList.remove('sepia', 'white', 'dark');
        root.classList.add(t);
        document.getElementById('app').classList.toggle('dark-reader', t === 'dark');
      }
      mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
      mqHandler = function () { if (st.theme === 'auto') applyTheme(); };
      if (mq) { if (mq.addEventListener) mq.addEventListener('change', mqHandler); else if (mq.addListener) mq.addListener(mqHandler); }

      /* ---------- capítulos ---------- */
      function chapterOf(p) {
        let ch = 0;
        for (let i = 0; i < chapterStart.length; i++) { if (chapterStart[i] <= p) ch = i; else break; }
        return ch;
      }
      function locOf(p) {
        const ch = chapterOf(p);
        const s = chapterStart[ch], e = ch + 1 < chapterStart.length ? chapterStart[ch + 1] : total;
        const pages = Math.max(1, e - s);
        return { chapter: ch, frac: E.clamp((p - s) / pages, 0, 1) };
      }
      function pageOf(loc) {
        if (!loc) return 0;
        const ch = E.clamp(loc.chapter || 0, 0, Math.max(0, chapters.length - 1));
        const s = chapterStart[ch] || 0;
        const e = ch + 1 < chapterStart.length ? chapterStart[ch + 1] : total;
        const pages = Math.max(1, e - s);
        return E.clamp(s + Math.round((loc.frac || 0) * pages), 0, total - 1);
      }

      /* ---------- interfaz (folio, barra inferior) ---------- */
      function updateChrome() {
        const pct = E.clamp(Math.round((page + 1) / total * 100), 0, 100);
        if (folio) folio.textContent = String(page + 1);
        labL.textContent = (page + 1) + ' de ' + total + ' ' + E.plural(total, 'página', 'páginas');
        labR.textContent = pct + ' % leído';
        track.style.width = pct + '%';
        if (prevBtn) prevBtn.disabled = page <= 0;
        if (nextBtn) nextBtn.disabled = page >= total - 1;
        if (bmBtn && !fixed) { const on = bmOnPage(); bmBtn.classList.toggle('on', on); bmBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); bmBtn.setAttribute('aria-label', on ? 'Quitar marcapáginas' : 'Marcapáginas'); }
      }

      function tx(p) { return 'translateX(' + (-p * vw) + 'px)'; }
      function setFlow(p, instant) {
        if (!flow) return;
        if (isScroll()) { viewport.scrollTop = p * vh; return; }
        if (instant) flow.classList.add('nt');
        flow.style.transform = tx(p);
      }
      function scrollToPage(p) {
        try { viewport.scrollTo({ top: p * vh, behavior: 'smooth' }); } catch (e) { viewport.scrollTop = p * vh; }
      }
      function onScroll() {
        if (destroyed || !isScroll() || scrollRaf) return;
        scrollRaf = raf(function () {
          scrollRaf = 0;
          if (destroyed || !isScroll()) return;
          const p = E.clamp(Math.round(viewport.scrollTop / Math.max(1, vh)), 0, total - 1);
          if (p !== page) { page = p; updateChrome(); commit(); }
        });
      }

      /* ---------- progreso ---------- */
      function commit(save) {
        updateChrome();
        if (fixed) { /* nada más */ }
        const loc = fixed ? { page: page, frac: total > 1 ? page / total : 0 } : locOf(page);
        const pct = E.clamp(Math.round((page + 1) / total * 100), 0, 100);
        const ch = fixed ? 0 : chapterOf(page);
        const prog = {
          percent: pct, page: page + 1, total: total,
          chapter: ch, chapterTitle: fixed ? '' : (chapters[ch] ? chapters[ch].title : ''),
          chapterNum: ch + 1, loc: loc, updatedAt: Date.now()
        };
        if (!fixed && total <= 1) prog.loc = { chapter: 0, frac: 0 };
        book.progress = prog;
        book.lastReadAt = Date.now();
        if (book.status === 'porleer' || book.status === 'proximo') book.status = 'leyendo';
        if (page >= total - 1 && book.status === 'leyendo') book.status = 'leido';
        clearTimeout(saveTimer);
        if (save === false) return;
        saveTimer = setTimeout(function () { E.putBook(book).catch(function () {}); }, 200);
      }

      /* ---------- marcador ---------- */
      function bmPage() {
        const bm = book.bookmark;
        if (!bm) return -1;
        if (fixed) return bm.page || 0;
        return pageOf({ chapter: bm.chapter, frac: bm.frac });
      }
      function bmOnPage() { return Math.abs(bmPage() - page) <= 0; }
      function toggleBookmark() {
        if (bmOnPage()) {
          delete book.bookmark;
          E.putBook(book).catch(function () {});
          E.toast('Marcador quitado', { cls: 'reader-toast' });
        } else {
          const loc = fixed ? { page: page } : locOf(page);
          const ch = fixed ? 0 : chapterOf(page);
          book.bookmark = { page: page, total: total, chapter: loc.chapter, frac: loc.frac, label: fixed ? '' : (chapters[ch] ? chapters[ch].title : ''), ts: Date.now() };
          E.putBook(book).catch(function () {});
          E.toast('Marcador guardado · página ' + (page + 1), { cls: 'reader-toast' });
        }
        updateChrome();
      }

      /* ---------- paginación (reflow) ---------- */
      async function paginate(keepLoc) {
        if (fixed) return;
        try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* nada */ }
        if (destroyed) return;
        vw = Math.max(120, viewport.clientWidth);
        vh = Math.max(120, viewport.clientHeight);
        flow.classList.add('nt');
        flow.style.setProperty('--fs', st.size + 'px');
        const sections = flow.querySelectorAll('.chapter');
        chapterStart = [];
        if (isScroll()) {
          // desplazamiento continuo: el flujo es una columna normal y la «página» es una pantalla de alto
          flow.style.width = ''; flow.style.columnWidth = ''; flow.style.transform = '';
          void flow.offsetHeight;
          for (let i = 0; i < sections.length; i++) chapterStart.push(Math.max(0, Math.round(sections[i].offsetTop / vh)));
          total = Math.max(1, Math.ceil(viewport.scrollHeight / vh));
        } else {
          flow.style.width = vw + 'px';
          flow.style.columnWidth = vw + 'px';
          // forzar cálculo
          void flow.offsetWidth;
          for (let i = 0; i < sections.length; i++) {
            chapterStart.push(Math.max(0, Math.round(sections[i].offsetLeft / vw)));
          }
          let end = flow.querySelector('.endmark');
          if (!end) { end = document.createElement('div'); end.className = 'endmark'; flow.appendChild(end); }
          const endLeft = end.offsetLeft;
          total = Math.max(1, Math.round(endLeft / vw) + 1);
        }
        // corregir capítulos que caen más allá del total
        chapterStart = chapterStart.map(function (v) { return E.clamp(v, 0, total - 1); });
        for (let i = 1; i < chapterStart.length; i++) if (chapterStart[i] < chapterStart[i - 1]) chapterStart[i] = chapterStart[i - 1];
        chapterPages = chapterStart.map(function (s, i) { const e = i + 1 < chapterStart.length ? chapterStart[i + 1] : total; return Math.max(1, e - s); });
        page = E.clamp(keepLoc ? pageOf(keepLoc) : page, 0, total - 1);
        flow.classList.add('nt');
        if (isScroll()) viewport.scrollTop = page * vh; else flow.style.transform = tx(page);
      }

      /* ---------- hojas para animar ---------- */
      function makeLeaf(p) {
        const leaf = document.createElement('div');
        leaf.className = 'leaf';
        const c = flow.cloneNode(true);
        c.classList.add('clone');
        c.removeAttribute('id');
        c.style.width = vw + 'px';
        c.style.columnWidth = vw + 'px';
        c.style.height = vh + 'px';
        c.style.setProperty('--fs', st.size + 'px');
        c.style.transform = tx(p);
        leaf.appendChild(c);
        leaf.style.transform = 'rotateY(0deg)';
        leaf.style.setProperty('--shade', '0');
        return leaf;
      }

      function finishAnim() {
        anim = null;
        commit();
        if (queued) { const d = queued; queued = 0; turn(d); }
      }

      function animateLeaf(leaf, fromRot, toRot, dur, done) {
        const t0 = performance.now();
        let stopped = false;
        animStop = function () { stopped = true; };
        function step(now) {
          if (stopped || destroyed) return;
          const t = Math.min(1, (now - t0) / dur);
          const e = easeInOut(t);
          const rot = fromRot + (toRot - fromRot) * e;
          leaf.style.transform = 'rotateY(' + rot.toFixed(2) + 'deg)';
          leaf.style.setProperty('--shade', (Math.sin(t * Math.PI) * 0.85).toFixed(3));
          if (t < 1) raf(step); else done();
        }
        raf(step);
      }

      function doFlip(from, to) {
        const back = to < from;
        const leaf = makeLeaf(back ? to : from);
        const fromRot = back ? -180 : 0, toRot = back ? 0 : -180;
        leaf.style.transform = 'rotateY(' + fromRot + 'deg)';
        viewport.appendChild(leaf);
        page = to;
        setFlow(page, true);
        anim = { type: 'flip' };
        animateLeaf(leaf, fromRot, toRot, FLIP_MS, function () {
          leaf.remove();
          finishAnim();
        });
      }

      function doSlide(from, to) {
        page = to;
        flow.classList.remove('nt');
        flow.style.transform = tx(page);
        anim = { type: 'slide' };
        animStop = null;
        animTimer = setTimeout(function () { animTimer = null; finishAnim(); }, SLIDE_MS);
      }

      function doFade(from, to) {
        const leaf = makeLeaf(to);
        leaf.style.opacity = '0';
        leaf.style.transform = 'none';
        viewport.appendChild(leaf);
        page = to;
        setFlow(page, true);
        anim = { type: 'fade' };
        const t0 = performance.now();
        let stopped = false;
        animStop = function () { stopped = true; };
        (function step(now) {
          if (stopped || destroyed) return;
          const t = Math.min(1, (now - t0) / FADE_MS);
          leaf.style.opacity = easeOut(t).toFixed(3);
          if (t < 1) raf(step); else { leaf.remove(); finishAnim(); }
        })(performance.now());
      }

      function bounce(dir) {
        if (!flow || isScroll()) return;
        const base = tx(page);
        const d = dir > 0 ? -10 : 10;
        try {
          flow.animate([{ transform: base }, { transform: 'translateX(' + (-page * vw + d) + 'px)' }, { transform: base }], { duration: 220, easing: 'ease-out' });
        } catch (e) { /* sin animación */ }
      }

      function turn(dir) {
        if (isScroll()) {
          const to = E.clamp(page + dir, 0, total - 1);
          if (to === page) return;
          page = to;
          scrollToPage(page);
          return;
        }
        if (anim) { queued = dir; return; }
        const to = E.clamp(page + dir, 0, total - 1);
        if (to === page) { bounce(dir); return; }
        if (fixed) { page = to; renderFixed(); finishAnim(); return; }
        if (st.turn === 'slide') doSlide(page, to);
        else if (st.turn === 'fade') doFade(page, to);
        else doFlip(page, to);
      }

      function jumpTo(p, opts) {
        opts = opts || {};
        if (anim) { cancelAnim(); }
        p = E.clamp(p, 0, total - 1);
        page = p;
        if (fixed) { renderFixed(); }
        else if (isScroll()) { viewport.scrollTop = page * vh; }
        else setFlow(page, true);
        if (opts.commit !== false) commit();
      }

      function cancelAnim() {
        if (animStop) { animStop(); animStop = null; }
        if (animTimer) { clearTimeout(animTimer); animTimer = null; }
        viewport.querySelectorAll('.leaf').forEach(function (l) { l.remove(); });
        anim = null; queued = 0;
      }

      /* ---------- hojas de ajustes / índice ---------- */
      function sliderUI(el, v) {
        const pct = E.clamp((v - SIZE_MIN) / (SIZE_MAX - SIZE_MIN) * 100, 0, 100);
        el.querySelector('.fill').style.width = pct + '%';
        el.querySelector('.knob').style.left = pct + '%';
      }

      function openSettings() {
        const cur = st.size;
        const seg = function (attr, list, val) {
          return '<div class="seg">' + list.map(function (o) { return '<button class="seg-b' + (val === o[0] ? ' on' : '') + (o[2] ? ' ' + o[2] : '') + '" data-' + attr + '="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
        };
        const sheetHTML =
          '<div class="sheet-head"><h2 class="serif">Ajustes de lectura</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div class="preview"><small>Vista previa</small><p id="pvText" style="font-size:' + (cur - 1) + 'px">Un faro no es una luz: es una promesa.</p></div>' +
          '<div class="sec"><div class="sec-head"><label>Tamaño de letra</label><span class="pill-val" id="pvSize">' + cur + ' pt</span></div>' +
          '<div class="slider-row"><span class="a-s">A</span><div class="slider" id="pvSlider"><div class="trk"></div><div class="fill"></div><div class="knob"></div><div class="ticks"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div><span class="a-l">A</span></div></div>' +
          '<div class="sec"><div class="sec-head"><label>Tipografía</label></div>' + seg('font', [['newsreader', 'Newsreader', 'serif'], ['fraunces', 'Fraunces', 'serif'], ['inter', 'Inter', 'sans']], st.font) + '</div>' +
          '<div class="sec"><div class="sec-head"><label>Márgenes</label></div>' + seg('margin', [['narrow', 'Estrecho'], ['normal', 'Normal'], ['wide', 'Amplio']], st.margin) + '</div>' +
          '<div class="sec"><div class="sec-head"><label>Interlineado</label></div>' + seg('lh', [['compact', 'Compacto'], ['normal', 'Normal'], ['wide', 'Amplio']], st.lh) + '</div>' +
          '<div class="sec"><div class="sec-head"><label>Modo de lectura</label></div>' + seg('mode', [['paginated', 'Paginado'], ['scroll', 'Desplazamiento']], st.mode) + '</div>' +
          '<div class="sec"><div class="sec-head"><label>Tema</label></div><div class="themes" id="pvThemes">' +
            [['sepia', 'Sepia'], ['white', 'Blanco'], ['dark', 'Negro'], ['auto', 'Automático']].map(function (t) {
              return '<button class="theme' + (st.theme === t[0] ? ' on' : '') + '" data-theme="' + t[0] + '"><div class="sw ' + t[0] + '">' + (t[0] === 'auto' ? '<span>Aa</span>' : 'Aa') + '<span class="tick">' + E.ic('check') + '</span></div><label>' + t[1] + '</label></button>';
            }).join('') + '</div></div>' +
          '<div class="sec"><div class="sec-head"><label>Paso de página</label></div><div class="turns" id="pvTurns">' +
            [['flip', 'turn', 'Voltear página'], ['slide', 'swipe', 'Deslizar'], ['fade', 'fade', 'Fundido']].map(function (t) {
              return '<button class="turn' + (st.turn === t[0] ? ' on' : '') + '" data-turn="' + t[0] + '">' + E.ic(t[1]) + t[2] + '</button>';
            }).join('') + '</div></div>' +
          '<div class="sec"><div class="sec-head"><label>Anotaciones y búsqueda</label></div>' +
            '<button class="opt" data-rset="ann"><span class="oi">' + E.ic('marker') + '</span><span class="ot"><b>Anotaciones</b><small>' + anns.length + ' ' + E.plural(anns.length, 'anotación', 'anotaciones') + ' en este libro</small></span>' + E.ic('chevR') + '</button>' +
            '<button class="opt" data-rset="find"><span class="oi">' + E.ic('search') + '</span><span class="ot"><b>Buscar en el libro</b><small>Palabra o frase en todos los capítulos</small></span>' + E.ic('chevR') + '</button></div>' +
          '<div class="sheet-foot"></div>';
        const sh = E.openSheet(sheetHTML, { cls: 'reader-settings' });
        if (!sh) return;
        const slider = sh.el.querySelector('#pvSlider');
        const pvText = sh.el.querySelector('#pvText'), pvSize = sh.el.querySelector('#pvSize');
        sliderUI(slider, cur);

        async function reflow() {
          if (fixed) return;
          const keep = locOf(page);
          cancelAnim();
          await paginate(keep);
          setFlow(page, true);
          updateChrome();
          commit();
        }

        let rafPending = false, pendingSize = cur;
        function applySize(v) {
          pendingSize = v;
          if (rafPending) return;
          rafPending = true;
          raf(async function () {
            rafPending = false;
            const size = pendingSize;
            st.size = size;
            pvSize.textContent = size + ' pt';
            pvText.style.fontSize = (size - 1) + 'px';
            sliderUI(slider, size);
            E.saveSettings();
            if (fixed) return;
            await reflow();
          });
        }
        function valueFromX(clientX) {
          const r = slider.getBoundingClientRect();
          const f = E.clamp((clientX - r.left) / r.width, 0, 1);
          return Math.round(SIZE_MIN + f * (SIZE_MAX - SIZE_MIN));
        }
        let sliding = false;
        slider.addEventListener('pointerdown', function (e) { sliding = true; try { slider.setPointerCapture(e.pointerId); } catch (err) { /* nada */ } applySize(valueFromX(e.clientX)); e.preventDefault(); });
        slider.addEventListener('pointermove', function (e) { if (sliding) applySize(valueFromX(e.clientX)); });
        slider.addEventListener('pointerup', function () { sliding = false; });
        slider.addEventListener('pointercancel', function () { sliding = false; });

        sh.el.querySelectorAll('[data-theme]').forEach(function (b) {
          b.addEventListener('click', function () {
            st.theme = b.dataset.theme; E.saveSettings(); applyTheme();
            sh.el.querySelectorAll('.theme').forEach(function (x) { x.classList.toggle('on', x === b); });
          });
        });
        sh.el.querySelectorAll('[data-turn]').forEach(function (b) {
          b.addEventListener('click', function () {
            st.turn = b.dataset.turn; E.saveSettings();
            sh.el.querySelectorAll('.turn').forEach(function (x) { x.classList.toggle('on', x === b); });
            if (flow) flow.classList.add('nt');
          });
        });
        [['font', 'font'], ['margin', 'margin'], ['lh', 'lh'], ['mode', 'mode']].forEach(function (pair) {
          const attr = pair[0];
          sh.el.querySelectorAll('[data-' + attr + ']').forEach(function (b) {
            b.addEventListener('click', function () {
              const v = b.dataset[attr];
              if (st[attr] === v) return;
              st[attr] = v; E.saveSettings();
              sh.el.querySelectorAll('[data-' + attr + ']').forEach(function (x) { x.classList.toggle('on', x === b); });
              applyReaderClasses();
              if (attr === 'mode' && v === 'scroll') { try { viewport.scrollTop = 0; } catch (e) { /* nada */ } }
              reflow();
            });
          });
        });
        sh.el.querySelectorAll('[data-rset]').forEach(function (b) {
          b.addEventListener('click', function () {
            const what = b.dataset.rset;
            sh.close();
            if (what === 'ann') openAnnotations(); else openFind();
          });
        });
      }

      function openToc() {
        if (fixed || !chapters.length) return;
        const cur = chapterOf(page);
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Índice</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div style="margin-top:6px">' + chapters.map(function (c, i) {
            return '<button class="opt" data-ch="' + i + '"><span class="oi">' + E.ic('bookopen') + '</span><span class="ot"><b>' + E.esc(c.title || ('Capítulo ' + (i + 1))) + '</b><small>' + (c.kicker && c.kicker !== c.title ? E.esc(c.kicker) + ' · ' : '') + 'pág. ' + ((chapterStart[i] || 0) + 1) + '</small></span>' + (i === cur ? '<span class="pill-val">Aquí</span>' : '') + '</button>';
          }).join('') + '</div>' +
          '<button class="opt" data-act="ann" style="margin-top:6px;border-top:1px solid rgba(227,211,187,.7)"><span class="oi">' + E.ic('marker') + '</span><span class="ot"><b>Anotaciones</b><small>' + anns.length + ' ' + E.plural(anns.length, 'anotación', 'anotaciones') + ' · resaltados, notas y traducciones</small></span>' + E.ic('chevR') + '</button>' +
          '<button class="opt" data-act="ficha"><span class="oi">' + E.ic('note') + '</span><span class="ot"><b>Ficha del libro</b><small>Valoración, estado y datos</small></span>' + E.ic('chevR') + '</button>' +
          '<div class="sheet-foot"></div>', { cls: 'toc-sheet' });
        if (!sh) return;
        const fb = sh.el.querySelector('[data-act="ficha"]');
        if (fb) fb.addEventListener('click', function () { sh.close(); E.Router.go('ficha', { id: book.id }); });
        const ab = sh.el.querySelector('[data-act="ann"]');
        if (ab) ab.addEventListener('click', function () { sh.close(); openAnnotations(); });
        sh.el.querySelectorAll('[data-ch]').forEach(function (b) {
          b.addEventListener('click', function () {
            const i = +b.dataset.ch; sh.close();
            jumpTo(chapterStart[i] || 0);
          });
        });
      }

      /* ---------- v2.0 · texto plano por capítulo, selección y menú contextual ---------- */
      function plainOf(c) {
        const d = document.createElement('div');
        d.innerHTML = c.html || '';
        return d.textContent || '';
      }
      function bodyOf(ch) {
        const list = flow ? flow.querySelectorAll('.chapter .body') : [];
        return list[ch] || null;
      }
      function offsetIn(body, node, off) {
        try {
          const r = document.createRange();
          r.selectNodeContents(body);
          r.setEnd(node, off);
          return r.toString().length;
        } catch (e) { return 0; }
      }
      function chapterOfNode(node) {
        const el = node && (node.nodeType === 1 ? node : node.parentElement);
        const sec = el && el.closest ? el.closest('.chapter') : null;
        return sec ? +sec.dataset.ch : -1;
      }
      function pointAt(body, off) {
        const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, null);
        let pos = 0, n;
        while ((n = walker.nextNode())) {
          const len = n.nodeValue.length;
          if (off <= pos + len) return { node: n, off: Math.max(0, off - pos) };
          pos += len;
        }
        return null;
      }
      function pageOfOffset(ch, off) {
        const body = bodyOf(ch);
        const p = body ? pointAt(body, off) : null;
        if (!p) return chapterStart[ch] || 0;
        try {
          const r = document.createRange();
          r.setStart(p.node, p.off);
          r.setEnd(p.node, Math.min(p.node.nodeValue.length, p.off + 1));
          const rect = r.getBoundingClientRect();
          if (isScroll()) return E.clamp(Math.round((rect.top + viewport.scrollTop - flow.offsetTop) / Math.max(1, vh)), 0, total - 1);
          const fr = flow.getBoundingClientRect();
          const sc = E.scale || 1;
          return E.clamp(Math.round((rect.left - fr.left) / sc / Math.max(1, vw)), 0, total - 1);   // el flujo está desplazado a la página actual: la resta ya da la página absoluta
        } catch (e) { return chapterStart[ch] || 0; }
      }
      function readSelection() {
        const s = window.getSelection ? window.getSelection() : null;
        if (!s || s.rangeCount === 0 || s.isCollapsed) return null;
        const text = String(s).toString().replace(/\s+/g, ' ').trim();
        if (text.length < 2) return null;
        const r = s.getRangeAt(0);
        const ch = chapterOfNode(r.startContainer);
        if (ch < 0) return null;
        const body = bodyOf(ch);
        if (!body || !body.contains(r.startContainer)) return null;
        const a = offsetIn(body, r.startContainer, r.startOffset);
        let b = body.contains(r.endContainer) ? offsetIn(body, r.endContainer, r.endOffset) : plain[ch].length;
        b = Math.min(b, plain[ch].length);
        if (b <= a) return null;
        return { ch: ch, start: a, end: b, quote: plain[ch].slice(a, b).replace(/\s+/g, ' ').trim(), rect: r.getBoundingClientRect() };
      }
      function selMenuEl() {
        if (menuEl) return menuEl;
        menuEl = document.createElement('div');
        menuEl.className = 'selmenu';
        menuEl.hidden = true;
        menuEl.innerHTML =
          '<div class="sm-colors">' +
            [['yellow', 'Amarillo'], ['green', 'Verde'], ['blue', 'Azul'], ['pink', 'Rosa']].map(function (c) { return '<button class="sm-dot c-' + c[0] + '" data-hl="' + c[0] + '" aria-label="Resaltar en ' + c[1] + '" title="Resaltar en ' + c[1] + '"></button>'; }).join('') +
          '</div>' +
          '<div class="sm-acts">' +
            '<button data-sm="note">' + E.ic('note') + '<span>Nota</span></button>' +
            '<button data-sm="copy">' + E.ic('copy') + '<span>Copiar</span></button>' +
          '</div>';
        root.appendChild(menuEl);
        menuEl.addEventListener('pointerdown', function () { menuDown = true; setTimeout(function () { menuDown = false; }, 700); });
        menuEl.addEventListener('click', function (e) {
          const b = e.target.closest ? e.target.closest('button') : null;
          if (!b || !sel) return;
          const cur = sel;
          if (b.dataset.hl) { hideSelMenu(true); addHighlight(cur, b.dataset.hl); }
          else if (b.dataset.sm === 'note') { hideSelMenu(true); addHighlight(cur, 'yellow', 'note', true); }
          else if (b.dataset.sm === 'copy') { hideSelMenu(true); E.copyText(cur.quote).then(function (ok) { E.toast(ok ? 'Texto copiado' : 'No se pudo copiar', { cls: 'reader-toast' }); }); }
          else if (b.dataset.sm === 'tr') { hideSelMenu(true); openTranslateBrief(cur); }
        });
        return menuEl;
      }
      function hideSelMenu(keepSel) {
        if (menuEl) menuEl.hidden = true;
        if (!keepSel) sel = null;
      }
      function showSelMenu(s) {
        sel = s;
        const el = selMenuEl();
        const acts = el.querySelector('.sm-acts');
        const hasTr = !!acts.querySelector('[data-sm="tr"]');
        const wantTr = !!(E.OpenRouter && E.OpenRouter.keyAvailable);
        if (wantTr && !hasTr) {
          const b = document.createElement('button');
          b.dataset.sm = 'tr';
          b.innerHTML = E.ic('lang') + '<span>Traducir</span>';
          acts.insertBefore(b, acts.querySelector('[data-sm="copy"]'));
        }
        if (!wantTr && hasTr) acts.querySelector('[data-sm="tr"]').remove();
        el.hidden = false;
        const rr = root.getBoundingClientRect();
        const sc = E.scale || 1;
        const mw = el.offsetWidth || 230, mh = el.offsetHeight || 88;
        const rw = root.clientWidth || 390;
        let x = ((s.rect.left + s.rect.right) / 2 - rr.left) / sc - mw / 2;
        x = E.clamp(x, 8, Math.max(8, rw - mw - 8));
        let y = (s.rect.top - rr.top) / sc - mh - 10;
        if (y < 56) y = (s.rect.bottom - rr.top) / sc + 10;
        el.style.left = Math.round(x) + 'px';
        el.style.top = Math.round(y) + 'px';
      }
      const selHandler = E.debounce(function () {
        if (destroyed || fixed || menuDown) return;
        const s = readSelection();
        if (!s) { if (sel && !menuDown) hideSelMenu(); return; }
        if (sel && menuEl && !menuEl.hidden && sel.ch === s.ch && sel.start === s.start && sel.end === s.end) return;
        showSelMenu(s);
      }, 180);

      /* ---------- v2.0 · anotaciones: resaltados, notas y traducciones ---------- */
      function sortAnns() { anns.sort(function (a, b) { return (a.chapter - b.chapter) || (((a.locator && a.locator.start) || 0) - ((b.locator && b.locator.start) || 0)); }); }
      function loadAnns() { anns = E.annotationsOf(book.id).slice(); sortAnns(); }
      function wrapRange(body, start, end, make) {
        const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, null);
        const nodes = []; let pos = 0, n;
        while ((n = walker.nextNode())) { nodes.push({ node: n, s: pos, e: pos + n.nodeValue.length }); pos += n.nodeValue.length; }
        const targets = [];
        nodes.forEach(function (t) {
          if (t.e <= start || t.s >= end) return;
          const a = Math.max(0, start - t.s), b = Math.min(t.node.nodeValue.length, end - t.s);
          if (b <= a) return;
          let node = t.node;
          if (a > 0) node = node.splitText(a);
          if (b - a < node.nodeValue.length) node.splitText(b - a);
          targets.push(node);
        });
        targets.forEach(function (node) { const m = make(); node.parentNode.insertBefore(m, node); m.appendChild(node); });
        return targets;
      }
      function unwrapEls(list) {
        list.forEach(function (m) { const p = m.parentNode; if (!p) return; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); });
      }
      function clearMarks() {
        if (!flow) return;
        flow.querySelectorAll('mark.hl, mark.hit').forEach(function (m) { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); });
        flow.querySelectorAll('.chapter .body').forEach(function (b) { b.normalize(); });
      }
      function applyMarks() {
        if (fixed || !flow) return;
        clearMarks();
        anns.forEach(function (a) {
          if (a.chapter == null || a.chapter < 0 || !a.locator) return;
          const body = bodyOf(a.chapter); if (!body) return;
          try {
            wrapRange(body, a.locator.start, a.locator.end, function () {
              const m = document.createElement('mark');
              m.className = 'hl c-' + (a.color || 'yellow') + (a.note ? ' has-note' : '') + (a.type === 'note' ? ' is-note' : '') + (a.type === 'translation' ? ' is-tr' : '');
              m.dataset.ann = a.id;
              return m;
            });
          } catch (e) { /* nada */ }
        });
      }
      async function refreshMarks() {
        if (fixed) return;
        const keep = locOf(page);
        applyMarks();
        await paginate(keep);
        setFlow(page, true);
        updateChrome();
      }
      function addHighlight(cur, color, type, edit) {
        const now = Date.now();
        const ann = { id: E.uid(), bookId: book.id, chapter: cur.ch, locator: { start: cur.start, end: cur.end }, quote: cur.quote, color: color || 'yellow', note: '', type: type || 'highlight', createdAt: now, updatedAt: now };
        E.saveAnnotation(ann).then(function () {
          anns.push(ann); sortAnns();
          try { const g = window.getSelection && window.getSelection(); if (g && g.removeAllRanges) g.removeAllRanges(); } catch (e) { /* nada */ }
          refreshMarks();
          if (edit) openAnnEditor(ann.id, true);
          else E.toast('Resaltado guardado', { cls: 'reader-toast', action: 'Añadir nota', ms: 3400, onAction: function () { openAnnEditor(ann.id, true); } });
        }).catch(function () { E.toast('No se pudo guardar la anotación', { cls: 'reader-toast' }); });
      }
      function openAnnEditor(id, focusNote) {
        const ann = anns.find(function (a) { return a.id === id; });
        if (!ann) return;
        const chTitle = (chapters[ann.chapter] && chapters[ann.chapter].title) || ('Capítulo ' + (ann.chapter + 1));
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">' + (ann.type === 'translation' ? 'Traducción guardada' : 'Anotación') + '</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div class="ann-quote serif">' + E.esc(ann.quote || '') + '</div>' +
          '<div class="ann-meta">' + E.esc(chTitle) + '</div>' +
          '<div class="sec"><div class="sec-head"><label>Nota</label></div><textarea class="field ann-note" id="annNote" rows="5" placeholder="Escribe una nota…">' + E.esc(ann.note || '') + '</textarea></div>' +
          '<div class="sec"><div class="sec-head"><label>Color</label></div><div class="ann-colors">' +
            [['yellow', 'Amarillo'], ['green', 'Verde'], ['blue', 'Azul'], ['pink', 'Rosa']].map(function (c) { return '<button class="sm-dot c-' + c[0] + (ann.color === c[0] ? ' on' : '') + '" data-anncol="' + c[0] + '" aria-label="' + c[1] + '" title="' + c[1] + '"></button>'; }).join('') +
          '</div></div>' +
          '<div class="sheet-foot"><button class="btn-ghost" id="annDel">' + E.ic('trash') + ' Borrar</button><button class="btn-primary" id="annSave">' + E.ic('check') + ' Guardar</button></div>', { cls: 'ann-sheet' });
        if (!sh) return;
        let color = ann.color || 'yellow';
        sh.el.querySelectorAll('[data-anncol]').forEach(function (b) {
          b.addEventListener('click', function () { color = b.dataset.anncol; sh.el.querySelectorAll('[data-anncol]').forEach(function (x) { x.classList.toggle('on', x === b); }); });
        });
        const ta = sh.el.querySelector('#annNote');
        if (focusNote) setTimeout(function () { try { ta.focus(); } catch (e) { /* nada */ } }, 280);
        sh.el.querySelector('#annSave').addEventListener('click', function () {
          ann.note = ta.value.trim(); ann.color = color; ann.updatedAt = Date.now();
          if (ann.note && ann.type === 'highlight') ann.type = 'note';
          if (!ann.note && ann.type === 'note') ann.type = 'highlight';
          E.saveAnnotation(ann).then(function () { sh.close(); refreshMarks(); E.toast('Anotación guardada', { cls: 'reader-toast' }); });
        });
        sh.el.querySelector('#annDel').addEventListener('click', function () {
          E.removeAnnotation(ann.id).then(function () {
            anns = anns.filter(function (a) { return a.id !== ann.id; });
            sh.close(); refreshMarks(); E.toast('Anotación borrada', { cls: 'reader-toast' });
          });
        });
      }
      function flashAnn(id) {
        flow.querySelectorAll('mark.hl[data-ann="' + id + '"]').forEach(function (m) { m.classList.add('flash'); setTimeout(function () { m.classList.remove('flash'); }, 1900); });
      }
      function openAnnotations() {
        loadAnns();
        const html = '<div class="sheet-head"><h2 class="serif">Anotaciones</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div class="ann-list" id="annList">' + (anns.length ? anns.map(function (a) {
            const ch = (chapters[a.chapter] && chapters[a.chapter].title) || ('Capítulo ' + (a.chapter + 1));
            return '<div class="ann-item" data-ann="' + a.id + '"><span class="ann-dot c-' + (a.color || 'yellow') + '"></span><div class="ann-txt"><p class="serif">' + E.esc((a.quote || '').slice(0, 150)) + '</p>' + (a.note ? '<small class="ann-note-txt">' + E.esc(a.note.slice(0, 170)) + '</small>' : '') + '<small class="ann-src">' + E.esc(ch) + '</small></div><div class="ann-acts"><button class="icb" data-ann-go="' + a.id + '" aria-label="Ir a la anotación" title="Ir">' + E.ic('arrowUR') + '</button><button class="icb" data-ann-edit="' + a.id + '" aria-label="Editar" title="Editar">' + E.ic('edit') + '</button><button class="icb" data-ann-del="' + a.id + '" aria-label="Borrar" title="Borrar">' + E.ic('trash') + '</button></div></div>';
          }).join('') : '<p class="lead">Todavía no hay anotaciones en este libro. Mantén pulsado un texto (o selecciónalo con el ratón) para resaltarlo, añadir una nota o traducirlo.</p>') + '</div><div class="sheet-foot"></div>';
        const sh = E.openSheet(html, { cls: 'ann-panel' });
        if (!sh) return;
        sh.el.querySelectorAll('[data-ann-go]').forEach(function (b) {
          b.addEventListener('click', function () {
            const a = anns.find(function (x) { return x.id === b.dataset.annGo; });
            sh.close();
            if (a) { jumpTo(pageOfOffset(a.chapter, a.locator.start)); flashAnn(a.id); }
          });
        });
        sh.el.querySelectorAll('[data-ann-edit]').forEach(function (b) { b.addEventListener('click', function () { sh.close(); openAnnEditor(b.dataset.annEdit, true); }); });
        sh.el.querySelectorAll('[data-ann-del]').forEach(function (b) {
          b.addEventListener('click', function () {
            const id = b.dataset.annDel;
            E.removeAnnotation(id).then(function () { anns = anns.filter(function (x) { return x.id !== id; }); sh.close(); refreshMarks(); openAnnotations(); E.toast('Anotación borrada', { cls: 'reader-toast' }); });
          });
        });
      }

      /* ---------- v2.0 · búsqueda dentro del libro ---------- */
      function clearHit() {
        if (!flow) return;
        flow.querySelectorAll('mark.hit').forEach(function (m) { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); });
        flow.querySelectorAll('.chapter .body').forEach(function (b) { b.normalize(); });
      }
      function hitAt(ch, off, len) {
        clearHit();
        const body = bodyOf(ch); if (!body) return;
        try { wrapRange(body, off, off + len, function () { const m = document.createElement('mark'); m.className = 'hit'; return m; }); } catch (e) { /* nada */ }
        clearTimeout(hitTimer);
        hitTimer = setTimeout(function () { clearHit(); }, 2800);
      }
      function openFind() {
        if (fixed) return;
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Buscar en el libro</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div class="find-box"><span class="fi">' + E.ic('search') + '</span><input class="field" id="findQ" type="search" placeholder="Palabra o frase" autocomplete="off" spellcheck="false"></div>' +
          '<div class="find-res" id="findRes"><p class="lead">Escribe para buscar en los ' + chapters.length + ' capítulos de «' + E.esc(book.title || '') + '».</p></div><div class="sheet-foot"></div>', { cls: 'find-sheet' });
        if (!sh) return;
        const q = sh.el.querySelector('#findQ'), res = sh.el.querySelector('#findRes');
        const run = E.debounce(function () {
          const raw = q.value.trim();
          const term = raw.toLowerCase();
          if (term.length < 2) { res.innerHTML = '<p class="lead">Escribe al menos dos letras.</p>'; return; }
          const out = [];
          for (let ch = 0; ch < plain.length && out.length < 60; ch++) {
            const t = plain[ch].toLowerCase();
            let i = t.indexOf(term);
            while (i >= 0 && out.length < 60) { out.push({ ch: ch, off: i }); i = t.indexOf(term, i + term.length); }
          }
          if (!out.length) { res.innerHTML = '<p class="lead">No se ha encontrado «' + E.esc(raw) + '» en este libro.</p>'; return; }
          res.innerHTML = '<p class="find-count">' + out.length + (out.length >= 60 ? ' o más' : '') + ' ' + E.plural(out.length, 'resultado', 'resultados') + '</p>' + out.map(function (o, k) {
            const tx0 = plain[o.ch];
            const a = Math.max(0, o.off - 36), b = Math.min(tx0.length, o.off + term.length + 44);
            const pg = pageOfOffset(o.ch, o.off);
            return '<button class="find-item" data-find="' + k + '"><span class="find-snip">' + (a > 0 ? '…' : '') + E.esc(tx0.slice(a, o.off)) + '<b>' + E.esc(tx0.slice(o.off, o.off + term.length)) + '</b>' + E.esc(tx0.slice(o.off + term.length, b)) + (b < tx0.length ? '…' : '') + '</span><small>' + E.esc((chapters[o.ch] && chapters[o.ch].title) || ('Capítulo ' + (o.ch + 1))) + ' · pág. ' + (pg + 1) + '</small></button>';
          }).join('');
          res.querySelectorAll('[data-find]').forEach(function (b) {
            b.addEventListener('click', function () {
              const o = out[+b.dataset.find];
              sh.close();
              jumpTo(pageOfOffset(o.ch, o.off));
              hitAt(o.ch, o.off, term.length);
            });
          });
        }, 220);
        q.addEventListener('input', run);
        setTimeout(function () { try { q.focus(); } catch (e) { /* nada */ } }, 280);
      }

      /* ---------- v2.0 · traducción breve (selección o párrafo) ---------- */
      function blockTextAt(s) {
        const body = bodyOf(s.ch); if (!body) return null;
        const p = pointAt(body, s.start); if (!p) return null;
        let el = p.node.parentElement;
        while (el && el !== body && !/^(P|LI|BLOCKQUOTE|H1|H2|H3|H4|DD|DT|TD)$/.test(el.tagName)) el = el.parentElement;
        if (!el || el === body) return null;
        return { text: String(el.textContent || '').replace(/\s+/g, ' ').trim(), el: el };
      }
      function openTranslateBrief(s) {
        const OR = E.OpenRouter;
        if (!OR || !OR.keyAvailable) { E.toast('Añade tu clave de OpenRouter en Perfil para traducir.', { cls: 'reader-toast' }); return; }
        const cfg = OR.config();
        if (!cfg.model) { E.toast('Elige un modelo de OpenRouter en Perfil.', { cls: 'reader-toast' }); return; }
        const go = function () { openBriefSheet(s); };
        if (!cfg.noticeAck) {
          E.confirmSheet({ title: 'Traducir con OpenRouter', text: 'El texto seleccionado se enviará a OpenRouter (' + cfg.model + ') para traducirlo al ' + OR.langName(cfg.target).toLowerCase() + '. Es un servicio externo: no envíes texto que no quieras compartir.', ok: 'Entendido, traducir', cancel: 'Cancelar' }).then(function (ok) {
            if (!ok) return;
            OR.setConfig({ noticeAck: true });
            go();
          });
        } else go();
      }
      function openBriefSheet(s) {
        const OR = E.OpenRouter;
        const cfg = OR.config();
        const blk = blockTextAt(s);
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Traducción</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div class="tr-note">' + E.ic('lang') + '<span>Se envía a OpenRouter · ' + E.esc(cfg.model) + ' → ' + E.esc(OR.langName(cfg.target)) + '</span></div>' +
          '<div class="tr-orig"><small>Original</small><p class="serif">' + E.esc(s.quote) + '</p></div>' +
          '<div class="tr-out" id="trOut"><small>Traducción</small><p class="serif tr-pend">Traduciendo…</p></div>' +
          '<div class="sheet-foot tr-foot"><button class="btn-ghost" id="trCopy">' + E.ic('copy') + ' Copiar</button>' + (blk && blk.text.length > s.quote.length + 20 ? '<button class="btn-ghost" id="trPara">Párrafo completo</button>' : '') + '<button class="btn-ghost" id="trNote">' + E.ic('note') + ' Guardar como nota</button></div>', { cls: 'tr-sheet' });
        if (!sh) return;
        const out = sh.el.querySelector('#trOut');
        let translated = '', srcText = s.quote;
        function setOut(text, isErr) {
          if (isErr) { out.innerHTML = '<small>Traducción</small><p class="tr-err">' + E.esc(text) + '</p>'; return; }
          translated = text;
          out.innerHTML = '<small>Traducción</small><p class="serif">' + E.esc(text) + '</p>';
        }
        function run(text) {
          srcText = text; translated = '';
          out.innerHTML = '<small>Traducción</small><p class="serif tr-pend">Traduciendo…</p>';
          OR.translateText(text, { target: cfg.target, style: cfg.style }).then(function (t) {
            if (!sh.el.isConnected) return;
            setOut(t);
          }).catch(function (e) {
            if (!sh.el.isConnected) return;
            setOut((e && e.message) || 'No se pudo traducir.', true);
          });
        }
        run(s.quote);
        const para = sh.el.querySelector('#trPara');
        if (para) para.addEventListener('click', function () {
          const t = blk.text; if (!t) return;
          if (t.length > 240) E.confirmSheet({ title: 'Traducir el párrafo completo', text: 'Se enviarán ' + t.length + ' caracteres a OpenRouter.', ok: 'Traducir', cancel: 'Cancelar' }).then(function (ok) { if (ok) run(t); });
          else run(t);
        });
        sh.el.querySelector('#trCopy').addEventListener('click', function () {
          if (!translated) { E.toast('Aún no hay traducción', { cls: 'reader-toast' }); return; }
          E.copyText(translated).then(function (ok) { E.toast(ok ? 'Traducción copiada' : 'No se pudo copiar', { cls: 'reader-toast' }); });
        });
        sh.el.querySelector('#trNote').addEventListener('click', function () {
          if (!translated) { E.toast('Aún no hay traducción', { cls: 'reader-toast' }); return; }
          const now = Date.now();
          const ann = { id: E.uid(), bookId: book.id, chapter: s.ch, locator: { start: s.start, end: s.end }, quote: srcText.slice(0, 400), color: 'blue', note: translated, type: 'translation', createdAt: now, updatedAt: now };
          E.saveAnnotation(ann).then(function () {
            anns.push(ann); sortAnns(); refreshMarks(); sh.close();
            E.toast('Traducción guardada como nota', { cls: 'reader-toast' });
          });
        });
      }

      /* ---------- lector fijo: PDF / CBZ / CBR ---------- */
      async function initFixed() {
        vw = viewport.clientWidth; vh = viewport.clientHeight;
        total = Math.max(1, content.pages || 1);
        try {
          if (kind === 'pdf') {
            E.loading(root, 'Abriendo PDF…');
            const buf = await E.BookFile.fileOf(book).arrayBuffer();
            pdfDoc = await E.Parsers.openPdfDoc(buf);
            total = pdfDoc.numPages;
            E.stopLoading(root);
            page = E.clamp(startLoc && startLoc.page || 0, 0, total - 1);
            await renderFixed();
          } else if (kind === 'cbz') {
            E.loading(root, 'Abriendo cómic…');
            const buf = await E.BookFile.fileOf(book).arrayBuffer();
            zip = await JSZip.loadAsync(buf);
            cbzNames = Object.keys(zip.files).filter(function (n) {
              const f = zip.files[n];
              return !f.dir && /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(n) && !/(^|\/)__MACOSX\//.test(n) && !/(^|\/)\.[^/]/.test(n);
            }).sort(E.naturalCompare);
            total = Math.max(1, cbzNames.length);
            E.stopLoading(root);
            page = E.clamp(startLoc && startLoc.page || 0, 0, total - 1);
            await renderFixed();
          } else { throw new Error('Formato no soportado'); }
        } catch (err) {
          E.stopLoading(root);
          showError(err && err.message ? err.message : 'No se pudo abrir el archivo.');
        }
      }

      async function renderFixed() {
        if (destroyed) return;
        updateChrome();
        if (kind === 'pdf') {
          try {
            if (pdfTask) { try { pdfTask.cancel(); } catch (e) { /* nada */ } pdfTask = null; }
            const pg = await pdfDoc.getPage(page + 1);
            const base = pg.getViewport({ scale: 1 });
            const w = viewport.clientWidth, h = viewport.clientHeight;
            const s = Math.min(w / base.width, h / base.height);
            const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
            const vp = pg.getViewport({ scale: s * dpr });
            let canvas = fx.querySelector('canvas');
            if (!canvas) { fx.innerHTML = ''; canvas = document.createElement('canvas'); canvas.className = 'pdfpage'; fx.appendChild(canvas); }
            canvas.width = Math.max(1, Math.round(vp.width)); canvas.height = Math.max(1, Math.round(vp.height));
            canvas.style.width = Math.round(base.width * s) + 'px'; canvas.style.height = Math.round(base.height * s) + 'px';
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
            pdfTask = pg.render({ canvasContext: ctx, viewport: vp });
            await pdfTask.promise;
            pdfTask = null;
          } catch (e) { /* render cancelado */ }
        } else if (kind === 'cbz') {
          const token = ++cbzToken;
          try {
            const name = cbzNames[page];
            const blob = await zip.file(name).async('blob');
            if (destroyed || token !== cbzToken) return;
            const url = URL.createObjectURL(blob);
            let img = fx.querySelector('img');
            if (!img) { fx.innerHTML = ''; img = document.createElement('img'); img.className = 'cbzpage'; img.alt = ''; img.draggable = false; fx.appendChild(img); }
            const old = cbzUrl;
            img.onload = function () { if (old) URL.revokeObjectURL(old); };
            img.src = url; cbzUrl = url;
          } catch (e) { E.toast('No se pudo mostrar esta página'); }
        }
      }

      function showError(msg) {
        const pageEl = $('.page');
        if (pageEl) {
          pageEl.innerHTML = '<div class="readerr"><div class="icwrap">' + E.ic('bookopen') + '</div><h2 class="serif">No se pudo abrir el libro</h2><p>' + E.esc(msg) + '</p></div>';
        }
      }

      /* ---------- gestos ---------- */
      let ptr = null;
      function onDown(e) {
        if (e.button != null && e.button !== 0) return;
        if (!menuDown) hideSelMenu();
        ptr = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, mode: null, leaf: null, dragPage: page, dx: 0, dir: 0, mouse: e.pointerType === 'mouse' };
        if (e.pointerType === 'mouse') return;            // ratón: la selección de texto la hace el navegador
        if (isScroll()) { ptr.mode = 'native'; return; }  // desplazamiento continuo: el desplazamiento lo hace el navegador
        try { viewport.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
      }
      function selText() { try { return window.getSelection ? String(window.getSelection()).trim() : ''; } catch (e) { return ''; } }
      function onMove(e) {
        if (!ptr || e.pointerId !== ptr.id) return;
        if (ptr.mode === 'native' || ptr.mode === 'select') return;
        if (ptr.mouse) { if (selText()) ptr.mode = 'select'; return; }   // ratón: el arrastre solo selecciona, nunca pasa de página
        const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
        if (!ptr.mode) {
          if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(dy)) return;
          if (anim) return;
          ptr.mode = 'drag';
          ptr.dir = dx < 0 ? 1 : -1;
          if (fixed) return;
          if (st.turn === 'slide') {
            flow.classList.add('nt');
          } else if (st.turn === 'flip') {
            const to = page + ptr.dir;
            if (to < 0 || to > total - 1) { ptr.dir = 0; return; }
            const leaf = makeLeaf(ptr.dir > 0 ? page : to);
            leaf.style.transform = 'rotateY(' + (ptr.dir > 0 ? 0 : -180) + 'deg)';
            viewport.appendChild(leaf);
            ptr.leaf = leaf;
            page = to;
            setFlow(page, true);
          }
        }
        if (ptr.mode !== 'drag') return;
        ptr.dx = dx;
        const w = vw || viewport.clientWidth;
        if (fixed) return;
        if (st.turn === 'slide') {
          let d = dx;
          const atEdge = (page === 0 && dx > 0) || (page === total - 1 && dx < 0);
          if (atEdge) d = dx * 0.3;
          flow.style.transform = 'translateX(' + (-page * w + d) + 'px)';
        } else if (st.turn === 'flip' && ptr.leaf) {
          let f = E.clamp(dx / w, -1, 1);
          let rot;
          if (ptr.dir > 0) rot = f * 180;               // 0 → -180
          else rot = -180 + f * 180;                    // -180 → 0
          ptr.leaf.style.transform = 'rotateY(' + rot.toFixed(2) + 'deg)';
          ptr.leaf.style.setProperty('--shade', (Math.abs(f) * 0.85).toFixed(3));
        }
      }
      function onUp(e) {
        if (!ptr || e.pointerId !== ptr.id) return;
        const p = ptr; ptr = null;
        const w = vw || viewport.clientWidth;
        const dt = Math.max(1, performance.now() - p.t);
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        if (p.mode === 'select') return;
        if (p.mode === 'native') {
          if (selText()) return;
          if (Math.abs(dx) > 10 || Math.abs(dy) > 10) return;
          tapAt(e);
          return;
        }
        if (p.mode === 'drag') {
          if (fixed) {
            if (dx < -w * 0.2) turn(1); else if (dx > w * 0.2) turn(-1);
            return;
          }
          if (st.turn === 'slide') {
            const fast = Math.abs(dx) / dt > 0.45;
            const far = Math.abs(dx) > w * 0.22;
            const dir = (dx < 0 ? 1 : -1);
            const atEdge = (page === 0 && dx > 0) || (page === total - 1 && dx < 0);
            if (!atEdge && (far || (fast && Math.abs(dx) > 24))) {
              page = E.clamp(page + dir, 0, total - 1);
              flow.classList.remove('nt');
              flow.style.transform = tx(page);
              anim = { type: 'slide' };
              animTimer = setTimeout(function () { animTimer = null; finishAnim(); }, SLIDE_MS);
            } else {
              flow.classList.remove('nt');
              flow.style.transform = tx(page);
            }
            return;
          }
          if (st.turn === 'flip' && p.leaf) {
            const fast = Math.abs(dx) / dt > 0.45;
            const far = Math.abs(dx) > w * 0.2;
            const goOn = far || (fast && Math.abs(dx) > 24);
            const leaf = p.leaf;
            const dir = p.dir;
            if (!dir) { leaf.remove(); return; }
            if (goOn) {
              anim = { type: 'flip' };
              const fromRot = dir > 0 ? (dx / w) * 180 : -180 + (dx / w) * 180;
              const toRot = dir > 0 ? -180 : 0;
              animateLeaf(leaf, fromRot, toRot, 260, function () { leaf.remove(); finishAnim(); });
            } else {
              anim = { type: 'flip' };
              const fromRot = dir > 0 ? (dx / w) * 180 : -180 + (dx / w) * 180;
              const toRot = dir > 0 ? 0 : -180;
              const back = page;
              animateLeaf(leaf, fromRot, toRot, 200, function () {
                leaf.remove();
                anim = null; page = back; setFlow(page, true); updateChrome();
                if (queued) { const d = queued; queued = 0; turn(d); }
              });
            }
            return;
          }
          return;
        }
        // toque
        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) return;
        if (selText()) return;
        tapAt(e);
      }
      function tapAt(e) {
        const mk = e.target && e.target.closest ? e.target.closest('mark.hl') : null;
        if (mk) { openAnnEditor(mk.dataset.ann); return; }
        const rect = viewport.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const back = isScroll() ? 0.22 : 0.3, next = isScroll() ? 0.78 : 0.7;
        if (x < back) turn(-1);
        else if (x > next) turn(1);
        else root.classList.toggle('controls-off');
      }
      function winUp(e) { if (ptr && ptr.mouse && e.pointerId === ptr.id) onUp(e); }
      function onCancel() {
        if (!ptr) return;
        if (ptr.leaf) ptr.leaf.remove();
        if (flow && !isScroll()) { flow.classList.remove('nt'); flow.style.transform = tx(page); }
        ptr = null;
      }

      /* ---------- teclado ---------- */
      function onKey(e) {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); turn(1); }
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); turn(-1); }
        else if (e.key === ' ') { e.preventDefault(); turn(1); }
      }

      /* ---------- ciclo de vida ---------- */
      function onResize() {
        if (destroyed) return;
        if (fixed) { vw = viewport.clientWidth; vh = viewport.clientHeight; renderFixed(); return; }
        const keep = locOf(page);
        cancelAnim();
        paginate(keep).then(function () { setFlow(page, true); updateChrome(); });
      }
      const resizeDeb = E.debounce(onResize, 180);

      $('#rBack').addEventListener('click', function () { E.Router.back(); });
      if (prevBtn) prevBtn.addEventListener('click', function () { turn(-1); });
      if (nextBtn) nextBtn.addEventListener('click', function () { turn(1); });
      if (bmBtn) bmBtn.addEventListener('click', toggleBookmark);
      const aa = $('#rAa'); if (aa) aa.addEventListener('click', openSettings);
      const findBtn = $('#rFind'); if (findBtn) findBtn.addEventListener('click', openFind);
      const rh = $('.runhead'); if (rh && !fixed) { rh.style.pointerEvents = 'auto'; rh.style.cursor = 'pointer'; rh.addEventListener('click', openToc); }

      viewport.addEventListener('pointerdown', onDown);
      viewport.addEventListener('pointermove', onMove);
      viewport.addEventListener('pointerup', onUp);
      viewport.addEventListener('pointercancel', onCancel);
      viewport.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('pointerup', winUp);
      document.addEventListener('selectionchange', selHandler);
      document.addEventListener('keydown', onKey);
      window.addEventListener('resize', resizeDeb);
      window.addEventListener('orientationchange', resizeDeb);

      if (fixed) {
        root.style.background = '#14110E';
        root.classList.remove('sepia', 'white', 'dark'); root.classList.add('dark');
        initFixed();
      } else {
        // construir capítulos
        let html = '';
        chapters.forEach(function (c, ci) {
          html += '<section class="chapter" data-ch="' + ci + '"><div class="chap">' + (c.kicker ? '<span class="kicker">' + E.esc(c.kicker) + '</span>' : '') +
            '<h1 class="serif">' + E.esc(c.title || '') + '</h1><div class="orn"><i></i><b></b><i></i></div></div>' +
            '<div class="body read">' + (c.html || '<p class="empty">Sin texto</p>') + '</div></section>';
        });
        flow.innerHTML = html;
        plain = chapters.map(plainOf);
        loadAnns();
        applyMarks();
        E.loading(root, 'Abriendo libro…');
        (async function () {
          await paginate(null);
          if (startLoc) page = pageOf(startLoc); else page = 0;
          page = E.clamp(page, 0, total - 1);
          setFlow(page, true);
          E.stopLoading(root);
          commit();
        })();
      }

      return {
        destroy: function () {
          destroyed = true;
          clearTimeout(saveTimer); clearTimeout(animTimer);
          if (animStop) animStop();
          document.removeEventListener('keydown', onKey);
          document.removeEventListener('selectionchange', selHandler);
          window.removeEventListener('pointerup', winUp);
          clearTimeout(hitTimer);
          window.removeEventListener('resize', resizeDeb);
          window.removeEventListener('orientationchange', resizeDeb);
          if (mq) { if (mq.removeEventListener) mq.removeEventListener('change', mqHandler); else if (mq.removeListener) mq.removeListener(mqHandler); }
          document.getElementById('app').classList.remove('dark-reader');
          try { if (pdfDoc) pdfDoc.destroy(); } catch (e) { /* nada */ }
          if (cbzUrl) URL.revokeObjectURL(cbzUrl);
          // guardar progreso al salir
          if (!fixed || pdfDoc || zip) { E.putBook(book).catch(function () {}); }
        }
      };
    }
  };
})();
