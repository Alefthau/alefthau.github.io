/* Estante · Librería (01) */
(function () {
  'use strict';
  const E = window.Estante;
  E.Screens = E.Screens || {};

  const FILTERS = [['todo', 'Todo'], ['leyendo', 'Leyendo'], ['leido', 'Leído'], ['proximo', 'Próximo'], ['porleer', 'Por leer']];
  const SORTS = [['recent', 'Añadidos recientemente', 'Los últimos que han entrado en tu estantería'], ['read', 'Últimos leídos', 'Los que has abierto hace menos tiempo'], ['title', 'Título, de la A a la Z', 'Orden alfabético por título'], ['author', 'Autor, de la A a la Z', 'Orden alfabético por autor'], ['rating', 'Mejor valorados', 'Primero los que tienen más estrellas']];

  function sortBooks(list, sort) {
    const arr = list.slice();
    if (sort === 'title') arr.sort(function (a, b) { return E.naturalCompare(a.title, b.title); });
    else if (sort === 'author') arr.sort(function (a, b) { return E.naturalCompare(a.author || 'zzz', b.author || 'zzz'); });
    else if (sort === 'rating') arr.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0) || (b.addedAt || 0) - (a.addedAt || 0); });
    else if (sort === 'read') arr.sort(function (a, b) { return (b.lastReadAt || b.progress && b.progress.updatedAt || 0) - (a.lastReadAt || a.progress && a.progress.updatedAt || 0); });
    else arr.sort(function (a, b) { return (b.addedAt || 0) - (a.addedAt || 0); });
    return arr;
  }

  function heroBook() {
    const cands = E.S.books.filter(function (b) { return b.status === 'leyendo' && b.progress; });
    if (!cands.length) return null;
    cands.sort(function (a, b) { return ((b.progress.updatedAt || b.lastReadAt || 0) - (a.progress.updatedAt || a.lastReadAt || 0)); });
    return cands[0];
  }

  E.Screens.library = {
    render: function (root) {
      const S = E.S.settings;
      const lib = S.library = S.library || { sort: 'recent', filter: 'todo' };
      let query = '';
      root.className = 'screen lib';
      /* Cabecera apilada de la librería: arriba la fecha y la hora; debajo el título con el logo y el avatar; debajo el saludo. */
      root.innerHTML =
        '<header class="app-head lib-head">' +
          '<div class="lh-top"><span class="lh-date" data-date>' + E.esc(E.fmtDayMonth()) + '</span>' +
          '<span class="lh-time" data-clock aria-hidden="true">' + E.fmtTime(Date.now()) + '</span></div>' +
          '<div class="lh-row"><div class="ah-left">' + E.headTitle('Tu estantería', 'long') + '</div>' +
          '<div class="ah-right"><button class="avatar" data-act="profile" aria-label="Tu perfil"></button></div></div>' +
          '<p class="lh-greet hand" id="libGreet" data-greet></p>' +
        '</header>' +
        '<div class="search-row" id="libSearchRow"><div class="search" id="libSearch">' + E.ic('search') +
        '<input type="text" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="Buscar por título o autor" aria-label="Buscar por título o autor">' +
        '<button class="clr" data-act="clearq" aria-label="Borrar búsqueda">' + E.ic('x') + '</button></div>' +
        '<button class="filter-btn" data-act="sort" aria-label="Ordenar">' + E.ic('sliders') + '</button></div>' +
        '<div class="chips" id="libChips"></div><div id="libHero"></div><div class="shelves" id="libShelf"></div>' +
        E.nav('library');

      const $ = function (s) { return root.querySelector(s); };
      const avatar = $('.avatar'), chips = $('#libChips'), heroBox = $('#libHero'), shelf = $('#libShelf'), input = $('#libSearch input'), search = $('#libSearch');

      function paintHead() {
        const name = ((S.profile && S.profile.name) || '').trim();
        avatar.textContent = (name || 'L').charAt(0).toUpperCase();
        const greet = $('#libGreet');
        if (greet) greet.textContent = E.greetLine(name);
      }

      function paint() {
        paintHead();
        const all = E.S.books;
        const empty = all.length === 0;
        $('#libSearchRow').hidden = empty;
        search.classList.toggle('has-q', !!query);
        if (input.value !== query) input.value = query;

        // contadores
        const counts = { todo: all.length, leyendo: 0, leido: 0, proximo: 0, porleer: 0 };
        all.forEach(function (b) { if (counts[b.status] != null) counts[b.status]++; });
        if (empty) { chips.hidden = true; heroBox.innerHTML = ''; }
        else {
          chips.hidden = false;
          chips.innerHTML = FILTERS.map(function (f) {
            return '<button class="chip' + (lib.filter === f[0] ? ' on' : '') + '" data-chip="' + f[0] + '">' + f[1] + (f[0] === 'todo' ? '' : ' <b>' + counts[f[0]] + '</b>') + '</button>';
          }).join('');
        }

        const q = E.stripAccents(query.trim());
        const hero = (!empty && (lib.filter === 'todo' || lib.filter === 'leyendo') && !q) ? heroBook() : null;
        root.classList.toggle('no-hero', !hero);

        if (hero) {
          const p = hero.progress || {};
          const pct = E.clamp(Math.round(p.percent || 0), 0, 100);
          const chap = p.chapterTitle ? ' · Cap. ' + (p.chapterNum || 1) + ', «' + E.esc(p.chapterTitle) + '»' : '';
          heroBox.innerHTML = '<section class="hero" data-hero="' + hero.id + '">' + E.coverHTML(hero) +
            '<div class="hero-txt"><span class="eyebrow">Continuar leyendo</span><h2 class="serif">' + E.esc(hero.title) + '</h2>' +
            '<div class="hero-meta">' + E.esc(hero.author || '') + chap + '</div>' +
            '<div class="progress"><span style="width:' + pct + '%"></span></div>' +
            '<div class="hero-prog"><span><b>' + pct + ' %</b> leído</span><span>' + (p.page || 1) + ' de ' + (p.total || 1) + ' páginas</span></div></div>' +
            '<button class="hero-go" data-act="hero" aria-label="Seguir leyendo">' + E.ic('chevR') + '</button></section>';
        } else heroBox.innerHTML = '';

        if (empty) {
          shelf.innerHTML = '<div class="empty-lib"><div class="art">' + emptyArt() + '</div><h2>Tu estantería está vacía</h2>' +
            '<p>Añade tus libros desde el móvil o desde la nube. EPUB, PDF, cómics CBZ/CBR, DOC, DOCX, MOBI y FB2.</p>' +
            '<button class="btn btn-primary" data-act="add">' + E.ic('plus') + 'Añadir libros</button>' +
            '<div class="hint">también puedes arrastrarlos aquí</div></div>';
          return;
        }

        let list = all.filter(function (b) {
          if (lib.filter !== 'todo' && b.status !== lib.filter) return false;
          if (hero && b.id === hero.id) return false;
          if (q) {
            const hay = E.stripAccents((b.title || '') + ' ' + (b.author || ''));
            if (hay.indexOf(q) < 0) return false;
          }
          return true;
        });
        list = sortBooks(list, lib.sort);
        if (!list.length) {
          shelf.innerHTML = '<div class="no-results"><div class="serif">' + (q ? 'Sin resultados' : 'Nada por aquí') + '</div><p>' +
            (q ? 'No hay ningún libro que coincida con «' + E.esc(query.trim()) + '».' : 'No tienes libros en «' + FILTERS.filter(function (f) { return f[0] === lib.filter; })[0][1] + '».') +
            '</p><button data-act="reset">Ver todos los libros</button></div>';
          return;
        }
        let html = '';
        for (let i = 0; i < list.length; i += 3) {
          html += '<div class="row shelf">';
          list.slice(i, i + 3).forEach(function (b) {
            const st = E.STATUS[b.status] || E.STATUS.porleer;
            html += '<button class="book" data-book="' + b.id + '">' + E.coverHTML(b) +
              '<div class="b-title">' + E.esc(b.title) + '</div>' +
              '<div class="b-author">' + E.esc(b.author || 'Sin autor') + '</div>' +
              '<div class="b-foot">' + (b.rating ? E.starsHTML(b.rating) : '') + '<span class="st ' + st.cls + (b.rating ? '' : ' only') + '"><i></i>' + st.label + '</span></div></button>';
          });
          html += '</div>';
        }
        shelf.innerHTML = html;
      }

      function openSort() {
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Ordenar estantería</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div style="margin-top:6px">' + SORTS.map(function (s) {
            return '<button class="opt" data-sort="' + s[0] + '"><span class="oi">' + E.ic(s[0] === 'recent' ? 'clock' : s[0] === 'read' ? 'bookopen' : s[0] === 'title' ? 'note' : s[0] === 'author' ? 'feather' : 'star') + '</span><span class="ot"><b>' + s[1] + '</b><small>' + s[2] + '</small></span>' + (lib.sort === s[0] ? '<span class="pill-val">Elegido</span>' : '') + '</button>';
          }).join('') + '</div><div class="sheet-foot"></div>');
        if (!sh) return;
        sh.el.querySelectorAll('[data-sort]').forEach(function (b) {
          b.addEventListener('click', function () { lib.sort = b.dataset.sort; E.saveSettings(); sh.close(); paint(); shelf.scrollTop = 0; });
        });
      }

      function openProfile() {
        const cur = (S.profile && S.profile.name) || '';
        const nativeFolder = !!(E.Folder && E.Folder.available());
        if (E.Folder) E.Folder.refresh();
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Tu perfil</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<p class="lead">Sólo se usa para saludarte en la librería. Se guarda en este dispositivo.</p>' +
          '<div class="field"><label for="pfName">¿Cómo te llamas?</label><input id="pfName" type="text" maxlength="24" placeholder="Tu nombre" value="' + E.esc(cur) + '"></div>' +
          '<div class="sheet-actions"><button class="btn btn-primary" id="pfSave">Guardar</button></div>' +
          '<div class="bk-sec"><h3 class="serif">Copia de seguridad</h3>' +
          '<p class="lead">Guarda en un archivo tu nombre, los datos de tus libros (valoración, estado, progreso, marcador y nota), el diario, las notas y los ajustes. Los archivos de los libros no se incluyen.</p>' +
          '<button class="opt" data-bk="export"><span class="oi">' + E.ic('drive') + '</span><span class="ot"><b>Exportar copia de seguridad</b><small>' + (nativeFolder ? 'Guarda un archivo .estante en la carpeta elegida abajo (o en Descargas/Estante)' : (E.Backup && E.Backup.hasNativeSave() ? 'Guarda un archivo .estante en Descargas/Estante' : 'Descarga un archivo .estante con tus datos')) + '</small></span></button>' +
          '<button class="opt" data-bk="import"><span class="oi">' + E.ic('folder') + '</span><span class="ot"><b>Importar copia de seguridad</b><small>Restaura tus datos desde un archivo .estante o .json</small></span></button>' +
          '</div>' +
          '<div class="bk-sec dl-sec"><h3 class="serif">Carpeta de copias y descargas</h3>' +
          '<p class="lead">Elige una carpeta de tu móvil para guardar ahí las copias de seguridad y los libros que descargues de la nube. Desde aquí puedes abrirlos, activarlos o eliminarlos.</p>' +
          '<div id="dlBox"></div></div>' +
          '<div class="sheet-foot"></div>', { onClose: function () { if (E.Backup && E.Backup.onSaved === paintFolder) E.Backup.onSaved = null; } });
        if (!sh) return;
        const inp = sh.el.querySelector('#pfName');
        const box = sh.el.querySelector('#dlBox');
        setTimeout(function () { inp.focus(); }, 60);
        function save() {
          const v = inp.value.trim();
          S.profile = S.profile || {};
          S.profile.name = v;
          E.saveSettings(); sh.close(); paint();
        }
        sh.el.querySelector('#pfSave').addEventListener('click', save);
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(); });

        function fmtWhen(ts) {
          if (!ts) return '';
          try { const d = new Date(ts); return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', ''); }
          catch (e) { return ''; }
        }
        function isBackupName(n) { const e = String(n || '').split('.').pop().toLowerCase(); return e === 'estante' || e === 'json'; }
        function isBookName(n) { const e = String(n || '').split('.').pop().toLowerCase(); return E.ACCEPT_EXT.indexOf(e) >= 0; }

        function paintFolder() {
          if (!box.isConnected) return;
          if (!nativeFolder) {
            box.innerHTML = '<p class="lead dl-web">Esta opción sólo está en la app Android. En el navegador, las copias de seguridad se descargan a la carpeta de descargas del navegador y los libros de la nube se leen sin guardarse en el móvil.</p>';
            return;
          }
          const info = E.Folder.refresh();
          let html = '<div class="dl-cur"><span class="dl-ic">' + E.ic('folder') + '</span>' +
            '<span class="dl-txt"><b>' + (info.uri ? E.esc(info.name || 'Carpeta') : 'Sin carpeta elegida') + '</b><small>' +
            (info.uri ? (info.enabled ? 'Aquí se guardan las copias y los libros de la nube' : 'Carpeta desactivada: no se guardará nada en ella') : 'Elige una carpeta de tu móvil') + '</small></span>' +
            '<button class="btn btn-sm btn-ghost" id="dlPick">' + (info.uri ? 'Cambiar' : 'Elegir carpeta') + '</button></div>';
          html += '<label class="dl-sw' + (info.uri ? '' : ' off') + '"><input type="checkbox" id="dlOn"' + (info.enabled ? ' checked' : '') + (info.uri ? '' : ' disabled') + '><span>Guardar las copias en esta carpeta</span></label>';
          let files = [];
          if (info.uri) files = E.Folder.list().filter(function (f) { return f && (isBackupName(f.name) || isBookName(f.name)); });
          html += '<div class="dl-head"><span>Archivos creados</span><small>' + (info.uri ? files.length + ' ' + E.plural(files.length, 'archivo', 'archivos') : '') + '</small></div>';
          if (!info.uri) {
            html += '<p class="dl-empty">Elige una carpeta para ver aquí las copias y los libros descargados.</p>';
          } else if (!files.length) {
            html += '<p class="dl-empty">Todavía no hay archivos en esta carpeta. Aquí aparecerán las copias de seguridad que exportes y los libros que descargues de la nube.</p>';
          } else {
            files.sort(function (a, b) { return (b.modified || 0) - (a.modified || 0); });
            html += '<div class="dl-list">' + files.map(function (f) {
              const bk = isBackupName(f.name);
              return '<div class="dl-row" data-uri="' + E.esc(f.uri || '') + '">' +
                '<span class="dl-kind' + (bk ? ' bk' : '') + '">' + E.ic(bk ? 'drive' : 'bookopen') + '</span>' +
                '<span class="dl-info"><b>' + E.esc(f.name || 'Archivo') + '</b><small>' + (bk ? 'Copia de seguridad' : 'Libro') + ' · ' + E.fmtBytes(f.size || 0) + (f.modified ? ' · ' + fmtWhen(f.modified) : '') + '</small></span>' +
                '<button class="dl-act" data-dlopen="1">' + (bk ? 'Activar' : 'Abrir') + '</button>' +
                '<button class="dl-del" data-dldel="1" aria-label="Eliminar archivo">' + E.ic('trash') + '</button></div>';
            }).join('') + '</div>';
          }
          box.innerHTML = html;
          const pick = box.querySelector('#dlPick');
          if (pick) pick.addEventListener('click', async function () {
            pick.disabled = true;
            const res = await E.Folder.pick();
            if (res && res.ok) {
              E.Folder.setEnabled(true);
              E.toast('Carpeta «' + (E.Folder.info().name || 'elegida') + '» lista para guardar copias y descargas', { ms: 4200 });
            } else if (res && !res.canceled) E.toast((res && res.error) || 'No se pudo elegir la carpeta', { ms: 4200 });
            paintFolder();
          });
          const on = box.querySelector('#dlOn');
          if (on) on.addEventListener('change', function () {
            E.Folder.setEnabled(on.checked);
            paintFolder();
            E.toast(on.checked ? 'Las copias se guardarán en esta carpeta' : 'La carpeta queda desactivada: las copias irán a Descargas/Estante', { ms: 3600 });
          });
          box.querySelectorAll('.dl-row').forEach(function (row) {
            const uri = row.dataset.uri;
            const entry = files.find(function (f) { return f.uri === uri; }) || { name: '', uri: uri };
            const act = row.querySelector('[data-dlopen]');
            if (act) act.addEventListener('click', async function () {
              act.disabled = true;
              const scr = E.screen ? E.screen() : null;
              const esCopia = isBackupName(entry.name);
              // una copia abre su propio cajón (combinar/reemplazar): no se tapa con el indicador de carga
              if (scr && E.loading && !esCopia) E.loading(scr, 'Abriendo «' + (entry.name || 'libro') + '»…');
              try {
                sh.close();
                await E.Folder.activate(entry);
              } catch (e) {
                E.toast((e && e.message) || 'No se pudo abrir el archivo', { ms: 5000 });
              }
              if (scr && E.stopLoading) E.stopLoading(scr);
            });
            const del = row.querySelector('[data-dldel]');
            if (del) del.addEventListener('click', function () {
              // la confirmación sustituye al cajón del perfil: al terminar se vuelve a abrir en la lista
              function backToFolder() { openProfile(); const sb = document.querySelector('.sheet .sheet-body'); if (sb) sb.scrollTop = sb.scrollHeight; }
              E.confirmSheet({ title: '¿Eliminar «' + (entry.name || 'archivo') + '»?', text: isBookName(entry.name) ? 'Se borrará de la carpeta. El libro seguirá en tu estantería, pero si venía de la nube habrá que volver a descargarlo para leerlo.' : 'Se borrará de la carpeta. Si es una copia de seguridad, tus datos actuales no cambian.', ok: 'Eliminar archivo', danger: true }).then(function (ok) {
                if (!ok) { backToFolder(); return; }
                const r = E.Folder.remove(uri);
                if (r && r.ok) E.toast('«' + (entry.name || 'archivo') + '» eliminado', { ms: 3200 });
                else E.toast((r && r.error) || 'No se pudo eliminar el archivo', { ms: 4200 });
                backToFolder();
              });
            });
          });
        }
        paintFolder();
        E.Backup.onSaved = paintFolder;

        sh.el.querySelectorAll('[data-bk]').forEach(function (b) {
          b.addEventListener('click', function () {
            const k = b.dataset.bk;
            if (k === 'export') { E.Backup.exportNow().then(function () { if (nativeFolder) paintFolder(); }); }
            else if (k === 'import') { E.Backup.pickFile(); sh.close(); }
          });
        });
      }

      root.addEventListener('click', function (e) {
        const chip = e.target.closest('[data-chip]');
        if (chip) { lib.filter = chip.dataset.chip; E.saveSettings(); paint(); shelf.scrollTop = 0; return; }
        const book = e.target.closest('[data-book]');
        if (book) { E.Router.go('ficha', { id: book.dataset.book }); return; }
        const hero = e.target.closest('[data-hero]');
        if (hero) { if (e.target.closest('.hero-go')) E.openReader(hero.dataset.hero); else E.Router.go('ficha', { id: hero.dataset.hero }); return; }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        const a = act.dataset.act;
        if (a === 'sort') openSort();
        else if (a === 'profile') openProfile();
        else if (a === 'clearq') { query = ''; paint(); }
        else if (a === 'hero') { const h = heroBook(); if (h) E.openReader(h.id); }
        else if (a === 'add') E.Router.tab('folders');
        else if (a === 'reset') { query = ''; lib.filter = 'todo'; E.saveSettings(); paint(); }
      });

      input.addEventListener('input', function () { query = input.value; search.classList.toggle('has-q', !!query); paint(); });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') input.blur(); });

      // soltar archivos sobre la librería
      let dragDepth = 0;
      root.addEventListener('dragover', function (e) { e.preventDefault(); });
      root.addEventListener('drop', function (e) {
        e.preventDefault();
        const files = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
        if (files.length && E.importFiles) {
          E.importFiles(files).then(function () { paint(); });
        }
      });

      E.bindNav(root, function (n) { E.Router.tab(n); });
      paint();

      return {
        onShow: function () { paint(); },
        destroy: function () {}
      };
    }
  };

  function emptyArt() {
    return '<svg viewBox="0 0 168 132" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M22 112h124"/><rect x="34" y="40" width="22" height="70" rx="2" fill="rgba(201,180,151,.25)"/><rect x="58" y="30" width="22" height="80" rx="2" fill="rgba(201,180,151,.4)"/><rect x="82" y="44" width="22" height="66" rx="2" fill="rgba(201,180,151,.25)"/>' +
      '<rect x="106" y="36" width="22" height="74" rx="2" transform="rotate(9 117 73)" fill="rgba(201,180,151,.4)"/><circle cx="140" cy="30" r="10"/><path d="M140 24v12M134 30h12"/></svg>';
  }
})();
