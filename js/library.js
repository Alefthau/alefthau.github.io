/* Estante · Librería (01) */
(function () {
  'use strict';
  const E = window.Estante;
  E.Screens = E.Screens || {};

  const FILTERS = [['todo', 'Todo'], ['leyendo', 'Leyendo'], ['leido', 'Leído'], ['proximo', 'Próximo'], ['porleer', 'Por leer'], ['fav', 'Favoritos']];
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
      if (!lib.view) lib.view = 'grid';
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
        '<input type="text" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="Buscar por título, autor, ISBN o etiqueta" aria-label="Buscar por título, autor, ISBN o etiqueta">' +
        '<button class="clr" data-act="clearq" aria-label="Borrar búsqueda">' + E.ic('x') + '</button></div>' +
        '<button class="filter-btn view-btn" data-act="view" id="libView" aria-label="Cambiar entre cuadrícula y lista" title="Cuadrícula o lista">' + E.ic('grid') + '</button>' +
        '<button class="filter-btn" data-act="sort" aria-label="Ordenar">' + E.ic('sliders') + '</button></div>' +
        '<div class="chips" id="libChips"></div><div class="chips tagbar" id="libTagChips" hidden></div><div id="libHero"></div><div class="shelves" id="libShelf"></div>' +
        E.nav('library');

      const $ = function (s) { return root.querySelector(s); };
      const avatar = $('.avatar'), chips = $('#libChips'), tagChips = $('#libTagChips'), heroBox = $('#libHero'), shelf = $('#libShelf'), input = $('#libSearch input'), search = $('#libSearch');

      function paintHead() {
        const name = ((S.profile && S.profile.name) || '').trim();
        avatar.textContent = (name || 'L').charAt(0).toUpperCase();
        const greet = $('#libGreet');
        if (greet) greet.textContent = E.greetLine(name);
      }

      function allTags() {
        const map = {};
        E.S.books.forEach(function (b) { (b.tags || []).forEach(function (t) { if (t) map[t] = (map[t] || 0) + 1; }); });
        return Object.keys(map).sort(function (a, b) { return E.naturalCompare(a, b); });
      }
      function sourceName(b) {
        if (!b.sourceId) return '';
        const src = (E.S.sources || []).find(function (x) { return x.id === b.sourceId; });
        return src ? (src.name || src.type || '') : '';
      }
      function favHTML(b) {
        return '<span class="fav' + (b.favorite ? ' on' : '') + '" data-fav="' + b.id + '" role="button" tabindex="0" aria-label="' + (b.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos') + '" aria-pressed="' + (b.favorite ? 'true' : 'false') + '" title="' + (b.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos') + '">' + E.ic('heart') + '</span>';
      }

      function paint() {
        paintHead();
        const all = E.S.books;
        const empty = all.length === 0;
        $('#libSearchRow').hidden = empty;
        search.classList.toggle('has-q', !!query);
        if (input.value !== query) input.value = query;
        const vbtn = $('#libView'); if (vbtn) vbtn.innerHTML = E.ic(lib.view === 'list' ? 'list' : 'grid');

        // contadores
        const counts = { todo: all.length, leyendo: 0, leido: 0, proximo: 0, porleer: 0, fav: 0 };
        all.forEach(function (b) { if (counts[b.status] != null) counts[b.status]++; if (b.favorite) counts.fav++; });
        if (empty) { chips.hidden = true; heroBox.innerHTML = ''; }
        else {
          chips.hidden = false;
          chips.innerHTML = FILTERS.map(function (f) {
            return '<button class="chip' + (lib.filter === f[0] ? ' on' : '') + '" data-chip="' + f[0] + '">' + (f[0] === 'fav' ? E.ic('heart') + ' ' : '') + f[1] + (f[0] === 'todo' ? '' : ' <b>' + counts[f[0]] + '</b>') + '</button>';
          }).join('');
        }

        // etiquetas libres y colecciones (listas del usuario)
        const tags = allTags();
        const cols = (E.S.collections || []).slice().sort(function (a, b) { return E.naturalCompare(a.name || '', b.name || ''); });
        const hasBar = !empty && (tags.length > 0 || cols.length > 0);
        tagChips.hidden = !hasBar;
        root.classList.toggle('has-tagbar', hasBar);
        if (hasBar) {
          let th = '<button class="chip' + (!lib.tag && !lib.col ? ' on' : '') + '" data-tagfilter="">Todas</button>';
          cols.forEach(function (c) { th += '<button class="chip' + (lib.col === c.id ? ' on' : '') + '" data-colfilter="' + c.id + '">' + E.ic('list') + ' ' + E.esc(c.name || 'Lista') + ' <b>' + (c.bookIds || []).filter(function (id) { return E.getBook(id); }).length + '</b></button>'; });
          tags.forEach(function (t) { th += '<button class="chip' + (lib.tag === t ? ' on' : '') + '" data-tagfilter="' + E.esc(t) + '">' + E.ic('tag') + ' ' + E.esc(t) + '</button>'; });
          tagChips.innerHTML = th;
        }

        const q = E.stripAccents(query.trim());
        const hero = (!empty && (lib.filter === 'todo' || lib.filter === 'leyendo') && !q && !lib.tag && !lib.col) ? heroBook() : null;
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
          shelf.className = 'shelves';
          shelf.innerHTML = '<div class="empty-lib"><div class="art">' + emptyArt() + '</div><h2>Tu estantería está vacía</h2>' +
            '<p>Añade tus libros desde el móvil o desde la nube. EPUB, PDF, cómics CBZ/CBR, DOC, DOCX, MOBI, FB2, AZW3, TXT, Markdown y RTF.</p>' +
            '<button class="btn btn-primary" data-act="add">' + E.ic('plus') + 'Añadir libros</button>' +
            '<div class="hint">también puedes arrastrarlos aquí</div></div>';
          return;
        }

        const col = lib.col ? cols.find(function (c) { return c.id === lib.col; }) : null;
        let list = all.filter(function (b) {
          if (lib.filter === 'fav') { if (!b.favorite) return false; }
          else if (lib.filter !== 'todo' && b.status !== lib.filter) return false;
          if (col && (col.bookIds || []).indexOf(b.id) < 0) return false;
          if (lib.tag && (b.tags || []).indexOf(lib.tag) < 0) return false;
          if (hero && b.id === hero.id) return false;
          if (q) {
            const hay = E.stripAccents([b.title, b.author, b.isbn, b.language, (b.language && E.OpenRouter ? E.OpenRouter.langName(b.language) : ''), (b.tags || []).join(' '), (b.collections || []).join(' '), b.publisher, b.genre, b.format, sourceName(b)].join(' '));
            if (hay.indexOf(q) < 0) return false;
          }
          return true;
        });
        list = sortBooks(list, lib.sort);
        if (!list.length) {
          shelf.className = 'shelves';
          shelf.innerHTML = '<div class="no-results"><div class="serif">' + (q ? 'Sin resultados' : 'Nada por aquí') + '</div><p>' +
            (q ? 'No hay ningún libro que coincida con «' + E.esc(query.trim()) + '».' : 'No hay libros en esta selección.') +
            '</p><button data-act="reset">Ver todos los libros</button></div>';
          return;
        }
        shelf.className = 'shelves' + (lib.view === 'list' ? ' list-view' : '');
        if (lib.view === 'list') {
          shelf.innerHTML = list.map(function (b) {
            const st = E.STATUS[b.status] || E.STATUS.porleer;
            return '<div class="lrow"><button class="lrow-main" data-book="' + b.id + '">' + E.coverHTML(b) +
              '<span class="lrow-txt"><b class="serif">' + E.esc(b.title) + '</b><small>' + E.esc(b.author || 'Sin autor') + (b.isbn ? ' · ISBN ' + E.esc(b.isbn) : '') + '</small>' +
              '<span class="lrow-meta"><span class="st ' + st.cls + '"><i></i>' + st.label + '</span>' + (b.rating ? E.starsHTML(b.rating) : '') + (b.language ? '<span class="ltag lang">' + E.esc(E.OpenRouter ? E.OpenRouter.langName(b.language) : b.language) + '</span>' : '') + ((b.tags && b.tags.length) ? '<span class="ltag">' + E.esc(b.tags.slice(0, 2).join(' · ')) + '</span>' : '') + '</span></span></button>' + favHTML(b) + '</div>';
          }).join('');
          return;
        }
        let html = '';
        for (let i = 0; i < list.length; i += 3) {
          html += '<div class="row shelf">';
          list.slice(i, i + 3).forEach(function (b) {
            const st = E.STATUS[b.status] || E.STATUS.porleer;
            html += '<div class="book-cell"><button class="book" data-book="' + b.id + '">' + E.coverHTML(b) +
              '<div class="b-title">' + E.esc(b.title) + '</div>' +
              '<div class="b-author">' + E.esc(b.author || 'Sin autor') + '</div>' +
              '<div class="b-foot">' + (b.rating ? E.starsHTML(b.rating) : '') + '<span class="st ' + st.cls + (b.rating ? '' : ' only') + '"><i></i>' + st.label + '</span></div></button>' + favHTML(b) + '</div>';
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
          '<p class="lead">Guarda en un archivo tu nombre, los datos de tus libros (valoración, estado, progreso, marcador, nota, idioma, etiquetas, colecciones y favorito), las anotaciones y resaltados, las traducciones, el diario, las notas, las fuentes y los ajustes. La clave de OpenRouter no se incluye. Los archivos de los libros tampoco.</p>' +
          '<button class="opt" data-bk="export"><span class="oi">' + E.ic('drive') + '</span><span class="ot"><b>Exportar copia de seguridad</b><small>' + (nativeFolder ? 'Guarda un archivo .estante en la carpeta elegida abajo (o en Descargas/Estante)' : (E.Backup && E.Backup.hasNativeSave() ? 'Guarda un archivo .estante en Descargas/Estante' : 'Descarga un archivo .estante con tus datos')) + '</small></span></button>' +
          '<button class="opt" data-bk="import"><span class="oi">' + E.ic('folder') + '</span><span class="ot"><b>Importar copia de seguridad</b><small>Restaura tus datos desde un archivo .estante o .json</small></span></button>' +
          '</div>' +
          '<div class="bk-sec or-sec"><h3 class="serif">OpenRouter y traducción</h3>' +
          '<p class="lead">Conecta tu cuenta de OpenRouter para traducir selecciones, párrafos o libros enteros. La clave se guarda cifrada en este dispositivo (Android Keystore en la app; Web Crypto en el navegador), no se vuelve a mostrar y no se incluye en las copias de seguridad.</p>' +
          '<div id="orBox"></div></div>' +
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

        /* ---------- OpenRouter (v2.0) ---------- */
        const orBox = sh.el.querySelector('#orBox');
        let orShow = false, orEditKey = false, orModels = null, orTestMsg = '', orTestOk = null, orTesting = false;
        const nativeKey = !!(window.EstanteAndroid && typeof window.EstanteAndroid.secretSave === 'function');
        function esc(v) { return E.esc(v == null ? '' : v); }
        function orOpts(list, cur) {
          const free = list.filter(function (m) { return m.free; }), paid = list.filter(function (m) { return !m.free; });
          const opt = function (m) { return '<option value="' + esc(m.id) + '"' + (cur === m.id ? ' selected' : '') + '>' + esc(m.name) + ' · ' + (m.ctx ? Math.round(m.ctx / 1000) + 'k' : '¿?') + '</option>'; };
          return '<option value="">— ' + list.length + ' ' + E.plural(list.length, 'modelo', 'modelos') + ' —</option>' +
            (free.length ? '<optgroup label="Gratuitos (' + free.length + ')">' + free.slice(0, 150).map(opt).join('') + '</optgroup>' : '') +
            (paid.length ? '<optgroup label="De pago (' + paid.length + ')">' + paid.slice(0, 200).map(opt).join('') + '</optgroup>' : '');
        }
        function paintOR() {
          if (!orBox || !orBox.isConnected) return;
          const OR = E.OpenRouter;
          const cfg = OR.config();
          const saved = OR.keyAvailable;
          let h = '';
          if (saved && !orEditKey) {
            h += '<div class="or-saved"><span class="or-ok">' + E.ic('check') + '</span><span><b>Clave guardada</b><small>' + (nativeKey ? 'Cifrada con el Android Keystore del móvil.' : 'Cifrada con Web Crypto en este navegador.') + ' No se vuelve a mostrar y no entra en las copias de seguridad ni en los registros.</small></span></div>' +
              '<div class="or-btns"><button class="btn btn-ghost btn-sm" id="orReplace">Reemplazar clave</button><button class="btn btn-ghost btn-sm" id="orDel">' + E.ic('trash') + ' Eliminar</button></div>';
          } else {
            h += '<div class="field"><label for="orKey">Clave de API de OpenRouter</label><div class="key-row"><input id="orKey" type="' + (orShow ? 'text' : 'password') + '" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-or-v1-…" aria-label="Clave de API de OpenRouter"><button class="key-eye" id="orEye" type="button" aria-label="' + (orShow ? 'Ocultar clave' : 'Mostrar clave') + '">' + (orShow ? 'Ocultar' : 'Mostrar') + '</button></div>' +
              '<p class="or-help">Se guarda cifrada y sólo se muestra «Clave guardada». Puedes conseguir una en <a href="https://openrouter.ai/keys" target="_blank" rel="noopener">openrouter.ai/keys</a>.</p></div>' +
              '<div class="or-btns"><button class="btn btn-primary btn-sm" id="orSaveKey">' + E.ic('key') + ' Guardar</button>' + (saved ? '<button class="btn btn-ghost btn-sm" id="orCancelKey">Cancelar</button>' : '') + '</div>';
          }
          h += '<div class="or-h"><label>Modelo</label></div>' +
            '<div class="or-model"><input class="field-in" id="orModel" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="ID del modelo, p. ej. openrouter/free" value="' + esc(cfg.model) + '" aria-label="ID del modelo"><button class="btn btn-ghost btn-sm" id="orLoad">' + E.ic('refresh') + ' ' + (orModels ? 'Actualizar' : 'Cargar modelos') + '</button></div>';
          if (orModels) {
            h += '<div class="or-models"><input class="field-in" id="orModelQ" type="search" placeholder="Filtrar entre ' + orModels.length + ' modelos…" autocomplete="off" aria-label="Filtrar modelos"><select id="orModelSel" aria-label="Lista de modelos">' + orOpts(orModels, cfg.model) + '</select></div>';
          } else {
            h += '<p class="or-help">La lista de modelos se consulta a openrouter.ai sin usar tu clave. También puedes escribir el ID a mano.</p>';
          }
          if (OR.hasFreeRouter()) {
            h += '<label class="or-chk"><input type="checkbox" id="orFree"' + (cfg.model === 'openrouter/free' ? ' checked' : '') + '><span>Usar el router gratuito de OpenRouter (<b>openrouter/free</b>): elige solo modelos gratuitos. La disponibilidad y los límites cambian con el tiempo y no están garantizados.</span></label>';
          }
          h += '<div class="or-grid">' +
            '<div class="field"><label for="orLang">Idioma destino</label><select id="orLang">' + OR.LANG.map(function (l) { return '<option value="' + l[0] + '"' + (cfg.target === l[0] ? ' selected' : '') + '>' + esc(l[1]) + '</option>'; }).join('') + '</select></div>' +
            '<div class="field"><label for="orStyle">Estilo</label><select id="orStyle">' + OR.STYLES.map(function (l) { return '<option value="' + l[0] + '"' + (cfg.style === l[0] ? ' selected' : '') + '>' + esc(l[1]) + '</option>'; }).join('') + '</select></div>' +
            '<div class="field"><label for="orBlock">Bloque (caracteres)</label><input id="orBlock" type="number" inputmode="numeric" min="600" max="8000" step="200" value="' + (cfg.block || 2400) + '"></div>' +
            '<div class="field"><label for="orRetries">Reintentos</label><input id="orRetries" type="number" inputmode="numeric" min="0" max="5" step="1" value="' + (cfg.retries == null ? 2 : cfg.retries) + '"></div>' +
            '<div class="field"><label for="orPrev">Contexto anterior</label><input id="orPrev" type="number" inputmode="numeric" min="0" max="3000" step="50" value="' + (cfg.ctxPrev || 0) + '"></div>' +
            '<div class="field"><label for="orNext">Contexto siguiente</label><input id="orNext" type="number" inputmode="numeric" min="0" max="3000" step="50" value="' + (cfg.ctxNext || 0) + '"></div>' +
            '</div>' +
            '<div class="field"><label for="orGloss">Glosario (opcional)</label><textarea id="orGloss" class="field-ta" rows="3" placeholder="Una correspondencia por línea: Elfstone = Piedra de los Elfos">' + esc(cfg.glossary || '') + '</textarea></div>';
          h += '<div class="or-btns"><button class="btn btn-ghost btn-sm" id="orTest"' + (orTesting ? ' disabled' : '') + '>' + E.ic('signal') + ' ' + (orTesting ? 'Comprobando…' : 'Probar conexión') + '</button></div>' +
            (orTestMsg ? '<p class="or-test ' + (orTestOk ? 'ok' : 'bad') + '">' + esc(orTestMsg) + '</p>' : '') +
            '<p class="or-help">Aviso: al traducir, el texto seleccionado o el libro entero se envía a OpenRouter y a los servidores del modelo elegido. No se envía nada hasta que lo pidas tú; antes de traducir un libro completo la app pide confirmación con una estimación.</p>';
          orBox.innerHTML = h;

          const g = function (id) { return orBox.querySelector('#' + id); };
          const eye = g('orEye');
          if (eye) eye.addEventListener('click', function () { const inp = g('orKey'); orShow = !orShow; inp.type = orShow ? 'text' : 'password'; eye.textContent = orShow ? 'Ocultar' : 'Mostrar'; eye.setAttribute('aria-label', orShow ? 'Ocultar clave' : 'Mostrar clave'); });
          const sk = g('orSaveKey');
          if (sk) sk.addEventListener('click', async function () {
            const inp = g('orKey'); const v = inp.value.trim();
            if (!v) { E.toast('Escribe la clave de OpenRouter'); try { inp.focus(); } catch (e) { /* nada */ } return; }
            sk.disabled = true;
            try {
              await E.OpenRouter.saveKey(v);
              inp.value = ''; orEditKey = false; orShow = false; orTestMsg = ''; orTestOk = null;
              E.toast('Clave guardada cifrada en este dispositivo');
              paintOR();
            } catch (e) { sk.disabled = false; E.toast((e && e.message) || 'No se pudo guardar la clave', { ms: 4400 }); }
          });
          const rp = g('orReplace'); if (rp) rp.addEventListener('click', function () { orEditKey = true; orShow = false; paintOR(); const k = g('orKey'); if (k) { try { k.focus(); } catch (e) { /* nada */ } } });
          const ck = g('orCancelKey'); if (ck) ck.addEventListener('click', function () { orEditKey = false; paintOR(); });
          const del = g('orDel');
          if (del) del.addEventListener('click', function () {
            E.confirmSheet({ title: '¿Eliminar la clave de OpenRouter?', text: 'Se borrará de este dispositivo. Las traducciones ya hechas no se tocan; para volver a traducir tendrás que escribir la clave otra vez.', ok: 'Eliminar clave', danger: true }).then(async function (ok) {
              if (!ok) { reopenOR(); return; }
              await E.OpenRouter.deleteKey();
              orEditKey = false; orTestMsg = ''; orTestOk = null;
              E.toast('Clave eliminada');
              reopenOR();
            });
          });
          const mi = g('orModel'); if (mi) mi.addEventListener('change', function () { E.OpenRouter.setConfig({ model: mi.value.trim() }); });
          const ld = g('orLoad');
          if (ld) ld.addEventListener('click', async function () {
            ld.disabled = true; ld.innerHTML = E.ic('refresh') + ' Cargando…';
            try { orModels = await E.OpenRouter.listModels(true); E.toast(orModels.length + ' modelos disponibles', { ms: 2200 }); }
            catch (e) { E.toast((e && e.message) || 'No se pudo cargar la lista de modelos', { ms: 4400 }); }
            paintOR();
          });
          const sel = g('orModelSel');
          if (sel) sel.addEventListener('change', function () { if (!sel.value) return; E.OpenRouter.setConfig({ model: sel.value }); paintOR(); });
          const mq = g('orModelQ');
          if (mq && orModels) mq.addEventListener('input', function () {
            const q2 = E.stripAccents(mq.value.trim().toLowerCase());
            const s2 = g('orModelSel'); if (!s2) return;
            const list = orModels.filter(function (m) { return !q2 || E.stripAccents((m.name + ' ' + m.id).toLowerCase()).indexOf(q2) >= 0; });
            s2.innerHTML = orOpts(list, E.OpenRouter.config().model);
          });
          const fr = g('orFree');
          if (fr) fr.addEventListener('change', function () {
            const cur = E.OpenRouter.config().model;
            E.OpenRouter.setConfig({ model: fr.checked ? 'openrouter/free' : (cur === 'openrouter/free' ? '' : cur) });
            paintOR();
          });
          const bind = function (id, key, num, min, max) {
            const el = g(id); if (!el) return;
            el.addEventListener('change', function () {
              let v = num ? parseInt(el.value, 10) : el.value;
              if (num) { if (isNaN(v)) v = min; v = Math.max(min, Math.min(max, v)); el.value = v; }
              const patch = {}; patch[key] = v;
              E.OpenRouter.setConfig(patch);
            });
          };
          bind('orLang', 'target'); bind('orStyle', 'style'); bind('orBlock', 'block', true, 600, 8000); bind('orRetries', 'retries', true, 0, 5);
          bind('orPrev', 'ctxPrev', true, 0, 3000); bind('orNext', 'ctxNext', true, 0, 3000); bind('orGloss', 'glossary');
          const tb = g('orTest');
          if (tb) tb.addEventListener('click', async function () {
            orTesting = true; orTestMsg = 'Comprobando la conexión con OpenRouter…'; orTestOk = null; paintOR();
            let r;
            try { r = await E.OpenRouter.testConnection(); } catch (e) { r = { ok: false, message: (e && e.message) || 'No se pudo conectar con OpenRouter.' }; }
            orTesting = false; orTestOk = !!r.ok; orTestMsg = r.message || (r.ok ? 'Conexión correcta.' : 'No se pudo conectar.');
            paintOR();
          });
        }
        function reopenOR() {
          const s2 = openProfile();
          if (s2 && s2.el) { const b = s2.el.querySelector('.or-sec'); if (b && b.scrollIntoView) { try { b.scrollIntoView({ block: 'start' }); } catch (e) { /* nada */ } } }
        }
        paintOR();

        sh.el.querySelectorAll('[data-bk]').forEach(function (b) {
          b.addEventListener('click', function () {
            const k = b.dataset.bk;
            if (k === 'export') { E.Backup.exportNow().then(function () { if (nativeFolder) paintFolder(); }); }
            else if (k === 'import') { E.Backup.pickFile(); sh.close(); }
          });
        });
        return sh;
      }

      root.addEventListener('click', function (e) {
        const chip = e.target.closest('[data-chip]');
        if (chip) { lib.filter = chip.dataset.chip; E.saveSettings(); paint(); shelf.scrollTop = 0; return; }
        const fav = e.target.closest('[data-fav]');
        if (fav) {
          e.preventDefault(); e.stopPropagation();
          const fb = E.getBook(fav.dataset.fav);
          if (fb) {
            fb.favorite = !fb.favorite;
            E.putBook(fb).then(function () { paint(); E.toast(fb.favorite ? 'Añadido a favoritos' : 'Quitado de favoritos', { ms: 1600 }); });
          }
          return;
        }
        const tf = e.target.closest('[data-tagfilter]');
        if (tf) { const v = tf.dataset.tagfilter; lib.tag = (v && lib.tag !== v) ? v : ''; lib.col = ''; E.saveSettings(); paint(); shelf.scrollTop = 0; return; }
        const cf = e.target.closest('[data-colfilter]');
        if (cf) { lib.col = (lib.col === cf.dataset.colfilter) ? '' : cf.dataset.colfilter; lib.tag = ''; E.saveSettings(); paint(); shelf.scrollTop = 0; return; }
        const book = e.target.closest('[data-book]');
        if (book) { E.Router.go('ficha', { id: book.dataset.book }); return; }
        const hero = e.target.closest('[data-hero]');
        if (hero) { if (e.target.closest('.hero-go')) E.openReader(hero.dataset.hero); else E.Router.go('ficha', { id: hero.dataset.hero }); return; }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        const a = act.dataset.act;
        if (a === 'sort') openSort();
        else if (a === 'view') { lib.view = lib.view === 'list' ? 'grid' : 'list'; E.saveSettings(); paint(); }
        else if (a === 'profile') openProfile();
        else if (a === 'clearq') { query = ''; paint(); }
        else if (a === 'hero') { const h = heroBook(); if (h) E.openReader(h.id); }
        else if (a === 'add') E.Router.tab('folders');
        else if (a === 'reset') { query = ''; lib.filter = 'todo'; lib.tag = ''; lib.col = ''; E.saveSettings(); paint(); }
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
