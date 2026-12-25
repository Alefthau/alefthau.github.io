/* Estante · Carpetas (importar desde el móvil, URL o WebDAV) */
(function () {
  'use strict';
  const E = window.Estante;
  E.Screens = E.Screens || {};

  const MIME_EXT = {
    'application/epub+zip': 'epub', 'application/pdf': 'pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/msword': 'doc',
    'application/x-mobipocket-ebook': 'mobi', 'application/vnd.comicbook+zip': 'cbz', 'application/x-cbr': 'cbr', 'application/vnd.comicbook-rar': 'cbr',
    'application/zip': 'cbz', 'application/x-zip-compressed': 'cbz',
    'application/x-fictionbook+xml': 'fb2', 'application/x-fictionbook': 'fb2'
  };
  const MIME = { epub: 'application/epub+zip', pdf: 'application/pdf', cbz: 'application/vnd.comicbook+zip', cbr: 'application/x-cbr', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', mobi: 'application/x-mobipocket-ebook', fb2: 'application/x-fictionbook+xml' };

  function extOf(name) { return (String(name || '').split('.').pop() || '').toLowerCase(); }
  function stripExt(name) { return String(name || '').replace(/\.[^.]+$/, ''); }
  function guessExt(name, type) {
    const e = extOf(name);
    if (E.ACCEPT_EXT.indexOf(e) >= 0) return e;
    return MIME_EXT[String(type || '').split(';')[0].trim().toLowerCase()] || '';
  }
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }

  /* ---------- importar un archivo ---------- */
  E.importBookFile = async function (file, opts) {
    opts = opts || {};
    const ext = extOf(file.name);
    if (E.ACCEPT_EXT.indexOf(ext) < 0) return { status: 'error', error: 'Formato no admitido (.' + (ext || '?') + '). Se admiten EPUB, PDF, CBZ, CBR, DOC, DOCX, MOBI y FB2.' };
    const dup = E.S.books.find(function (b) { return b.fileName === file.name && b.fileSize === file.size; });
    // si el libro ya tiene archivo, no se vuelve a importar; si viene de una copia de seguridad y aún no lo tiene, se le une
    if (dup && dup.fileBlob && dup.content) return { status: 'dup', book: dup };
    const relink = !!dup;
    let res;
    if (opts.parsed) {
      res = opts.parsed; // ya leído por quien llama (siembra de los libros de ejemplo)
    } else {
      const buf = await file.arrayBuffer();
      try {
        res = await E.Parsers.parse(buf, file.name);
      } catch (e) {
        return { status: 'error', error: (e && e.message) || 'No se pudo leer el archivo.' };
      }
    }
    const meta = res.meta || {};
    const now = Date.now();
    if (relink) {
      // el archivo vuelve a su ficha: se conservan valoración, estado, progreso, marcador y nota
      dup.fileBlob = file;
      dup.content = res.content;
      dup.format = dup.format || res.format;
      if (!dup.coverBlob && res.coverBlob) { dup.coverBlob = res.coverBlob; dup._coverUrl = ''; }
      if (res.meta && res.meta.pages && !(dup.meta && dup.meta.pages)) dup.meta = Object.assign({}, dup.meta || {}, { pages: res.meta.pages });
      dup.missing = false;
      dup.updatedAt = now;
      await E.putBook(dup);
      return { status: 'linked', book: dup };
    }
    const book = {
      id: E.uid(), fileName: file.name, fileSize: file.size, format: res.format,
      title: (meta.title || '').trim() || stripExt(file.name), author: (meta.author || '').trim(), authors: meta.authors || [],
      publisher: meta.publisher || '', year: meta.year || '', isbn: meta.isbn || '', language: meta.language || '',
      synopsis: meta.synopsis || '', genre: meta.genre || '', meta: { pages: meta.pages || 0 },
      coverBlob: res.coverBlob || null, content: res.content, fileBlob: file,
      rating: 0, status: 'porleer', note: '', progress: null,
      addedAt: now, updatedAt: now, sourceId: opts.sourceId || null
    };
    await E.putBook(book);
    return { status: 'ok', book: book };
  };

  /* ---------- importar un libro SIN copiarlo: sólo metadatos y portada ----------
     El archivo se queda donde está (carpeta del móvil) y sólo se guarda una referencia
     {kind:'local', uri, name, size, path}. Al abrirlo se lee de nuevo desde su carpeta. */
  E.importBookRef = async function (ref, opts) {
    opts = opts || {};
    const ext = extOf(ref.name);
    if (E.ACCEPT_EXT.indexOf(ext) < 0) return { status: 'error', error: 'Formato no admitido (.' + (ext || '?') + '). Se admiten EPUB, PDF, CBZ, CBR, DOC, DOCX, MOBI y FB2.' };
    const dup = E.S.books.find(function (b) { return b.fileName === ref.name && b.fileSize === ref.size; }) ||
      E.S.books.find(function (b) { return b.ref && b.ref.kind === 'local' && b.ref.uri === ref.uri; });
    if (dup && (dup.fileBlob || dup.ref)) return { status: 'dup', book: dup };
    const relink = !!dup;
    let bytes;
    try { bytes = E.Folder.readBytes(ref.uri); }
    catch (e) { return { status: 'error', error: (e && e.message) || 'No se pudo leer el archivo.' }; }
    if (!bytes || !bytes.length) return { status: 'error', error: 'El archivo está vacío o no se pudo abrir.' };
    let res;
    try { res = await E.Parsers.peek(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ref.name); }
    catch (e) { return { status: 'error', error: (e && e.message) || 'No se pudo leer el archivo.' }; }
    const meta = res.meta || {};
    const now = Date.now();
    const newRef = { kind: 'local', uri: ref.uri, name: ref.name, size: ref.size || bytes.length, path: ref.path || ref.name };
    if (relink) {
      // el archivo vuelve a su ficha: se conservan valoración, estado, progreso, marcador y nota
      dup.ref = newRef;
      dup.fileBlob = null;
      dup.content = res.content || dup.content || null;
      dup.format = dup.format || res.format;
      dup.fileSize = dup.fileSize || newRef.size;
      if (!dup.coverBlob && res.coverBlob) { dup.coverBlob = res.coverBlob; dup._coverUrl = ''; }
      if (res.meta && res.meta.pages && !(dup.meta && dup.meta.pages)) dup.meta = Object.assign({}, dup.meta || {}, { pages: res.meta.pages });
      dup.missing = false;
      dup.updatedAt = now;
      if (E.BookFile) E.BookFile.forget(dup.id);
      await E.putBook(dup);
      return { status: 'linked', book: dup };
    }
    const book = {
      id: E.uid(), fileName: ref.name, fileSize: newRef.size, format: res.format,
      title: (meta.title || '').trim() || stripExt(ref.name), author: (meta.author || '').trim(), authors: meta.authors || [],
      publisher: meta.publisher || '', year: meta.year || '', isbn: meta.isbn || '', language: meta.language || '',
      synopsis: meta.synopsis || '', genre: meta.genre || '', meta: { pages: meta.pages || 0 },
      coverBlob: res.coverBlob || null, content: res.content || null, fileBlob: null, ref: newRef,
      rating: 0, status: 'porleer', note: '', progress: null,
      addedAt: now, updatedAt: now, sourceId: opts.sourceId || null, missing: false
    };
    await E.putBook(book);
    return { status: 'ok', book: book };
  };

  /* ---------- importar varios ---------- */
  E.importFiles = async function (files, opts) {
    opts = opts || {};
    files = Array.prototype.slice.call(files || []);
    const scr = E.screen();
    const out = { ok: [], linked: [], dup: [], errors: [] };
    for (let i = 0; i < files.length; i++) {
      let f = files[i];
      const label = opts.folder
        ? 'Importando ' + (i + 1) + ' de ' + files.length + ' · «' + f.name + '»'
        : 'Importando «' + f.name + '»' + (files.length > 1 ? ' · ' + (i + 1) + ' de ' + files.length : '');
      if (scr) E.loading(scr, label + '…', files.length > 1 ? i / files.length : null);
      await E.sleep(20);
      try {
        if (opts.load) {
          // la carpeta nativa se lee archivo a archivo para no llenar la memoria
          const loaded = await opts.load(f, i);
          if (!loaded) throw new Error('No se pudo leer el archivo.');
          f = loaded;
        }
        const r = await E.importBookFile(f, opts);
        if (r.status === 'ok') out.ok.push(r.book);
        else if (r.status === 'linked') out.linked.push(r.book);
        else if (r.status === 'dup') out.dup.push(r.book);
        else out.errors.push({ name: f.name, msg: r.error });
      } catch (e) { out.errors.push({ name: f.name, msg: (e && e.message) || 'Error inesperado al leer el archivo.' }); }
    }
    if (scr) E.stopLoading(scr);
    if (opts.onDone) { try { opts.onDone(); } catch (e) { /* seguimos */ } }
    if (opts.folder) {
      // resumen de carpeta: cuántos libros había y cuántos se añadieron
      const added = out.ok.length, dup = out.dup.length, err = out.errors.length;
      const linked = out.linked.length;
      let msg = files.length + ' ' + E.plural(files.length, 'libro encontrado', 'libros encontrados') + ' en la carpeta: ' +
        added + ' ' + E.plural(added, 'añadido', 'añadidos');
      if (linked) msg += ', ' + linked + ' ' + E.plural(linked, 'unido a su ficha', 'unidos a su ficha');
      if (dup) msg += ', ' + dup + ' ya ' + E.plural(dup, 'estaba', 'estaban');
      if (err) msg += ', ' + err + ' con error';
      E.toast(msg, (added || linked) ? { action: 'Ver', ms: 5500, onAction: function () { E.Router.tab('library'); } } : { ms: 5000 });
      if (out.errors.length) showErrors(out.errors);
      return out;
    }
    // resumen
    if (out.ok.length === 1 && !out.errors.length && !out.dup.length && !out.linked.length) {
      E.toast('«' + out.ok[0].title + '» añadido a tu estantería', { action: 'Ver', ms: 4500, onAction: function () { E.Router.go('ficha', { id: out.ok[0].id }); } });
    } else if (out.ok.length > 1) {
      E.toast(out.ok.length + ' libros añadidos a tu estantería', { action: 'Ver', ms: 4500, onAction: function () { E.Router.tab('library'); } });
    } else if (out.linked.length && !out.ok.length) {
      const b0 = out.linked[0];
      E.toast('«' + b0.title + '» vuelve a tener su archivo: se conservan tu progreso, marcador y notas', { action: 'Ver', ms: 5600, onAction: function () { E.Router.go('ficha', { id: b0.id }); } });
    } else if (out.dup.length && !out.errors.length && !out.ok.length) {
      E.toast('«' + out.dup[0].title + '» ya estaba en tu estantería');
    }
    if (out.errors.length) showErrors(out.errors);
    return out;
  };

  function showErrors(errs) {
    const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">' + (errs.length === 1 ? 'No se pudo añadir el archivo' : 'Algunos archivos no se pudieron añadir') + '</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
      '<div style="margin-top:8px">' + errs.map(function (e) {
        return '<div class="err-row"><b>' + E.esc(e.name) + '</b><span>' + E.esc(e.msg) + '</span></div>';
      }).join('') + '</div>' +
      '<div class="sheet-actions"><button class="btn btn-ghost" data-close>Entendido</button></div><div class="sheet-foot"></div>');
    if (!sh) return;
    sh.el.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { sh.close(); }); });
  }

  /* ---------- fuentes de nube ---------- */
  const CLOUD = [
    ['Google Drive', 'drive', 'Conecta tu cuenta de Google'],
    ['Dropbox', 'cloud', 'Conecta tu cuenta de Dropbox'],
    ['OneDrive', 'cloud', 'Conecta tu cuenta de Microsoft']
  ];

  /* Libro de la nube: al añadirlo NO se descarga nada; se guarda la dirección.
     La descarga se hace al abrirlo (y en la app Android se guarda en la carpeta de descargas elegida). */
  async function addCloudBook(url, name, headers, sourceId) {
    let fname = name || decodeURIComponent((url.split('?')[0].split('#')[0].split('/').pop() || 'libro'));
    let ext = extOf(fname);
    if (E.ACCEPT_EXT.indexOf(ext) < 0) {
      // puede que la URL no acabe en la extensión: probamos con la del nombre o la última parte
      ext = guessExt(fname, '');
      if (ext) fname = fname + '.' + ext;
    }
    if (E.ACCEPT_EXT.indexOf(extOf(fname)) < 0) throw new Error('La dirección no apunta a un formato admitido (EPUB, PDF, CBZ/CBR, DOC/DOCX, MOBI o FB2).');
    const dup = E.S.books.find(function (b) { return b.ref && b.ref.kind === 'cloud' && b.ref.url === url; }) ||
      E.S.books.find(function (b) { return b.fileName === fname && b.ref && b.ref.kind === 'cloud'; });
    if (dup) return { status: 'dup', book: dup };
    const now = Date.now();
    const book = {
      id: E.uid(), fileName: fname, fileSize: 0, format: extOf(fname),
      title: stripExt(fname), author: '', authors: [], publisher: '', year: '', isbn: '', language: '', synopsis: '', genre: '',
      meta: { pages: 0 }, coverBlob: null, content: null, fileBlob: null,
      ref: { kind: 'cloud', url: url, name: fname, headers: headers || {}, sourceId: sourceId || null },
      rating: 0, status: 'porleer', note: '', progress: null,
      addedAt: now, updatedAt: now, sourceId: sourceId || null, missing: false
    };
    await E.putBook(book);
    return { status: 'ok', book: book };
  }

  async function davList(url, user, pass) {
    const headers = { 'Depth': '1', 'Content-Type': 'application/xml; charset=utf-8' };
    if (user) headers['Authorization'] = 'Basic ' + b64(user + ':' + (pass || ''));
    let r;
    try {
      r = await fetch(url, { method: 'PROPFIND', headers: headers, body: '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/><d:resourcetype/><d:getcontentlength/></d:prop></d:propfind>' });
    } catch (e) { throw new Error('No se pudo conectar con el servidor WebDAV (sin conexión o sin permiso de otro origen).'); }
    if (r.status === 401 || r.status === 403) throw new Error('El servidor WebDAV rechazó el usuario o la contraseña (' + r.status + ').');
    if (r.status !== 207 && !r.ok) throw new Error('El servidor WebDAV respondió ' + r.status + '.');
    const text = await r.text();
    const xml = new DOMParser().parseFromString(text, 'application/xml');
    const resp = Array.prototype.slice.call(xml.getElementsByTagNameNS('DAV:', 'response'));
    const out = [];
    resp.forEach(function (n) {
      const hrefEl = n.getElementsByTagNameNS('DAV:', 'href')[0];
      if (!hrefEl) return;
      let href = hrefEl.textContent.trim();
      let abs; try { abs = new URL(href, url).href; } catch (e) { return; }
      if (E.ACCEPT_EXT.indexOf(extOf(decodeURIComponent(abs))) < 0) return;
      let name = decodeURIComponent(abs.split('?')[0].split('/').pop() || 'libro');
      out.push({ url: abs, name: name });
    });
    return out;
  }

  /* ---------- carpeta web: listado de un índice HTML (Apache/nginx/autoindex o una página con enlaces) ---------- */
  const WEB_MAX_PAGES = 40, WEB_MAX_FILES = 400, WEB_MAX_DEPTH = 5;

  async function webFetch(url) {
    let r;
    try { r = await fetch(url, { credentials: 'omit', redirect: 'follow', cache: 'no-store' }); }
    catch (e) {
      throw new Error('No se pudo leer la página. Puede que el servidor no permita leerla desde otro origen (CORS) o que no haya conexión. Si es un servidor de archivos con usuario y contraseña, prueba con «Carpeta WebDAV (PROPFIND)».');
    }
    if (r.status === 401 || r.status === 403) throw new Error('El servidor no deja leer esa página (' + r.status + '). Si la carpeta está protegida, prueba con «Carpeta WebDAV (PROPFIND)».');
    if (!r.ok) throw new Error('El servidor respondió ' + r.status + ' al pedir la página.');
    return r;
  }

  function cleanName(raw) {
    let n = String(raw || '');
    try { n = decodeURIComponent(n); } catch (e) { /* se queda tal cual */ }
    return n.replace(/\s+/g, ' ').trim();
  }

  /* Saca de la página los enlaces a subcarpetas y a libros. Ignora ordenaciones (?C=N;O=D…), el enlace al padre (../), anclas y otros formatos. */
  function parseListing(html, baseUrl) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const baseEl = doc.querySelector('base[href]');
    let base = baseUrl;
    if (baseEl) { try { base = new URL(baseEl.getAttribute('href'), baseUrl).href; } catch (e) { /* base normal */ } }
    let basePath = '/'; try { basePath = new URL(base).pathname; } catch (e) { /* nada */ }
    const dirs = [], files = [], seen = {};
    Array.prototype.forEach.call(doc.querySelectorAll('a[href]'), function (a) {
      const raw = (a.getAttribute('href') || '').trim();
      if (!raw || raw[0] === '#' || raw[0] === '?') return;
      if (/^(javascript|mailto|tel|data|ftp):/i.test(raw)) return;
      let u; try { u = new URL(raw, base); } catch (e) { return; }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      const txt = (a.textContent || '').replace(/\s+/g, ' ').trim();
      const low = txt.toLowerCase();
      if (/^(\.\.?\/?|parent directory|parent|subir|volver|ir arriba|arriba|up|\.\.\/)$/.test(low) || /^parent directory/i.test(low) || /^volver a /.test(low)) return;
      if (u.pathname === basePath && (u.search || u.pathname.endsWith('/'))) return; /* enlace a la propia página o a una ordenación */
      if (u.pathname === basePath) return;
      /* el padre (o cualquier carpeta que contenga a la actual) no es una subcarpeta: evita bucles */
      if (u.pathname.endsWith('/') && basePath.indexOf(u.pathname) === 0) return;
      if (u.pathname.indexOf(basePath) !== 0) return; /* enlaces a otra rama del sitio: fuera */
      const segs = u.pathname.split('/').filter(Boolean);
      const name = cleanName(segs[segs.length - 1] || '');
      if (!name) return;
      if (seen[u.href]) return;
      if (u.pathname.endsWith('/')) {
        seen[u.href] = 1;
        dirs.push({ name: name, url: u.href });
      } else {
        const ext = extOf(name);
        if (E.ACCEPT_EXT.indexOf(ext) < 0) return;
        seen[u.href] = 1;
        let size = 0;
        const row = a.closest('tr') || a.parentElement;
        const rest = row ? (row.textContent || '') : '';
        const m = rest.match(/(\d+(?:[.,]\d+)?)\s*([KMGT])(?:i?B)?\b/i);
        if (m) { const mult = { K: 1024, M: 1048576, G: 1073741824, T: 1099511627776 }[m[2].toUpperCase()]; size = Math.round(parseFloat(m[1].replace(',', '.')) * mult); }
        files.push({ name: name, url: u.href, size: size });
      }
    });
    return { dirs: dirs, files: files };
  }

  /* Recorre la carpeta y sus subcarpetas (con tope de páginas, libros y profundidad, y sin visitar dos veces la misma). */
  async function webCrawl(rootUrl, onProgress) {
    const out = [], seenDir = {}, seenFile = {}, queue = [{ url: rootUrl, depth: 0 }];
    let pages = 0;
    while (queue.length && pages < WEB_MAX_PAGES && out.length < WEB_MAX_FILES) {
      const it = queue.shift();
      if (seenDir[it.url]) continue;
      seenDir[it.url] = 1;
      let r;
      try { r = await webFetch(it.url); } catch (e) { if (it.depth === 0) throw e; continue; }
      let html = '';
      try { html = await r.text(); } catch (e) { continue; }
      pages++;
      const L = parseListing(html, r.url || it.url);
      L.files.forEach(function (f) { if (!seenFile[f.url] && out.length < WEB_MAX_FILES) { seenFile[f.url] = 1; out.push(f); } });
      if (onProgress) onProgress(out.length);
      if (it.depth < WEB_MAX_DEPTH) L.dirs.forEach(function (d) { if (!seenDir[d.url]) queue.push({ url: d.url, depth: it.depth + 1 }); });
    }
    return out;
  }

  /* ---------- puente con la app Android: selector nativo de carpeta ---------- */
  function isBookFile(name) { return E.ACCEPT_EXT.indexOf(extOf(name)) >= 0; }
  function hasNativeFolder() { return !!(window.EstanteAndroid && typeof window.EstanteAndroid.pickFolder === 'function'); }
  const NATIVE_CHUNK = 256 * 1024;
  let folderWait = null;
  // La app Android llama aquí cuando ha terminado de recorrer la carpeta elegida
  // (incluidas todas sus subcarpetas): {ok, canceled, folder, files:[{name, path, size}], error}
  window.__estanteFolderPicked = function (res) {
    const w = folderWait; folderWait = null;
    if (typeof res === 'string') { try { res = JSON.parse(res); } catch (e) { res = { ok: false, error: 'Respuesta no válida del selector de carpetas' }; } }
    if (w) w(res || { ok: false, error: 'El selector de carpetas no respondió' });
  };
  function nativePickFolder() {
    return new Promise(function (resolve) {
      folderWait = resolve;
      try { window.EstanteAndroid.pickFolder(); }
      catch (e) { folderWait = null; resolve({ ok: false, error: (e && e.message) || 'No se pudo abrir el selector de carpetas' }); }
    });
  }
  function b64ToBytes(s) {
    const bin = atob(s), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  // Lee un archivo de la carpeta elegida por trozos (base64) y lo convierte en File
  function readNativeFile(index, info) {
    const parts = [];
    let offset = 0;
    for (let guard = 0; guard < 20000; guard++) {
      const chunk = window.EstanteAndroid.readChunk(index, offset, NATIVE_CHUNK);
      if (!chunk) break;
      const u8 = b64ToBytes(chunk);
      if (!u8.length) break;
      parts.push(u8);
      offset += u8.length;
      if (u8.length < NATIVE_CHUNK) break;
    }
    if (!parts.length && info && info.size > 0) return null;
    return new File(parts, info.name, { type: MIME[extOf(info.name)] || 'application/octet-stream' });
  }

  /* ---------- pantalla Carpetas ---------- */
  E.Screens.folders = {
    render: function (root) {
      root.className = 'screen list carpetas';
      root.innerHTML = E.head({
        left: E.headTitle('Carpetas'),
        right: '<button class="round-btn" data-act="addsrc" aria-label="Añadir dirección">' + E.ic('plus') + '</button>'
      }) +
        '<div class="list-scroll" id="fScroll"></div>' + E.nav('folders') +
        '<input type="file" id="fInput" multiple accept="' + E.ACCEPT_ATTR + '" hidden>' +
        '<input type="file" id="fDir" webkitdirectory directory multiple hidden>';

      const scroll = root.querySelector('#fScroll');
      const fInput = root.querySelector('#fInput'), fDir = root.querySelector('#fDir');

      function paint() {
        const books = E.S.books.slice().sort(function (a, b) { return (b.addedAt || 0) - (a.addedAt || 0); });
        let html = '<div class="drop" id="fDrop"><div class="dic">' + E.ic('folder') + '</div><b>Añade libros a tu estantería</b>' +
          '<small>EPUB · PDF · CBZ y CBR · DOC y DOCX · MOBI · FB2</small>' +
          '<small style="display:block;margin-top:3px">Si eliges una carpeta, se añaden también los libros de sus subcarpetas.</small>' +
          '<div class="rowbtns"><button class="btn btn-primary" data-act="pick">' + E.ic('plus') + 'Elegir archivos</button><button class="btn btn-ghost" data-act="dir">' + E.ic('folder') + 'Elegir carpeta</button></div></div>';

        html += '<div class="sec-title"><h2>Fuentes</h2><small>' + (1 + E.S.sources.length) + ' activas</small></div>';
        html += '<div class="src"><div class="si">' + E.ic('note') + '</div><div class="stxt"><b>Este móvil</b><small>Lo que añades desde el dispositivo</small></div><span class="tagstate">Activa</span></div>';
        E.S.sources.forEach(function (s) {
          html += '<div class="src" data-src="' + s.id + '"><div class="si">' + E.ic(s.type === 'webdav' || s.type === 'web' ? 'folder' : 'globe') + '</div><div class="stxt"><b>' + E.esc(s.name || s.url) + '</b><small>' + E.esc(s.type === 'webdav' ? 'WebDAV · ' : s.type === 'web' ? 'Carpeta web · ' : 'URL · ') + E.esc(s.url) + '</small></div><span class="tagstate">' + (s.lastCount ? s.lastCount + ' libros' : 'Conectada') + '</span><button class="moreb" data-srcmore="' + s.id + '" aria-label="Opciones de la fuente">' + E.ic('more') + '</button></div>';
        });
        CLOUD.forEach(function (c) {
          html += '<div class="src soon"><div class="si">' + E.ic(c[1]) + '</div><div class="stxt"><b>' + c[0] + '</b><small>' + c[2] + '</small></div><span class="soon-tag">Próximamente</span></div>';
        });
        html += '<button class="src add-src" data-act="addsrc"><div class="si">' + E.ic('plus') + '</div><div class="stxt"><b>Añadir una dirección</b><small>Un EPUB o PDF por URL, una carpeta web con listado o un catálogo WebDAV</small></div>' + E.ic('chevR') + '</button>';

        html += '<div class="sec-title"><h2>En tu estantería</h2><small>' + books.length + ' ' + E.plural(books.length, 'libro', 'libros') + '</small></div>';
        if (!books.length) {
          html += '<div class="empty-list" style="padding:18px 10px"><p>Todavía no has añadido ningún libro.</p></div>';
        } else {
          html += '<div class="imp-list">' + books.map(function (b) {
            return '<div class="imp-row" data-book="' + b.id + '">' + E.coverHTML(b) +
              '<div class="it"><b>' + E.esc(b.title) + '</b><small><span class="fmt">' + (E.FORMAT_LABEL[b.format] || b.format) + '</span>' + E.fmtBytes(b.fileSize || 0) + ' · ' + E.esc(b.author || 'Sin autor') + '</small></div>' +
              '<button class="delb" data-del="' + b.id + '" aria-label="Eliminar libro">' + E.ic('trash') + '</button></div>';
          }).join('') + '</div>';
        }
        scroll.innerHTML = html;
      }

      async function importPicked(fileList) {
        if (!fileList || !fileList.length) return;
        await E.importFiles(fileList);
        paint();
      }

      fInput.addEventListener('change', function () { importPicked(fInput.files).then(function () { fInput.value = ''; }); });
      // Navegador: <input webkitdirectory> ya entrega los archivos de todas las subcarpetas
      fDir.addEventListener('change', async function () {
        const all = Array.prototype.slice.call(fDir.files || []);
        fDir.value = '';
        if (!all.length) return;
        const books = all.filter(function (f) { return isBookFile(f.name); });
        if (!books.length) { E.toast('No se encontraron libros en esa carpeta ni en sus subcarpetas', { ms: 4200 }); return; }
        await E.importFiles(books, { folder: true });
        paint();
      });

      // App Android: selector nativo de carpeta + recorrido recursivo con DocumentsContract.
      // Importación perezosa: de cada libro sólo se leen metadatos y portada; el archivo no se copia.
      function closeNativeFolder() { try { window.EstanteAndroid.closeFolder && window.EstanteAndroid.closeFolder(); } catch (e) { /* seguimos */ } }
      async function pickFolderNative() {
        const scr = E.screen();
        if (scr) E.loading(scr, 'Buscando libros en la carpeta y sus subcarpetas…');
        const res = await nativePickFolder();
        if (!res || !res.ok) {
          if (scr) E.stopLoading(scr);
          if (res && res.canceled) return; // el usuario cerró el selector
          E.toast((res && res.error) || 'No se pudo leer la carpeta');
          return;
        }
        const list = (res.files || []).filter(function (f) { return isBookFile(f.name); });
        if (!list.length) {
          closeNativeFolder();
          if (scr) E.stopLoading(scr);
          E.toast('No se encontraron libros en esa carpeta ni en sus subcarpetas', { ms: 4200 });
          return;
        }
        const out = { ok: [], linked: [], dup: [], errors: [] };
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          if (scr) E.loading(scr, 'Indexando ' + (i + 1) + ' de ' + list.length + ' · «' + f.name + '»…', Math.round(i * 100 / list.length));
          await E.sleep(16);
          try {
            const r = await E.importBookRef({ kind: 'local', uri: f.uri, name: f.name, size: f.size || 0, path: f.path || f.name });
            if (r.status === 'ok') out.ok.push(r.book);
            else if (r.status === 'linked') out.linked.push(r.book);
            else if (r.status === 'dup') out.dup.push(r.book);
            else out.errors.push({ name: f.name, msg: r.error });
          } catch (e) { out.errors.push({ name: f.name, msg: (e && e.message) || 'Error inesperado al leer el archivo.' }); }
        }
        closeNativeFolder();
        if (scr) E.stopLoading(scr);
        const added = out.ok.length, linked = out.linked.length, dup = out.dup.length, err = out.errors.length;
        let msg = list.length + ' ' + E.plural(list.length, 'libro encontrado', 'libros encontrados') + ' en la carpeta: ' +
          added + ' ' + E.plural(added, 'añadido', 'añadidos');
        if (linked) msg += ', ' + linked + ' ' + E.plural(linked, 'unido a su ficha', 'unidos a su ficha');
        if (dup) msg += ', ' + dup + ' ya ' + E.plural(dup, 'estaba', 'estaban');
        if (err) msg += ', ' + err + ' con error';
        E.toast(msg, (added || linked) ? { action: 'Ver', ms: 5500, onAction: function () { E.Router.tab('library'); } } : { ms: 5000 });
        if (out.errors.length) showErrors(out.errors);
        paint();
      }

      function openAddSource() {
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Añadir una dirección</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<div id="srForm">' +
          '<p class="lead">Puedes enlazar un archivo suelto (EPUB, PDF, CBZ…), una <b>carpeta web</b> con su listado de enlaces o un catálogo WebDAV. La dirección se guarda en tu móvil.</p>' +
          '<div class="field"><label for="srName">Nombre (opcional)</label><input id="srName" type="text" placeholder="Mi biblioteca"></div>' +
          '<div class="field"><label for="srUrl">Dirección</label><input id="srUrl" type="url" inputmode="url" placeholder="https://…"></div>' +
          '<div class="field"><label for="srType">Tipo</label><select id="srType"><option value="url">Archivo por URL directa</option><option value="web">Carpeta web (índice HTML)</option><option value="webdav">Carpeta WebDAV (PROPFIND)</option></select></div>' +
          '<div class="field" id="srAuth1"><label for="srUser">Usuario (sólo WebDAV, opcional)</label><input id="srUser" type="text" autocomplete="off"></div>' +
          '<div class="field" id="srAuth2"><label for="srPass">Contraseña (sólo WebDAV, opcional)</label><input id="srPass" type="password" autocomplete="off"></div>' +
          '<div class="sheet-actions"><button class="btn btn-primary" id="srGo">Conectar e importar</button></div></div>' +
          '<div id="srBrowse" hidden></div><div class="sheet-foot"></div>');
        if (!sh) return;
        const q = function (sel) { return sh.el.querySelector(sel); };
        const form = q('#srForm'), browse = q('#srBrowse'), go = q('#srGo'), typeSel = q('#srType');
        const BTN = { url: 'Conectar e importar', web: 'Ver la carpeta', webdav: 'Conectar e importar' };
        function syncType() {
          const t = typeSel.value;
          go.textContent = BTN[t] || 'Conectar e importar';
          q('#srAuth1').hidden = t !== 'webdav'; q('#srAuth2').hidden = t !== 'webdav';
        }
        typeSel.addEventListener('change', syncType); syncType();

        /* --- navegador de la carpeta web (dentro de esta misma hoja) --- */
        const W = { root: '', name: '', stack: [], dirs: [], files: [], sel: {}, selDir: {} };
        function cur() { return W.stack[W.stack.length - 1]; }
        function selStore() { const k = cur().url; return W.sel[k] || (W.sel[k] = {}); }
        function dirStore() { const k = cur().url; return W.selDir[k] || (W.selDir[k] = {}); }
        function totals() {
          let f = 0, d = 0;
          Object.keys(W.sel).forEach(function (k) { f += Object.keys(W.sel[k]).length; });
          Object.keys(W.selDir).forEach(function (k) { d += Object.keys(W.selDir[k]).length; });
          return { f: f, d: d };
        }
        function selText() {
          const t = totals();
          if (!t.f && !t.d) return 'Nada marcado';
          const parts = [];
          if (t.f) parts.push(t.f + ' ' + E.plural(t.f, 'libro', 'libros'));
          if (t.d) parts.push(t.d + ' ' + E.plural(t.d, 'carpeta', 'carpetas'));
          return parts.join(' y ') + ' ' + E.plural(t.f + t.d, 'marcado', 'marcados');
        }
        function addLabel() {
          const t = totals();
          if (!t.f && !t.d) return 'Añadir libros';
          if (!t.d) return 'Añadir ' + t.f + ' ' + E.plural(t.f, 'libro', 'libros');
          if (!t.f) return 'Añadir ' + t.d + ' ' + E.plural(t.d, 'carpeta', 'carpetas') + ' entera' + (t.d > 1 ? 's' : '');
          return 'Añadir ' + t.f + ' ' + E.plural(t.f, 'libro', 'libros') + ' y ' + t.d + ' ' + E.plural(t.d, 'carpeta', 'carpetas');
        }
        function allCur() {
          if (!W.files.length && !W.dirs.length) return false;
          return W.files.every(function (f) { return !!selStore()[f.url]; }) && W.dirs.every(function (d) { return !!dirStore()[d.url]; });
        }
        function refreshBar() {
          const c = q('#wbCount'), a = q('#wbAll'), b = q('#wbAdd');
          if (c) c.textContent = selText();
          if (a) a.textContent = allCur() ? 'Quitar todo' : 'Marcar todo';
          if (b) { b.disabled = !(totals().f || totals().d); b.textContent = addLabel(); }
        }
        function paintWeb() {
          const top = cur();
          let h = '<div class="wb-top"><button class="wb-up" id="wbUp"' + (W.stack.length < 2 ? ' disabled' : '') + '>' + E.ic('chevL') + '<span>Subir</span></button>' +
            '<div class="wb-crumbs">' + W.stack.map(function (c, i) {
              const last = i === W.stack.length - 1;
              return (i ? '<span class="wb-sep">›</span>' : '') + (last ? '<b>' + E.esc(c.name) + '</b>' : '<button data-crumb="' + i + '">' + E.esc(c.name) + '</button>');
            }).join('') + '</div></div>' +
            '<div class="wb-url">' + E.esc(top.url) + '</div>' +
            '<div class="wb-bar"><button class="wb-all" id="wbAll">' + (allCur() ? 'Quitar todo' : 'Marcar todo') + '</button><span class="wb-count" id="wbCount">' + E.esc(selText()) + '</span></div>';
          if (!W.dirs.length && !W.files.length) {
            h += '<p class="lead">Esta carpeta no tiene subcarpetas ni libros en formatos admitidos.</p>';
          } else {
            h += '<div class="wb-list">';
            W.dirs.forEach(function (d) {
              h += '<div class="wb-row"><input type="checkbox" class="wb-cb" data-dir="' + E.esc(d.url) + '"' + (dirStore()[d.url] ? ' checked' : '') + ' aria-label="Marcar la carpeta ' + E.esc(d.name) + '">' +
                '<button class="wb-go" data-go="' + E.esc(d.url) + '" data-name="' + E.esc(d.name) + '">' + E.ic('folder') + '<span>' + E.esc(d.name) + '</span></button><small class="wb-meta">carpeta</small></div>';
            });
            W.files.forEach(function (f) {
              h += '<div class="wb-row"><input type="checkbox" class="wb-cb" data-file="' + E.esc(f.url) + '"' + (selStore()[f.url] ? ' checked' : '') + ' aria-label="Marcar ' + E.esc(f.name) + '">' +
                '<span class="wb-nm"><span class="fmt">' + E.esc(extOf(f.name).toUpperCase()) + '</span><span class="wb-fn">' + E.esc(f.name) + '</span></span><small class="wb-meta">' + (f.size ? E.fmtBytes(f.size) : '') + '</small></div>';
            });
            h += '</div>';
          }
          h += '<div class="sheet-actions"><button class="btn btn-primary" id="wbAdd"' + ((totals().f || totals().d) ? '' : ' disabled') + '>' + E.esc(addLabel()) + '</button>' +
            '<button class="btn btn-ghost" id="wbBack">' + E.ic('chevL') + 'Cambiar dirección</button></div>';
          browse.innerHTML = h;
        }
        function showErr(msg) {
          browse.innerHTML = '<div class="wb-err">' + E.ic('globe') + '<p>' + E.esc(msg) + '</p></div>' +
            '<div class="sheet-actions"><button class="btn btn-primary" id="wbBack">' + E.ic('chevL') + 'Probar otra dirección</button>' +
            '<button class="btn btn-ghost" id="wbDav">Usar WebDAV con esta dirección</button></div>';
        }
        function toForm() {
          browse.hidden = true; form.hidden = false;
          go.disabled = false; go.textContent = BTN[typeSel.value] || 'Conectar e importar';
        }
        async function loadDir(url, how, name) {
          browse.innerHTML = '<div class="wb-load"><span class="wb-spin"></span>Leyendo la carpeta…</div>';
          let r;
          try { r = await webFetch(url); }
          catch (e) {
            if (how === 'root') { showErr((e && e.message) || 'No se pudo leer la página.'); return; }
            E.toast((e && e.message) || 'No se pudo leer la carpeta'); paintWeb(); return;
          }
          let html = '';
          try { html = await r.text(); } catch (e) { html = ''; }
          const real = r.url || url;
          if (how === 'root') { W.stack = [{ name: name || 'Carpeta web', url: real }]; W.root = real; }
          else if (how === 'push') W.stack.push({ name: name, url: real });
          cur().url = real;
          const L = parseListing(html, real);
          W.dirs = L.dirs; W.files = L.files;
          if (how === 'root' && !L.dirs.length && !L.files.length) {
            showErr('Esta página no tiene un listado de carpetas ni enlaces a libros en formatos admitidos (EPUB, PDF, CBZ/CBR, DOC/DOCX, MOBI o FB2). Comprueba que la dirección es la de la carpeta (con «/» al final) o que el servidor enseña su índice.');
            return;
          }
          paintWeb();
        }
        browse.addEventListener('change', function (e) {
          const c = e.target;
          if (!c.classList || !c.classList.contains('wb-cb')) return;
          if (c.dataset.dir) { const st = dirStore(); if (c.checked) st[c.dataset.dir] = 1; else delete st[c.dataset.dir]; }
          else if (c.dataset.file) { const st = selStore(); if (c.checked) { const f = W.files.find(function (x) { return x.url === c.dataset.file; }); st[c.dataset.file] = f || { name: cleanName(c.dataset.file.split('/').pop()), url: c.dataset.file }; } else delete st[c.dataset.file]; }
          refreshBar();
        });
        browse.addEventListener('click', async function (e) {
          const t = e.target.closest ? e.target.closest('[data-go],[data-crumb],#wbUp,#wbAll,#wbAdd,#wbBack,#wbDav') : null;
          if (!t) return;
          if (t.id === 'wbBack') { toForm(); return; }
          if (t.id === 'wbDav') { typeSel.value = 'webdav'; toForm(); syncType(); return; }
          if (t.dataset.go) { await loadDir(t.dataset.go, 'push', t.dataset.name || 'Carpeta'); return; }
          if (t.dataset.crumb != null) { const i = +t.dataset.crumb; if (i < W.stack.length - 1) { W.stack = W.stack.slice(0, i + 1); await loadDir(cur().url, 'stay'); } return; }
          if (t.id === 'wbUp') { if (W.stack.length > 1) { W.stack.pop(); await loadDir(cur().url, 'stay'); } return; }
          if (t.id === 'wbAll') {
            const on = allCur();
            if (on) { W.sel = {}; W.selDir = {}; } /* quitar todo: también lo marcado en otras carpetas */
            else {
              const st = selStore(), sd = dirStore();
              W.files.forEach(function (f) { st[f.url] = f; });
              W.dirs.forEach(function (d) { sd[d.url] = 1; });
            }
            paintWeb(); return;
          }
          if (t.id === 'wbAdd') { await addSelected(); }
        });
        async function addSelected() {
          const files = [], dirs = [];
          Object.keys(W.sel).forEach(function (k) { Object.keys(W.sel[k]).forEach(function (u) { files.push(W.sel[k][u]); }); });
          Object.keys(W.selDir).forEach(function (k) { Object.keys(W.selDir[k]).forEach(function (u) { dirs.push(u); }); });
          if (!files.length && !dirs.length) return;
          const b = q('#wbAdd'); b.disabled = true; b.textContent = 'Buscando libros…';
          const all = files.slice(), seen = {};
          files.forEach(function (f) { seen[f.url] = 1; });
          for (let i = 0; i < dirs.length; i++) {
            try {
              const list = await webCrawl(dirs[i], function (n) { b.textContent = 'Buscando libros… ' + (all.length + n); });
              list.forEach(function (f) { if (!seen[f.url]) { seen[f.url] = 1; all.push(f); } });
            } catch (err) { /* una subcarpeta que falla no para las demás */ }
          }
          if (!all.length) { E.toast('No se encontraron libros en lo que has marcado'); b.disabled = false; refreshBar(); return; }
          b.textContent = 'Añadiendo ' + all.length + ' ' + E.plural(all.length, 'libro', 'libros') + '…';
          const src = { id: E.uid(), type: 'web', name: W.name || 'Carpeta web', url: W.root, addedAt: Date.now() };
          let added = 0, dup = 0, err = 0;
          for (let i = 0; i < all.length; i++) {
            try { const r = await addCloudBook(all[i].url, all[i].name, null, src.id); if (r.status === 'ok') added++; else if (r.status === 'dup') dup++; } catch (er) { err++; }
          }
          src.lastCount = added;
          await E.saveSource(src);
          sh.close(); paint();
          let msg = added ? (added === 1 ? '1 libro añadido a tu estantería' : added + ' libros añadidos a tu estantería') : (dup ? 'Esos libros ya estaban en tu estantería' : 'No se pudo añadir ningún libro');
          if (err) msg += ' · ' + err + ' con error';
          E.toast(msg, added ? { action: 'Ver', ms: 5500, onAction: function () { E.Router.tab('library'); } } : { ms: 5000 });
        }

        go.addEventListener('click', async function () {
          const name = q('#srName').value.trim();
          let url = q('#srUrl').value.trim();
          const type = typeSel.value;
          const user = q('#srUser').value, pass = q('#srPass').value;
          if (!/^https?:\/\//i.test(url)) { E.toast('Escribe una dirección que empiece por http:// o https://'); return; }
          if (type === 'web') {
            const clean = url.split('?')[0].split('#')[0];
            if (E.ACCEPT_EXT.indexOf(extOf(clean)) >= 0) {
              /* la dirección ya es la de un libro: se añade directamente */
              go.disabled = true; go.textContent = 'Añadiendo…';
              try {
                const src = { id: E.uid(), type: 'web', name: name || 'Carpeta web', url: url, addedAt: Date.now() };
                const r = await addCloudBook(url, null, null, src.id);
                src.lastCount = r.status === 'ok' ? 1 : 0;
                await E.saveSource(src);
                sh.close(); paint();
                E.toast(r.status === 'ok' ? '«' + r.book.title + '» añadido a tu estantería' : 'Ese libro ya estaba en tu estantería', r.status === 'ok' ? { action: 'Ver', ms: 4500, onAction: function () { E.Router.go('ficha', { id: r.book.id }); } } : { ms: 4000 });
              } catch (err) {
                go.disabled = false; go.textContent = BTN[type] || 'Ver la carpeta';
                E.toast((err && err.message) || 'No se pudo añadir el libro');
              }
              return;
            }
            W.name = name; W.sel = {}; W.selDir = {}; W.root = url;
            form.hidden = true; browse.hidden = false;
            go.disabled = true; go.textContent = 'Leyendo la carpeta…';
            await loadDir(url, 'root', name);
            return;
          }
          btnBusy(true);
          try {
            const src = { id: E.uid(), type: type, name: name || (type === 'webdav' ? 'WebDAV' : decodeURIComponent(url.split('/').pop() || url)), url: url, user: user, pass: pass, addedAt: Date.now() };
            let count = 0, lastErr = null;
            if (type === 'url') {
              const r = await addCloudBook(url, null, null, src.id);
              if (r.status === 'ok') count = 1; else if (r.status === 'dup') count = 1; else lastErr = r.error;
            } else {
              const list = await davList(url, user, pass);
              if (!list.length) throw new Error('La carpeta WebDAV no contiene libros en formatos admitidos.');
              for (let i = 0; i < list.length; i++) {
                const h = user ? { Authorization: 'Basic ' + b64(user + ':' + (pass || '')) } : {};
                try { const r = await addCloudBook(list[i].url, list[i].name, h, src.id); if (r.status === 'ok' || r.status === 'dup') count++; } catch (e) { lastErr = e.message; }
              }
            }
            src.lastCount = count;
            await E.saveSource(src);
            sh.close(); paint();
            E.toast(count ? (count === 1 ? '1 libro importado de la fuente' : count + ' libros importados de la fuente') : 'No se importó ningún libro' + (lastErr ? ': ' + lastErr : ''));
          } catch (err) {
            btnBusy(false);
            E.toast((err && err.message) || 'No se pudo conectar con la dirección');
          }
        });
        function btnBusy(on) { go.disabled = !!on; go.textContent = on ? 'Conectando…' : (BTN[typeSel.value] || 'Conectar e importar'); }
      }

      function openSource(id) {
        const s = E.S.sources.find(function (x) { return x.id === id; }); if (!s) return;
        const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">' + E.esc(s.name || s.url) + '</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
          '<p class="lead" style="word-break:break-all">' + E.esc((s.type === 'webdav' ? 'WebDAV · ' : s.type === 'web' ? 'Carpeta web · ' : 'URL · ') + s.url) + '</p>' +
          '<div style="margin-top:6px"><button class="opt" data-s="re"><span class="oi">' + E.ic('globe') + '</span><span class="ot"><b>Volver a importar</b><small>Busca libros nuevos en esta fuente</small></span></button>' +
          '<button class="opt" data-s="del"><span class="oi" style="background:#F6DED4;color:var(--red)">' + E.ic('trash') + '</span><span class="ot"><b style="color:var(--red)">Eliminar fuente</b><small>Los libros ya importados se quedan en tu estantería</small></span></button></div><div class="sheet-foot"></div>');
        if (!sh) return;
        sh.el.querySelectorAll('[data-s]').forEach(function (b) {
          b.addEventListener('click', async function () {
            sh.close();
            if (b.dataset.s === 'del') { await E.removeSource(s.id); paint(); E.toast('Fuente eliminada'); return; }
            E.toast('Buscando libros nuevos…');
            try {
              let count = 0;
              if (s.type === 'url') { const r = await addCloudBook(s.url, null, null, s.id); if (r.status === 'ok') count = 1; }
              else if (s.type === 'web') {
                const list = await webCrawl(s.url);
                if (!list.length) throw new Error('La página no tiene ahora mismo enlaces a libros en formatos admitidos.');
                for (let i = 0; i < list.length; i++) {
                  try { const r = await addCloudBook(list[i].url, list[i].name, null, s.id); if (r.status === 'ok') count++; } catch (e) { /* seguimos */ }
                }
              } else {
                const list = await davList(s.url, s.user, s.pass);
                for (let i = 0; i < list.length; i++) {
                  const h = s.user ? { Authorization: 'Basic ' + b64(s.user + ':' + (s.pass || '')) } : {};
                  try { const r = await addCloudBook(list[i].url, list[i].name, h, s.id); if (r.status === 'ok') count++; } catch (e) { /* seguimos */ }
                }
              }
              s.lastCount = count; await E.saveSource(s); paint();
              E.toast(count ? count + ' ' + E.plural(count, 'libro nuevo', 'libros nuevos') : 'No hay libros nuevos en esta fuente');
            } catch (err) { E.toast((err && err.message) || 'No se pudo conectar'); }
          });
        });
      }

      function confirmDel(id) {
        const b = E.getBook(id); if (!b) return;
        E.confirmSheet({ title: '¿Eliminar «' + b.title + '»?', text: 'Se borrará de tu estantería con su progreso de lectura, tu nota y tu valoración.', ok: 'Eliminar libro', danger: true }).then(function (ok) {
          if (!ok) return;
          const copy = b;
          E.deleteBook(id).then(function () {
            paint();
            E.toast('«' + copy.title + '» eliminado', { action: 'Deshacer', ms: 6000, onAction: function () { E.putBook(copy).then(paint); } });
          });
        });
      }

      root.addEventListener('click', function (e) {
        const del = e.target.closest('[data-del]');
        if (del) { confirmDel(del.dataset.del); return; }
        const more = e.target.closest('[data-srcmore]');
        if (more) { openSource(more.dataset.srcmore); return; }
        const soon = e.target.closest('.src.soon');
        if (soon) {
          const nm = soon.querySelector('b').textContent;
          E.openSheet('<div class="sheet-head"><h2 class="serif">' + E.esc(nm) + '</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
            '<p class="lead">Para leer desde ' + E.esc(nm) + ' hace falta iniciar sesión con tu cuenta (OAuth) y una clave de aplicación propia. Esta copia de Estante no la trae configurada, así que la conexión con ' + E.esc(nm) + ' todavía no está disponible.</p>' +
            '<p class="lead">Mientras tanto puedes añadir libros desde la carpeta de tu móvil, por URL directa o por WebDAV (Nextcloud, ownCloud y similares).</p>' +
            '<div class="sheet-actions"><button class="btn btn-ghost" data-close>Entendido</button></div><div class="sheet-foot"></div>');
          return;
        }
        const row = e.target.closest('[data-book]');
        if (row) { E.Router.go('ficha', { id: row.dataset.book }); return; }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        if (act.dataset.act === 'pick') fInput.click();
        else if (act.dataset.act === 'dir') { if (hasNativeFolder()) pickFolderNative(); else fDir.click(); }
        else if (act.dataset.act === 'addsrc') openAddSource();
      });

      // arrastrar y soltar
      scroll.addEventListener('dragover', function (e) { e.preventDefault(); const d = root.querySelector('#fDrop'); if (d) d.classList.add('over'); });
      scroll.addEventListener('dragleave', function (e) { const d = root.querySelector('#fDrop'); if (d) d.classList.remove('over'); });
      scroll.addEventListener('drop', function (e) {
        e.preventDefault();
        const d = root.querySelector('#fDrop'); if (d) d.classList.remove('over');
        const files = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
        if (files.length) importPicked(files);
      });

      E.bindNav(root, function (n) { E.Router.tab(n); });
      paint();
      return { onShow: paint, destroy: function () {} };
    }
  };
})();
