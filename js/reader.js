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

      root.className = 'screen reader ' + effTheme(st.theme) + (fixed ? ' fixed' : '');
      root.innerHTML =
        '<div class="page">' +
          '<div class="runhead"><span>' + E.esc(book.title) + '</span><span>' + E.esc(book.author || '') + '</span></div>' +
          (fixed ? '<div class="viewport"><div class="fx" id="fx"></div></div>'
                 : '<div class="viewport"><div class="flow read" style="--fs:' + st.size + 'px"></div></div><div class="folio">1</div>') +
        '</div>' +
        '<div class="r-top"><button class="r-btn" id="rBack" aria-label="Salir del libro" title="Salir del libro">' + E.ic('chevL') + '</button>' +
          '<div class="r-clock" data-clock aria-hidden="true">' + E.fmtTime(Date.now()) + '</div>' +
          '<div class="r-right">' + (fixed ? '' : '<button class="aa" id="rAa" aria-label="Ajustes de lectura">Aa</button>') +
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
        if (instant) flow.classList.add('nt');
        flow.style.transform = tx(p);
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
        vh = viewport.clientHeight;
        flow.classList.add('nt');
        flow.style.width = vw + 'px';
        flow.style.columnWidth = vw + 'px';
        flow.style.setProperty('--fs', st.size + 'px');
        // forzar cálculo
        void flow.offsetWidth;
        const sections = flow.querySelectorAll('.chapter');
        chapterStart = [];
        for (let i = 0; i < sections.length; i++) {
          chapterStart.push(Math.max(0, Math.round(sections[i].offsetLeft / vw)));
        }
        let end = flow.querySelector('.endmark');
        if (!end) { end = document.createElement('div'); end.className = 'endmark'; flow.appendChild(end); }
        const endLeft = end.offsetLeft;
        total = Math.max(1, Math.round(endLeft / vw) + 1);
        // corregir capítulos que caen más allá del total
        chapterStart = chapterStart.map(function (v) { return E.clamp(v, 0, total - 1); });
        for (let i = 1; i < chapterStart.length; i++) if (chapterStart[i] < chapterStart[i - 1]) chapterStart[i] = chapterStart[i - 1];
        chapterPages = chapterStart.map(function (s, i) { const e = i + 1 < chapterStart.length ? chapterStart[i + 1] : total; return Math.max(1, e - s); });
        page = E.clamp(keepLoc ? pageOf(keepLoc) : page, 0, total - 1);
        flow.classList.add('nt');
        flow.style.transform = tx(page);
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
        if (!flow) return;
        const base = tx(page);
        const d = dir > 0 ? -10 : 10;
        try {
          flow.animate([{ transform: base }, { transform: 'translateX(' + (-page * vw + d) + 'px)' }, { transform: base }], { duration: 220, easing: 'ease-out' });
        } catch (e) { /* sin animación */ }
      }

      function turn(dir) {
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
        const sheetHTML =
          '<div class="sheet-head"><h2 class="serif">Ajustes de lectura</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div class="preview"><small>Vista previa</small><p id="pvText" style="font-size:' + (cur - 1) + 'px">Un faro no es una luz: es una promesa.</p></div>' +
          '<div class="sec"><div class="sec-head"><label>Tamaño de letra</label><span class="pill-val" id="pvSize">' + cur + ' pt</span></div>' +
          '<div class="slider-row"><span class="a-s">A</span><div class="slider" id="pvSlider"><div class="trk"></div><div class="fill"></div><div class="knob"></div><div class="ticks"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div><span class="a-l">A</span></div></div>' +
          '<div class="sec"><div class="sec-head"><label>Tema</label></div><div class="themes" id="pvThemes">' +
            [['sepia', 'Sepia'], ['white', 'Blanco'], ['dark', 'Negro'], ['auto', 'Automático']].map(function (t) {
              return '<button class="theme' + (st.theme === t[0] ? ' on' : '') + '" data-theme="' + t[0] + '"><div class="sw ' + t[0] + '">' + (t[0] === 'auto' ? '<span>Aa</span>' : 'Aa') + '<span class="tick">' + E.ic('check') + '</span></div><label>' + t[1] + '</label></button>';
            }).join('') + '</div></div>' +
          '<div class="sec"><div class="sec-head"><label>Paso de página</label></div><div class="turns" id="pvTurns">' +
            [['flip', 'turn', 'Voltear página'], ['slide', 'swipe', 'Deslizar'], ['fade', 'fade', 'Fundido']].map(function (t) {
              return '<button class="turn' + (st.turn === t[0] ? ' on' : '') + '" data-turn="' + t[0] + '">' + E.ic(t[1]) + t[2] + '</button>';
            }).join('') + '</div></div><div class="sheet-foot"></div>';
        const sh = E.openSheet(sheetHTML, { cls: 'reader-settings' });
        if (!sh) return;
        const slider = sh.el.querySelector('#pvSlider');
        const pvText = sh.el.querySelector('#pvText'), pvSize = sh.el.querySelector('#pvSize');
        sliderUI(slider, cur);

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
            const keep = locOf(page);
            await paginate(keep);
            setFlow(page, true);
            updateChrome();
            commit();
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
      }

      function openToc() {
        if (fixed || !chapters.length) return;
        const cur = chapterOf(page);
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Índice</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div style="margin-top:6px">' + chapters.map(function (c, i) {
            return '<button class="opt" data-ch="' + i + '"><span class="oi">' + E.ic('bookopen') + '</span><span class="ot"><b>' + E.esc(c.title || ('Capítulo ' + (i + 1))) + '</b><small>' + (c.kicker && c.kicker !== c.title ? E.esc(c.kicker) + ' · ' : '') + 'pág. ' + ((chapterStart[i] || 0) + 1) + '</small></span>' + (i === cur ? '<span class="pill-val">Aquí</span>' : '') + '</button>';
          }).join('') + '</div>' +
          '<button class="opt" data-act="ficha" style="margin-top:6px;border-top:1px solid rgba(227,211,187,.7)"><span class="oi">' + E.ic('note') + '</span><span class="ot"><b>Ficha del libro</b><small>Valoración, estado y datos</small></span>' + E.ic('chevR') + '</button>' +
          '<div class="sheet-foot"></div>', { cls: 'toc-sheet' });
        if (!sh) return;
        const fb = sh.el.querySelector('[data-act="ficha"]');
        if (fb) fb.addEventListener('click', function () { sh.close(); E.Router.go('ficha', { id: book.id }); });
        sh.el.querySelectorAll('[data-ch]').forEach(function (b) {
          b.addEventListener('click', function () {
            const i = +b.dataset.ch; sh.close();
            jumpTo(chapterStart[i] || 0);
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
        ptr = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, mode: null, leaf: null, dragPage: page, dx: 0, dir: 0 };
        try { viewport.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
      }
      function onMove(e) {
        if (!ptr || e.pointerId !== ptr.id) return;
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
        const rect = viewport.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        if (x < 0.3) turn(-1);
        else if (x > 0.7) turn(1);
        else root.classList.toggle('controls-off');
      }
      function onCancel() {
        if (!ptr) return;
        if (ptr.leaf) ptr.leaf.remove();
        if (flow) { flow.classList.remove('nt'); flow.style.transform = tx(page); }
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
      const rh = $('.runhead'); if (rh && !fixed) { rh.style.pointerEvents = 'auto'; rh.style.cursor = 'pointer'; rh.addEventListener('click', openToc); }

      viewport.addEventListener('pointerdown', onDown);
      viewport.addEventListener('pointermove', onMove);
      viewport.addEventListener('pointerup', onUp);
      viewport.addEventListener('pointercancel', onCancel);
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
        chapters.forEach(function (c) {
          html += '<section class="chapter"><div class="chap">' + (c.kicker ? '<span class="kicker">' + E.esc(c.kicker) + '</span>' : '') +
            '<h1 class="serif">' + E.esc(c.title || '') + '</h1><div class="orn"><i></i><b></b><i></i></div></div>' +
            '<div class="body read">' + (c.html || '<p class="empty">Sin texto</p>') + '</div></section>';
        });
        flow.innerHTML = html;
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
