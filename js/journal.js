/* Estante · Diario y Notas (05) */
(function () {
  'use strict';
  const E = window.Estante;
  E.Screens = E.Screens || {};

  function excerpt(html, n) {
    const t = E.htmlToText(html);
    return t.length > n ? t.slice(0, n).trim() + '…' : t;
  }
  function stamp(entry) { return entry.date ? entry.date : E.isoDate(new Date(entry.updatedAt || entry.createdAt || Date.now())); }

  function emptyArt(kind) {
    return '<svg viewBox="0 0 120 96" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="26" y="12" width="68" height="72" rx="6" fill="rgba(201,180,151,.2)"/><path d="M26 26h68"/><path d="M38 42h44M38 54h44M38 66h26"/>' +
      (kind === 'journal' ? '<path d="M96 30l10-10 6 6-10 10-7 1z" fill="rgba(201,180,151,.4)"/>' : '<path d="M84 66l14 14M98 66l-14 14"/>') + '</svg>';
  }

  /* =================== LISTAS =================== */
  function listScreen(kind) {
    return {
      render: function (root) {
        const isJ = kind === 'journal';
        const items = (isJ ? E.S.journal : E.S.notes).slice();
        if (isJ) items.sort(function (a, b) { return (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || '') || (b.updatedAt || 0) - (a.updatedAt || 0); });
        else items.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });

        root.className = 'screen list ' + (isJ ? 'diario' : 'notas');
        root.innerHTML = E.chrome() +
          '<div class="page-head"><div><h1 class="serif">' + (isJ ? 'Diario' : 'Notas') + '</h1><p class="hand">' + (isJ ? 'Lo que quieres recordar.' : 'Ideas, citas y listas.') + '</p></div>' +
          '<div class="side"><button class="pill-btn" data-act="new">' + E.ic('plus') + (isJ ? 'Nueva entrada' : 'Nueva nota') + '</button></div></div>' +
          '<div class="list-scroll" id="listScroll"></div>' + E.nav(isJ ? 'journal' : 'notes') + '<div class="home"></div>';
        const scroll = root.querySelector('#listScroll');

        if (!items.length) {
          scroll.innerHTML = '<div class="empty-list"><div class="art">' + emptyArt(kind) + '</div><h3>' + (isJ ? 'Tu diario está en blanco' : 'Aún no tienes notas') + '</h3>' +
            '<p>' + (isJ ? 'Anota lo que sientes al leer, lo que quieres recordar de cada día. Aquí, en tu móvil.' : 'Citas, ideas sueltas, listas de libros… todo lo que no quieras perder.') + '</p>' +
            '<div class="hand">' + (isJ ? 'empieza por hoy' : 'escribe la primera') + '</div>' +
            '<button class="btn btn-primary" data-act="new" style="display:inline-flex;margin-top:16px;padding:0 22px">' + E.ic('plus') + (isJ ? 'Escribir la primera entrada' : 'Crear mi primera nota') + '</button></div>';
          return bind(root, kind, null);
        }

        let html = '', month = '';
        items.forEach(function (it) {
          const iso = stamp(it);
          const m = E.fmtMonthYear(iso);
          if (m !== month) { month = m; html += '<div class="month-label"><span>' + m + '</span><i></i></div>'; }
          const words = E.wordCount(E.htmlToText(it.html));
          const d = E.parseIso(iso);
          const top = isJ ? (E.cap(E.DIAS[d.getDay()]).slice(0, 3).toUpperCase() + ' ' + d.getDate() + (it.time ? ' · ' + it.time : '')) : 'Nota · ' + d.getDate() + ' ' + E.MESES[d.getMonth()].slice(0, 3);
          html += '<button class="card" data-id="' + it.id + '"><div class="c-top"><span>' + top + '</span><span class="dotb"></span></div>' +
            '<h3>' + E.esc(it.title || 'Sin título') + '</h3>' +
            (E.htmlToText(it.html) ? '<div class="ex">' + E.esc(excerpt(it.html, 150)) + '</div>' : '') +
            '<div class="c-foot"><span>' + (words ? words + ' ' + E.plural(words, 'palabra', 'palabras') : 'Vacía') + '</span><span class="right">' + E.ic('clock') + E.fmtRelative(it.updatedAt || it.createdAt) + '</span></div></button>';
        });
        scroll.innerHTML = html;
        return bind(root, kind, items);
      }
    };
  }

  function bind(root, kind, items) {
    root.addEventListener('click', function (e) {
      const act = e.target.closest('[data-act="new"]');
      if (act) { E.Router.go('editor', { kind: kind }); return; }
      const card = e.target.closest('[data-id]');
      if (card) { E.Router.go('editor', { kind: kind, id: card.dataset.id }); }
    });
    E.bindNav(root, function (n) { E.Router.tab(n); });
    return {};
  }

  E.Screens.journal = listScreen('journal');
  E.Screens.notes = listScreen('notes');

  /* =================== EDITOR =================== */
  E.Screens.editor = {
    render: function (root, params) {
      let kind = params.kind === 'notes' ? 'notes' : 'journal';
      let entry = null;
      if (params.id) {
        entry = (kind === 'notes' ? E.S.notes : E.S.journal).find(function (x) { return x.id === params.id; }) || null;
        if (!entry) { E.toast('Esa entrada ya no existe'); E.Router.back(); return {}; }
      }
      let id = entry ? entry.id : E.uid();
      let saved = !!entry;
      const now = new Date();
      let date = entry && entry.date ? entry.date : E.isoDate(now);
      let time = entry && entry.time ? entry.time : E.fmtTime(now.getTime());
      const createdAt = entry ? entry.createdAt || Date.now() : Date.now();
      let dirty = false, saveTimer = null, destroyed = false;

      root.className = 'screen editor';
      root.innerHTML = E.chrome() +
        '<div class="ed-head"><button class="round" data-act="back" aria-label="Volver">' + E.ic('chevL') + '</button>' +
          '<div class="seg" id="edSeg"><button data-k="journal">Diario</button><button data-k="notes">Notas</button></div>' +
          '<button class="done-btn" data-act="done">Listo</button></div>' +
        '<div class="entry">' +
          '<div class="date-row" id="edDateRow"><span class="pick" id="edDate"><span id="edDateTxt"></span><input type="date" id="edDateInp" aria-label="Fecha"></span><i></i><span class="t" id="edTime"></span></div>' +
          '<input class="e-title" id="edTitle" type="text" placeholder="Título" maxlength="120" autocomplete="off">' +
          '<div class="rule"></div>' +
          '<div class="rte" id="edRte" contenteditable="true" spellcheck="false" autocapitalize="sentences" role="textbox" aria-multiline="true"></div>' +
        '</div>' +
        '<div class="toolbar" id="edTb">' +
          '<button class="tb" data-cmd="bold" aria-label="Negrita"><span class="gl g-b">B</span></button>' +
          '<button class="tb" data-cmd="italic" aria-label="Cursiva"><span class="gl g-i">I</span></button>' +
          '<button class="tb" data-cmd="underline" aria-label="Subrayado"><span class="gl g-u">U</span></button>' +
          '<div class="sep"></div>' +
          '<button class="tb" data-cmd="indent" aria-label="Sangría">' + E.ic('indent') + '</button>' +
          '<button class="tb" data-cmd="list" aria-label="Lista con viñetas">' + E.ic('list') + '</button>' +
          '<div class="sep"></div>' +
          '<button class="tb" data-cmd="chk" aria-label="Casilla de verificación">' + E.ic('checkbox') + '</button>' +
          '<button class="tb" data-cmd="rad" aria-label="Opción única">' + E.ic('radio') + '</button>' +
          '<button class="tb" data-cmd="tab" aria-label="Línea de datos">' + E.ic('tab') + '</button>' +
        '</div>' +
        '<div class="home"></div>';

      const $ = function (s) { return root.querySelector(s); };
      const rte = $('#edRte'), title = $('#edTitle'), dateTxt = $('#edDateTxt'), timeTxt = $('#edTime'), dateInp = $('#edDateInp');

      try { document.execCommand('styleWithCSS', false, false); } catch (e) { /* nada */ }

      function paintHead() {
        root.querySelectorAll('#edSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.k === kind); });
        if (kind === 'journal') {
          dateTxt.textContent = E.fmtDateLong(date);
          timeTxt.textContent = time; timeTxt.hidden = false;
          dateInp.value = date;
        } else {
          dateTxt.textContent = 'Nota';
          timeTxt.textContent = E.fmtDateLong(E.isoDate(new Date(createdAt)));
          timeTxt.hidden = false;
        }
        title.placeholder = kind === 'journal' ? 'Título de la entrada' : 'Título de la nota';
      }

      if (entry) {
        title.value = entry.title || '';
        rte.innerHTML = entry.html || '<p><br></p>';
      } else {
        rte.innerHTML = '<p><br></p>';
      }
      paintHead();

      /* ---------- guardar ---------- */
      function plain() { return E.htmlToText(rte.innerHTML).trim(); }
      function cleanHtml() {
        const d = document.createElement('div');
        d.innerHTML = rte.innerHTML;
        d.querySelectorAll('script,style,iframe,object').forEach(function (n) { n.remove(); });
        d.querySelectorAll('font').forEach(function (f) {
          while (f.firstChild) f.parentNode.insertBefore(f.firstChild, f);
          f.remove();
        });
        d.querySelectorAll('p').forEach(function (p) {
          if (p.querySelector('ul,ol,div,p,blockquote,h1,h2,h3')) {
            while (p.firstChild) p.parentNode.insertBefore(p.firstChild, p);
            p.remove();
          }
        });
        return d.innerHTML;
      }
      async function save() {
        clearTimeout(saveTimer); saveTimer = null;
        dirty = false;
        const t = title.value.trim();
        const html = cleanHtml();
        const hasText = !!E.htmlToText(html).trim();
        if (!t && !hasText) {
          if (saved) { // se ha quedado vacía: se elimina
            if (kind === 'journal') await E.removeJournal(id); else await E.removeNote(id);
            saved = false;
          }
          return;
        }
        const base = { id: id, title: t, html: html, createdAt: createdAt, updatedAt: Date.now() };
        if (kind === 'journal') { base.date = date; base.time = time; await E.saveJournal(base); }
        else await E.saveNote(base);
        saved = true;
      }
      function schedule() {
        dirty = true;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(function () { save(); }, 700);
      }

      /* ---------- selección / bloques ---------- */
      function selNode() {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount) return null;
        let n = sel.getRangeAt(0).startContainer;
        if (n.nodeType === 3) n = n.parentNode;
        if (!n || !rte.contains(n)) return null;
        return n;
      }
      function topOf(n) {
        if (!n) return null;
        let b = n.nodeType === 1 ? n : n.parentNode;
        if (!b || b === rte) return null;
        while (b && b.parentNode !== rte) b = b.parentNode;
        return (b && b !== rte) ? b : null;
      }
      function blockOf(n) {
        if (!n) return null;
        let b = n.nodeType === 1 ? n : n.parentNode;
        while (b && b !== rte && !/^(P|DIV|LI|BLOCKQUOTE|H1|H2|H3|UL|OL)$/.test(b.tagName)) b = b.parentNode;
        return (b && b !== rte) ? b : null;
      }
      function placeCaret(el, atEnd) {
        try {
          const r = document.createRange();
          r.selectNodeContents(el);
          r.collapse(!atEnd);
          const s = window.getSelection();
          s.removeAllRanges(); s.addRange(r);
        } catch (e) { /* nada */ }
      }
      function newItem(kindList, text) {
        const li = document.createElement('li');
        if (kindList === 'chk') li.innerHTML = '<span class="box">' + E.ic('check') + '</span><span class="lbl"></span>';
        else li.innerHTML = '<span class="dot"><i></i></span><span class="lbl"></span>';
        li.querySelector('.lbl').textContent = text || '';
        const ul = document.createElement('ul');
        ul.className = kindList;
        ul.appendChild(li);
        return ul;
      }
      function toChecklist(cls) {
        const n = selNode();
        let b = blockOf(n);
        if (!b) return;
        // ya dentro de una lista de casillas / radios
        if (b.tagName === 'LI') {
          const ul = b.parentNode;
          if (ul.classList.contains('chk')) { if (cls === 'chk') { b.classList.toggle('done'); return; } }
          if (ul.classList.contains('rad')) {
            if (cls === 'rad') { selectRadio(b); return; }
          }
          if (ul.classList.contains('chk') || ul.classList.contains('rad')) {
            // convertir este elemento al otro tipo
            const text = b.textContent.trim();
            const li = document.createElement('li');
            if (cls === 'chk') li.innerHTML = '<span class="box">' + E.ic('check') + '</span><span class="lbl"></span>';
            else li.innerHTML = '<span class="dot"><i></i></span><span class="lbl"></span>';
            li.querySelector('.lbl').textContent = text || '';
            b.parentNode.replaceChild(li, b);
            placeCaret(li.querySelector('.lbl'), true);
            schedule(); return;
          }
          // li de lista normal: sacar el texto y crear la lista nueva
          const text = b.textContent.trim();
          const list = b.parentNode;
          const next = list.nextSibling;
          b.remove();
          if (!list.children.length) list.remove();
          const ul2 = newItem(cls, text);
          rte.insertBefore(ul2, next && next.parentNode === rte ? next : null);
          placeCaret(ul2.querySelector('.lbl'), true);
          schedule(); return;
        }
        // p / div / blockquote
        const text = b.textContent.trim();
        const ul = newItem(cls, text);
        const par = b.parentNode;
        if (!par) return;
        par.replaceChild(ul, b);
        // el contenteditable a veces anida bloques dentro de un <p>: los sacamos al nivel del editor
        let up = par;
        while (up && up !== rte) {
          if (/^(P|DIV|BLOCKQUOTE|LI)$/.test(up.tagName) && up.querySelector('ul,ol,div,blockquote')) {
            const parent = up.parentNode, ref = up.nextSibling;
            while (up.firstChild) parent.insertBefore(up.firstChild, ref);
            up.remove();
            up = parent;
          } else break;
        }
        placeCaret(ul.querySelector('.lbl'), true);
        fixListItems();
        schedule();
      }
      function fixListItems() {
        rte.querySelectorAll('ul.chk > li, ul.rad > li').forEach(function (li) {
          const kind = li.parentNode.classList.contains('chk') ? 'chk' : 'rad';
          let box = null;
          for (let i = 0; i < li.children.length; i++) { const c = li.children[i]; if (c.classList.contains('box') || c.classList.contains('dot')) { box = c; break; } }
          let lbl = null;
          for (let i = 0; i < li.children.length; i++) { const c = li.children[i]; if (c.classList.contains('lbl')) { lbl = c; break; } }
          if (!lbl) {
            lbl = document.createElement('span'); lbl.className = 'lbl';
            const rest = Array.from(li.childNodes).filter(function (n) { return n !== box; });
            rest.forEach(function (n) { lbl.appendChild(n); });
            li.appendChild(lbl);
          }
          if (!box) {
            box = document.createElement('span');
            box.className = kind === 'chk' ? 'box' : 'dot';
            box.innerHTML = kind === 'chk' ? E.ic('check') : '<i></i>';
            li.insertBefore(box, li.firstChild);
          }
        });
      }
      function selectRadio(li) {
        const ul = li.parentNode;
        ul.querySelectorAll('li').forEach(function (x) { x.classList.toggle('sel', x === li); });
      }
      function toggleIndent() {
        const b = blockOf(selNode());
        if (!b) return;
        const target = b.tagName === 'LI' ? b.parentNode : b;
        if (!target || target === rte) return;
        let lvl = 0;
        for (let i = 1; i <= 4; i++) if (target.classList.contains('ind' + i)) lvl = i;
        target.classList.remove('ind1', 'ind2', 'ind3', 'ind4');
        if (lvl < 4) target.classList.add('ind' + (lvl + 1));
        schedule(); updateTb();
      }
      function toggleBullet() {
        try { document.execCommand('insertUnorderedList'); } catch (e) { /* nada */ }
        rte.querySelectorAll('ul').forEach(function (u) {
          if (!u.classList.contains('bul') && !u.classList.contains('chk') && !u.classList.contains('rad')) u.classList.add('bul');
        });
        schedule(); updateTb();
      }
      function insertTabline() {
        const b = topOf(selNode());
        const el = document.createElement('div');
        el.className = 'tabline';
        el.innerHTML = '<span>Etiqueta</span><span class="gap"></span><span class="num">0</span>';
        if (b && b.parentNode === rte) rte.insertBefore(el, b.nextSibling); else rte.appendChild(el);
        placeCaret(el.querySelector('span'), true);
        schedule();
      }
      function updateTb() {
        const n = selNode();
        root.querySelectorAll('.tb').forEach(function (b) {
          const c = b.dataset.cmd;
          let on = false;
          if (c === 'bold' || c === 'italic' || c === 'underline') { try { on = document.queryCommandState(c); } catch (e) { on = false; } }
          else if (n) {
            const blk = blockOf(n);
            if (c === 'indent') { const t = blk ? (blk.tagName === 'LI' ? blk.parentNode : blk) : null; on = !!(t && /ind[1-4]/.test(t.className || '')); }
            if (c === 'list') on = !!(n.closest && n.closest('ul.bul'));
            if (c === 'chk') on = !!(n.closest && n.closest('ul.chk'));
            if (c === 'rad') on = !!(n.closest && n.closest('ul.rad'));
          }
          b.classList.toggle('on', !!on);
        });
      }

      const tb = $('#edTb');
      tb.addEventListener('mousedown', function (e) { e.preventDefault(); });
      tb.addEventListener('click', function (e) {
        const b = e.target.closest('.tb'); if (!b) return;
        e.preventDefault();
        rte.focus();
        const c = b.dataset.cmd;
        if (c === 'bold' || c === 'italic' || c === 'underline') { try { document.execCommand(c); } catch (err) { /* nada */ } schedule(); updateTb(); }
        else if (c === 'indent') toggleIndent();
        else if (c === 'list') toggleBullet();
        else if (c === 'chk') toChecklist('chk');
        else if (c === 'rad') toChecklist('rad');
        else if (c === 'tab') insertTabline();
      });

      rte.addEventListener('click', function (e) {
        const box = e.target.closest('.box');
        if (box) { e.preventDefault(); const li = box.closest('li'); if (li) { li.classList.toggle('done'); schedule(); } return; }
        const dot = e.target.closest('.dot');
        if (dot) { e.preventDefault(); const li = dot.closest('li'); if (li) { selectRadio(li); schedule(); } return; }
      });
      rte.addEventListener('input', function () { fixListItems(); schedule(); updateTb(); });
      rte.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey) return;
        const n = selNode(); if (!n) return;
        const li = n.closest ? n.closest('li') : null;
        if (!li || !li.parentNode) return;
        const ul = li.parentNode;
        if (ul.parentNode !== rte || !(ul.classList.contains('chk') || ul.classList.contains('rad'))) return;
        const lbl = li.querySelector('.lbl');
        const txt = (lbl ? lbl.textContent : li.textContent).replace(/\u200B/g, '').trim();
        if (txt) return;
        e.preventDefault();
        const after = li.nextElementSibling;
        li.remove();
        const p = document.createElement('p'); p.innerHTML = '<br>';
        if (!ul.children.length) {
          ul.parentNode.replaceChild(p, ul);
        } else if (after) {
          const ul2 = document.createElement('ul'); ul2.className = ul.className;
          while (after) { const nx = after.nextElementSibling; ul2.appendChild(after); after = nx; }
          ul.parentNode.insertBefore(ul2, ul.nextSibling);
          ul.parentNode.insertBefore(p, ul2);
        } else {
          ul.parentNode.insertBefore(p, ul.nextSibling);
        }
        placeCaret(p, true);
        fixListItems(); schedule(); updateTb();
      });
      rte.addEventListener('keyup', updateTb);
      rte.addEventListener('mouseup', updateTb);
      rte.addEventListener('paste', function (e) {
        e.preventDefault();
        const txt = (e.clipboardData || window.clipboardData).getData('text/plain') || '';
        try { document.execCommand('insertText', false, txt); } catch (err) { /* nada */ }
        schedule();
      });
      title.addEventListener('input', schedule);
      title.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); rte.focus(); placeCaret(rte.querySelector('p') || rte, false); } });

      const onSel = function () { if (!destroyed && document.activeElement === rte) updateTb(); };
      document.addEventListener('selectionchange', onSel);

      dateInp.addEventListener('change', function () {
        if (dateInp.value) { date = dateInp.value; paintHead(); schedule(); }
      });

      root.querySelector('#edSeg').addEventListener('click', async function (e) {
        const b = e.target.closest('[data-k]'); if (!b) return;
        const k = b.dataset.k;
        if (k === kind) return;
        await save();
        if (saved) {
          const rec = (kind === 'notes' ? E.S.notes : E.S.journal).find(function (x) { return x.id === id; });
          const base = { id: id, title: title.value.trim(), html: cleanHtml(), createdAt: createdAt, updatedAt: Date.now() };
          if (kind === 'journal') { await E.removeJournal(id); await E.saveNote(base); }
          else { await E.removeNote(id); base.date = date; base.time = time; await E.saveJournal(base); }
          if (rec) { /* referencia antigua fuera */ }
        }
        kind = k;
        paintHead();
        updateTb();
      });

      root.addEventListener('click', function (e) {
        const a = e.target.closest('[data-act]');
        if (!a) return;
        const act = a.dataset.act;
        if (act === 'back' || act === 'done') {
          if (act === 'done' && title.value.trim() && !rte.textContent.trim() && rte.querySelectorAll('li').length === 0) { /* sólo título: se guarda igual */ }
          save().then(function () { E.Router.back(); });
        }
      });

      // primera vez: si es nueva, enfocar el título
      if (!entry) setTimeout(function () { try { title.focus(); } catch (e) { /* nada */ } }, 120);

      return {
        destroy: function () {
          destroyed = true;
          document.removeEventListener('selectionchange', onSel);
          if (dirty || saveTimer) { save(); }
        }
      };
    }
  };
})();
