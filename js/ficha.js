/* Estante · Ficha del libro (04) */
(function () {
  'use strict';
  const E = window.Estante;
  E.Screens = E.Screens || {};

  function coverInner(b) {
    if (b.coverBlob && b._coverUrl) return '<img src="' + b._coverUrl + '" alt="" draggable="false">';
    return E.generatedCover(b);
  }

  function pagesOf(b) {
    if (b.meta && b.meta.pages) return b.meta.pages;
    if (b.content && b.content.type === 'fixed') return b.content.pages || 0;
    if (b.progress && b.progress.total) return b.progress.total;
    let words = 0;
    if (b.content && b.content.chapters) b.content.chapters.forEach(function (c) { words += E.wordCount(E.htmlToText(c.html)); });
    return words ? Math.max(1, Math.ceil(words / 170)) : 0;
  }

  function metaLine(b) {
    const parts = [];
    if (b.publisher) parts.push(E.esc(b.publisher));
    if (b.year) parts.push(E.esc(b.year));
    parts.push(E.FORMAT_LABEL[b.format] || (b.format || '').toUpperCase());
    if (b.fileSize) parts.push(E.fmtBytes(b.fileSize));
    if (b.ref && b.ref.kind === 'cloud') parts.push(b.ref.provider === 'drive' ? 'Google Drive' : b.ref.provider === 'box' ? 'Box' : 'En la nube');
    const pg = pagesOf(b);
    if (pg) parts.push(pg + ' ' + E.plural(pg, 'pág.', 'págs.'));
    return parts.join(' · ');
  }

  E.Screens.ficha = {
    render: function (root, params) {
      const book = E.getBook(params.id);
      if (!book) { E.toast('Ese libro ya no está en tu estantería'); E.Router.back(); return {}; }
      root.className = 'screen ficha';
      let editingNote = false;

      root.innerHTML =
        '<div class="ficha-scroll">' +
          E.head({
            cls: 'sticky',
            left: '<button class="round" data-act="back" aria-label="Volver">' + E.ic('chevL') + '</button>' + E.headTitle('Ficha'),
            right: '<button class="round" data-act="more" aria-label="Más opciones">' + E.ic('more') + '</button>'
          }) +
          '<div class="f-hero"><div class="glow"></div><div class="back"></div><button class="cover" data-act="read" style="--cw:150px" aria-label="Abrir el libro">' + coverInner(book) + '</button></div>' +
          '<div class="f-missing" id="fMissing"' + (book.missing ? '' : ' hidden') + '><b>Sin archivo</b><span>Este libro viene de una copia de seguridad y su archivo no está en este móvil. Vuelve a añadirlo (con el mismo nombre y tamaño) y se unirá a esta ficha con tu progreso, marcador y notas.</span><button class="btn btn-sm btn-primary" data-act="refile">' + E.ic('folder') + 'Añadir archivo</button></div>' +
          '<div class="f-title"><h1 class="serif" id="fTitle">' + E.esc(book.title) + '</h1><div class="author" id="fAuthor"></div><div class="meta" id="fMeta"></div></div>' +
          '<div class="f-rating" id="fRating"></div>' +
          '<div class="f-tags" id="fTags"></div>' +
          '<div class="f-note" id="fNote"></div>' +
          '<div id="fSyn"></div>' +
          '<div class="f-actions">' +
            '<button class="btn btn-primary" data-act="meta">' + E.ic('globe') + 'Buscar datos en internet</button>' +
            '<button class="btn btn-danger" data-act="del">' + E.ic('trash') + 'Eliminar libro</button>' +
          '</div>' +
          '<div style="height:12px"></div>' +
        '</div>';

      const $ = function (s) { return root.querySelector(s); };
      const scroller = $('.ficha-scroll');

      function paintHead() {
        $('#fTitle').textContent = book.title;
        const miss = $('#fMissing');
        if (miss) miss.hidden = !book.missing;
        const a = $('#fAuthor');
        a.innerHTML = E.esc(book.author || 'Sin autor') + (book.genre ? '<i></i>' + E.esc(book.genre) : '');
        $('#fMeta').textContent = metaLine(book);
        const btn = $('.f-hero .cover');
        btn.innerHTML = coverInner(book);
      }
      function paintRating() {
        const r = book.rating || 0;
        let h = '<small>Tu valoración</small><div class="stars lg">';
        for (let i = 1; i <= 5; i++) h += '<svg class="ic' + (i <= r ? '' : ' off') + '" data-star="' + i + '" role="button" aria-label="' + i + ' estrellas"><use href="#i-star"/></svg>';
        h += '<span class="val">' + (r ? r.toFixed(1).replace('.', ',') : '—') + '</span></div>';
        $('#fRating').innerHTML = h;
      }
      function paintTags() {
        const order = ['leyendo', 'leido', 'proximo', 'porleer'];
        $('#fTags').innerHTML = '<small>Etiquetas</small><div class="tagrow">' + order.map(function (k) {
          const on = book.status === k;
          return '<button class="tag' + (on ? ' on' : '') + '" data-status="' + k + '">' + (on ? E.ic('check') : '') + E.STATUS[k].label + '</button>';
        }).join('') + '</div>';
      }
      function paintNote() {
        const box = $('#fNote');
        if (editingNote) {
          box.innerHTML = '<div class="nh"><small>Nota del libro</small><span class="edit">Escribiendo…</span></div>' +
            '<textarea id="fNoteTa" placeholder="Escribe lo que sientes al leerlo, lo que quieres recordar…">' + E.esc(book.note || '') + '</textarea>' +
            '<div class="save"><button id="fNoteSave">Guardar nota</button></div>';
          const ta = box.querySelector('#fNoteTa');
          autoGrow(ta);
          ta.addEventListener('input', function () { autoGrow(ta); });
          ta.focus();
          const save = function () { finishNote(); };
          box.querySelector('#fNoteSave').addEventListener('click', save);
          ta.addEventListener('blur', function () { setTimeout(function () { if (editingNote && document.activeElement !== ta) finishNote(); }, 120); });
          return;
        }
        box.innerHTML = '<div class="nh"><small>Nota del libro</small><button class="edit" data-act="editnote">' + E.ic('edit') + 'Editar</button></div>' +
          (book.note ? '<p>' + E.esc(book.note) + '</p>' : '<p class="empty">Sin nota todavía. Toca «Editar» para escribir una.</p>');
      }
      function autoGrow(ta) { ta.style.height = 'auto'; ta.style.height = Math.max(90, ta.scrollHeight + 2) + 'px'; }
      function finishNote() {
        if (!editingNote) return;
        const ta = $('#fNoteTa');
        editingNote = false;
        if (ta) {
          const v = ta.value.replace(/\s+$/, '');
          if (v !== (book.note || '')) { book.note = v; book.updatedAt = Date.now(); E.putBook(book).catch(function () {}); E.toast('Nota guardada'); }
        }
        paintNote();
      }
      function paintSyn() {
        const box = $('#fSyn');
        if (!book.synopsis) { box.innerHTML = ''; return; }
        box.innerHTML = '<div class="f-syn"><small>Sinopsis</small><p>' + E.esc(book.synopsis) + '</p></div>';
      }
      function paintAll() { paintHead(); paintRating(); paintTags(); paintNote(); paintSyn(); }

      /* ---------- acciones ---------- */
      function setRating(v) {
        book.rating = (book.rating === v) ? 0 : v;
        book.updatedAt = Date.now();
        E.putBook(book).catch(function () {});
        paintRating();
      }
      function setStatus(s) {
        book.status = s; book.updatedAt = Date.now();
        E.putBook(book).catch(function () {});
        paintTags();
      }

      function doDelete() {
        E.confirmSheet({
          title: '¿Eliminar «' + book.title + '»?',
          text: 'Se borrará de tu estantería con su progreso de lectura, tu nota y tu valoración. Esta acción no se puede deshacer.',
          ok: 'Eliminar libro', cancel: 'Cancelar', danger: true
        }).then(function (ok) {
          if (!ok) return;
          const copy = book;
          E.deleteBook(book.id).then(function () {
            E.Router.back();
            setTimeout(function () {
              E.toast('«' + copy.title + '» eliminado de tu estantería', { action: 'Deshacer', ms: 6000, onAction: function () { E.putBook(copy).then(function () { if (E.Router.cur && E.Router.cur.desc.name === 'library') E.Router.refresh(); }); } });
            }, 30);
          });
        });
      }

      function editData() {
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Editar datos</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div class="field"><label for="edT">Título</label><input id="edT" type="text" value="' + E.esc(book.title) + '"></div>' +
          '<div class="field"><label for="edA">Autor</label><input id="edA" type="text" value="' + E.esc(book.author || '') + '"></div>' +
          '<div class="field"><label for="edP">Editorial</label><input id="edP" type="text" value="' + E.esc(book.publisher || '') + '"></div>' +
          '<div class="field"><label for="edY">Año</label><input id="edY" type="text" inputmode="numeric" maxlength="4" value="' + E.esc(book.year || '') + '"></div>' +
          '<div class="field"><label for="edG">Género</label><input id="edG" type="text" value="' + E.esc(book.genre || '') + '"></div>' +
          '<div class="sheet-actions"><button class="btn btn-primary" id="edSave">Guardar cambios</button></div><div class="sheet-foot"></div>');
        if (!sh) return;
        sh.el.querySelector('#edSave').addEventListener('click', function () {
          const t = sh.el.querySelector('#edT').value.trim();
          if (t) book.title = t;
          book.author = sh.el.querySelector('#edA').value.trim();
          book.publisher = sh.el.querySelector('#edP').value.trim();
          book.year = sh.el.querySelector('#edY').value.trim();
          book.genre = sh.el.querySelector('#edG').value.trim();
          book.updatedAt = Date.now();
          E.putBook(book).catch(function () {});
          sh.close(); paintAll(); E.toast('Datos guardados');
        });
      }

      function changeCover() {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/*';
        inp.addEventListener('change', function () {
          const f = inp.files && inp.files[0];
          if (!f) return;
          book.coverBlob = f;
          if (book._coverUrl) { try { URL.revokeObjectURL(book._coverUrl); } catch (e) { /* nada */ } }
          book._coverUrl = '';
          book.updatedAt = Date.now();
          E.putBook(book).then(function () { paintHead(); E.toast('Portada actualizada'); });
        });
        inp.click();
      }

      function openMore() {
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">' + E.esc(book.title) + '</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div style="margin-top:6px">' +
            (book.missing
              ? '<button class="opt" data-m="refile"><span class="oi">' + E.ic('folder') + '</span><span class="ot"><b>Añadir archivo</b><small>Sin archivo: vuelve a añadir el libro para poder leerlo</small></span></button>'
              : '<button class="opt" data-m="read"><span class="oi">' + E.ic('bookopen') + '</span><span class="ot"><b>' + (book.progress && book.progress.percent ? 'Seguir leyendo' : 'Abrir libro') + '</b><small>' + (book.progress && book.progress.percent ? 'Página ' + (book.progress.page || 1) + ' de ' + (book.progress.total || 1) : 'Ir al lector') + '</small></span></button>') +
            '<button class="opt" data-m="edit"><span class="oi">' + E.ic('edit') + '</span><span class="ot"><b>Editar título, autor y datos</b><small>Corrige los datos que se leyeron del archivo</small></span></button>' +
            '<button class="opt" data-m="cover"><span class="oi">' + E.ic('note') + '</span><span class="ot"><b>Cambiar portada</b><small>Elige una imagen de tu móvil</small></span></button>' +
            '<button class="opt" data-m="meta"><span class="oi">' + E.ic('globe') + '</span><span class="ot"><b>Buscar datos en internet</b><small>Google Books y Open Library</small></span></button>' +
            '<button class="opt" data-m="del"><span class="oi" style="background:#F6DED4;color:var(--red)">' + E.ic('trash') + '</span><span class="ot"><b style="color:var(--red)">Eliminar libro</b><small>Quitarlo de la estantería</small></span></button>' +
          '</div><div class="sheet-foot"></div>');
        if (!sh) return;
        sh.el.querySelectorAll('[data-m]').forEach(function (b) {
          b.addEventListener('click', function () {
            const m = b.dataset.m; sh.close();
            if (m === 'read') E.openReader(book.id);
            else if (m === 'refile') E.Router.tab('folders');
            else if (m === 'edit') editData();
            else if (m === 'cover') changeCover();
            else if (m === 'meta') openMeta();
            else if (m === 'del') doDelete();
          });
        });
      }

      /* ---------- búsqueda de metadatos ---------- */
      function openMeta() {
        const q0 = [book.title, book.author].filter(Boolean).join(' ');
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Buscar datos en internet</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<p class="lead">Buscaremos en Google Books y Open Library. Después eliges qué datos aplicar a tu ficha.</p>' +
          '<div class="search" style="margin-top:12px;height:44px"><span style="color:var(--ink-2);display:flex">' + E.ic('search') + '</span><input id="mtQ" type="text" placeholder="Título o autor" value="' + E.esc(q0) + '" autocomplete="off"></div>' +
          '<div class="sheet-actions" style="margin-top:10px"><button class="btn btn-primary" id="mtGo">' + E.ic('globe') + 'Buscar</button></div>' +
          '<div id="mtRes" style="margin-top:6px"></div><div class="sheet-foot"></div>', { cls: 'meta-sheet' });
        if (!sh) return;
        const q = sh.el.querySelector('#mtQ'), res = sh.el.querySelector('#mtRes');
        q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); run(); } });
        sh.el.querySelector('#mtGo').addEventListener('click', run);

        async function run() {
          const text = q.value.trim();
          if (!text) { E.toast('Escribe un título o autor'); return; }
          res.innerHTML = '<div class="mt-state"><div class="spinner"></div><p>Buscando en Google Books y Open Library…</p></div>';
          try {
            const out = await E.Metadata.search(text, book);
            if (!sh.el.isConnected) return;
            if (!out.results.length) {
              res.innerHTML = '<div class="mt-state"><p>No hemos encontrado nada con «' + E.esc(text) + '». Prueba con sólo el título o sólo el apellido del autor.</p>' + (out.failed.length ? '<small>Sin respuesta de: ' + E.esc(out.failed.join(', ')) + '</small>' : '') + '</div>';
              return;
            }
            let html = (out.failed.length ? '<div class="mt-warn">' + E.esc(out.failed.join(' y ')) + ' no respondió. Estos son los resultados del otro servicio.</div>' : '') +
              '<div class="mt-count">' + out.results.length + ' ' + E.plural(out.results.length, 'resultado', 'resultados') + '</div>';
            out.results.forEach(function (c, i) {
              html += '<button class="cand" data-i="' + i + '">' +
                (c.coverUrl ? '<div class="cover" style="--cw:44px"><img src="' + E.esc(c.coverUrl) + '" alt="" loading="lazy" onerror="this.parentNode.classList.add(\'nocover\');this.remove()"></div>' : '<div class="cover nocover" style="--cw:44px"></div>') +
                '<span class="ct"><b>' + E.esc(c.title) + '</b><small>' + E.esc((c.authors || []).join(', ') || 'Autor desconocido') + (c.year ? ' · ' + E.esc(c.year) : '') + (c.publisher ? ' · ' + E.esc(c.publisher) : '') + (c.pages ? ' · ' + c.pages + ' págs.' : '') + '</small>' +
                '<span class="src-tag">' + E.esc(c.source) + '</span>' + (c.score >= 55 ? ' <span class="src-tag" style="background:#E4E9D9;color:#4F5A3C">Buena coincidencia</span>' : '') + '</span></button>';
            });
            res.innerHTML = html;
            res.querySelectorAll('[data-i]').forEach(function (b) {
              b.addEventListener('click', function () { openApply(out.results[+b.dataset.i]); });
            });
          } catch (err) {
            if (!sh.el.isConnected) return;
            res.innerHTML = '<div class="mt-state"><p>' + E.esc(err.message || 'No se pudo buscar.') + '</p><button class="btn btn-sm btn-ghost" id="mtRetry" style="display:inline-flex;margin-top:10px">Reintentar</button></div>';
            const r = res.querySelector('#mtRetry'); if (r) r.addEventListener('click', run);
          }
        }
      }

      function openApply(cand) {
        const rows = [];
        function row(key, label, cur, neu, on) { rows.push({ key: key, label: label, cur: cur, neu: neu, on: on !== false }); }
        if (cand.coverUrl) row('cover', 'Portada', 'La portada actual', 'Portada de ' + cand.source, true);
        if (cand.title && cand.title !== book.title) row('title', 'Título', book.title, cand.title);
        const au = (cand.authors || []).join(', ');
        if (au && au !== (book.author || '')) row('author', 'Autor', book.author || '—', au);
        if (cand.publisher && cand.publisher !== (book.publisher || '')) row('publisher', 'Editorial', book.publisher || '—', cand.publisher);
        if (cand.year && cand.year !== (book.year || '')) row('year', 'Año', book.year || '—', cand.year);
        if (cand.genre && cand.genre !== (book.genre || '')) row('genre', 'Género', book.genre || '—', cand.genre);
        if (cand.pages) row('pages', 'Páginas', (book.meta && book.meta.pages) || '—', String(cand.pages) + ' págs.', false);
        if (cand.synopsis && cand.synopsis !== (book.synopsis || '')) row('synopsis', 'Sinopsis', (book.synopsis || '—').slice(0, 90), cand.synopsis.slice(0, 110) + (cand.synopsis.length > 110 ? '…' : ''));
        if (cand.isbn) row('isbn', 'ISBN', book.isbn || '—', cand.isbn, false);

        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Aplicar datos</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<p class="lead">' + E.esc(cand.title) + ' · ' + E.esc(cand.source) + '. Marca lo que quieras copiar a tu ficha.</p>' +
          '<div id="apRows" style="margin-top:8px"></div>' +
          '<div class="sheet-actions"><button class="btn btn-primary" id="apGo">Aplicar a la ficha</button></div><div class="sheet-foot"></div>');
        if (!sh) return;
        const box = sh.el.querySelector('#apRows');
        function paint() {
          if (!rows.length) { box.innerHTML = '<p class="lead">Este resultado no aporta datos nuevos a tu ficha.</p>'; return; }
          box.innerHTML = rows.map(function (r, i) {
            return '<button class="apply-row' + (r.on ? ' on' : '') + '" data-i="' + i + '"><span class="cb">' + E.ic('check') + '</span><span class="al"><small>' + r.label + '</small><b>' + E.esc(r.cur) + '</b><span>' + E.esc(r.neu) + '</span></span></button>';
          }).join('');
          box.querySelectorAll('[data-i]').forEach(function (b) { b.addEventListener('click', function () { const r = rows[+b.dataset.i]; r.on = !r.on; paint(); }); });
        }
        paint();
        if (!cand.synopsis && cand.sourceKey === 'openlibrary' && cand.key) {
          E.Metadata.workDescription(cand).then(function (d) {
            if (!d || !sh.el.isConnected) return;
            cand.synopsis = d.replace(/\s+/g, ' ').trim();
            row('synopsis', 'Sinopsis', (book.synopsis || '—').slice(0, 90), cand.synopsis.slice(0, 110) + (cand.synopsis.length > 110 ? '…' : ''));
            paint();
          });
        }
        sh.el.querySelector('#apGo').addEventListener('click', async function () {
          const btn = sh.el.querySelector('#apGo');
          const chosen = rows.filter(function (r) { return r.on; });
          if (!chosen.length) { E.toast('No hay nada marcado para aplicar'); return; }
          btn.disabled = true; btn.textContent = 'Aplicando…';
          let coverFailed = false;
          for (let i = 0; i < chosen.length; i++) {
            const k = chosen[i].key;
            if (k === 'cover') {
              const url = (cand.coverLarge || cand.coverUrl).replace(/zoom=1/, 'zoom=2');
              const blob = await E.Metadata.coverBlob(url);
              if (blob) {
                if (book._coverUrl) { try { URL.revokeObjectURL(book._coverUrl); } catch (e) { /* nada */ } }
                book.coverBlob = blob; book._coverUrl = ''; E.attachCoverUrl(book);
              } else coverFailed = true;
            } else if (k === 'title') book.title = cand.title;
            else if (k === 'author') book.author = (cand.authors || []).join(', ');
            else if (k === 'publisher') book.publisher = cand.publisher;
            else if (k === 'year') book.year = cand.year;
            else if (k === 'genre') book.genre = cand.genre;
            else if (k === 'pages') { book.meta = book.meta || {}; book.meta.pages = cand.pages; }
            else if (k === 'isbn') book.isbn = cand.isbn;
            else if (k === 'synopsis') book.synopsis = cand.synopsis;
          }
          book.updatedAt = Date.now();
          await E.putBook(book).catch(function () {});
          sh.close();
          paintAll();
          E.toast(coverFailed ? 'Datos aplicados. No se pudo descargar la portada.' : 'Datos aplicados a tu ficha');
        });
      }

      /* ---------- eventos ---------- */
      root.addEventListener('click', function (e) {
        const star = e.target.closest('[data-star]');
        if (star) { setRating(+star.dataset.star); return; }
        const tag = e.target.closest('[data-status]');
        if (tag) { setStatus(tag.dataset.status); return; }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        const a = act.dataset.act;
        if (a === 'back') { if (editingNote) finishNote(); E.Router.back(); }
        else if (a === 'read') { if (editingNote) finishNote(); E.openReader(book.id); }
        else if (a === 'refile') { if (editingNote) finishNote(); E.Router.tab('folders'); }
        else if (a === 'more') openMore();
        else if (a === 'editnote') { editingNote = true; paintNote(); }
        else if (a === 'meta') openMeta();
        else if (a === 'del') doDelete();
      });

      paintAll();

      return {
        destroy: function () { if (editingNote) { editingNote = false; const ta = $('#fNoteTa'); if (ta) { const v = ta.value.replace(/\s+$/, ''); if (v !== (book.note || '')) { book.note = v; E.putBook(book).catch(function () {}); } } } }
      };
    }
  };
})();
