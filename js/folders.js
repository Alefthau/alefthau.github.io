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
    if (E.ACCEPT_EXT.indexOf(ext) < 0) return { status: 'error', error: 'Formato no admitido (.' + (ext || '?') + '). Se admiten EPUB, PDF, CBZ, CBR, DOC, DOCX, MOBI, FB2, AZW3, TXT, MD y RTF.' };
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
    if (E.ACCEPT_EXT.indexOf(ext) < 0) return { status: 'error', error: 'Formato no admitido (.' + (ext || '?') + '). Se admiten EPUB, PDF, CBZ, CBR, DOC, DOCX, MOBI, FB2, AZW3, TXT, MD y RTF.' };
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
    ['Google Drive', 'drive', 'Enlaces compartidos ya disponibles'],
    ['Dropbox', 'cloud', 'Conecta tu cuenta de Dropbox'],
    ['OneDrive', 'cloud', 'Conecta tu cuenta de Microsoft']
  ];

  /* Libro de la nube: al añadirlo NO se descarga nada; se guarda la dirección.
     La descarga se hace al abrirlo (y en la app Android se guarda en la carpeta de descargas elegida). */
  async function addCloudBook(url, name, headers, sourceId, provider) {
    let fname = name || decodeURIComponent((url.split('?')[0].split('#')[0].split('/').pop() || 'libro'));
    let ext = extOf(fname);
    if (E.ACCEPT_EXT.indexOf(ext) < 0) {
      // puede que la URL no acabe en la extensión: probamos con la del nombre o la última parte
      ext = guessExt(fname, '');
      if (ext) fname = fname + '.' + ext;
    }
    if (E.ACCEPT_EXT.indexOf(extOf(fname)) < 0) throw new Error('La dirección no apunta a un formato admitido (EPUB, PDF, CBZ/CBR, DOC/DOCX, MOBI/FB2/AZW3/TXT/MD/RTF).');
    const prov = provider || null;
    const dup = E.S.books.find(function (b) { return b.ref && b.ref.kind === 'cloud' && b.ref.url === url; }) ||
      E.S.books.find(function (b) { return b.fileName === fname && b.ref && b.ref.kind === 'cloud' && (b.ref.provider || null) === prov; });
    if (dup) return { status: 'dup', book: dup };
    const now = Date.now();
    const book = {
      id: E.uid(), fileName: fname, fileSize: 0, format: extOf(fname),
      title: stripExt(fname), author: '', authors: [], publisher: '', year: '', isbn: '', language: '', synopsis: '', genre: '',
      meta: { pages: 0 }, coverBlob: null, content: null, fileBlob: null,
      ref: { kind: 'cloud', url: url, name: fname, headers: headers || {}, sourceId: sourceId || null, provider: provider || null },
      rating: 0, status: 'porleer', note: '', progress: null,
      addedAt: now, updatedAt: now, sourceId: sourceId || null, missing: false
    };
    await E.putBook(book);
    return { status: 'ok', book: book };
  }
  E.addCloudBook = addCloudBook;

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

  /* ---------- Google Drive y Box: enlaces compartidos ----------
     En la app Android (window.EstanteAndroid.netOpen) la descarga la hace la app: va directa, sin CORS,
     sin las cabeceras Sec-Fetch que Google rechaza (Sec-Fetch-Site: cross-site → 403) y sin puentes.
     En la web ni Drive ni Box mandan CORS en sus páginas, así que el listado se pide a un puente CORS
     gratuito que devuelve el HTML original con CORS (y la descarga de Drive también tiene que ir por
     un puente: Google responde 403 a cualquier petición de otro sitio). Los puentes se llaman con un
     GET sencillo, sin cabeceras propias, para no disparar la comprobación previa (OPTIONS). */
  const PROXIES = [
    function (u) { return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u); },
    function (u) { return 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u); },
    function (u) { return 'https://proxy.corsfix.com/?' + u; },
    function (u) { return 'https://cors.eu.org/' + u; }
  ];
  const DRIVE_DL = 'https://drive.usercontent.google.com/download?id=';
  function driveDl(id) { return DRIVE_DL + encodeURIComponent(id) + '&export=download&confirm=t'; }
  function boxDl(token, fileId) {
    return 'https://app.box.com/index.php?rm=box_download_shared_file&shared_name=' + encodeURIComponent(token) +
      (fileId ? '&file_id=f_' + encodeURIComponent(String(fileId).replace(/^f_/, '')) : '');
  }
  function decodeEnt(s) {
    const d = document.createElement('textarea'); d.innerHTML = String(s == null ? '' : s); return d.value;
  }

  /* Reconoce un enlace compartido de Drive o Box. Devuelve null si no lo es. */
  function driveParseUrl(raw) {
    let u; try { u = new URL(raw); } catch (e) { return null; }
    const host = u.hostname.replace(/^www\./, '');
    let m;
    if (host === 'drive.google.com') {
      if ((m = u.pathname.match(/^\/(?:drive\/)?(?:u\/\d+\/)?folders\/([\w-]{12,})/))) return { provider: 'drive', kind: 'folder', id: m[1], url: 'https://drive.google.com/drive/folders/' + m[1] };
      if ((m = u.pathname.match(/^\/file\/d\/([\w-]{12,})/))) return { provider: 'drive', kind: 'file', id: m[1], url: 'https://drive.google.com/file/d/' + m[1] + '/view' };
      if (u.pathname === '/embeddedfolderview' || u.pathname === '/open' || u.pathname === '/uc') {
        const id = u.searchParams.get('id');
        if (id && /^[\w-]{12,}$/.test(id)) {
          if (u.pathname === '/embeddedfolderview') return { provider: 'drive', kind: 'folder', id: id, url: 'https://drive.google.com/drive/folders/' + id };
          if (u.pathname === '/uc') return { provider: 'drive', kind: 'file', id: id, url: 'https://drive.google.com/file/d/' + id + '/view' };
          return { provider: 'drive', kind: 'unknown', id: id, url: 'https://drive.google.com/open?id=' + id };
        }
      }
    }
    if (host === 'drive.usercontent.google.com' && u.pathname === '/download') {
      const id = u.searchParams.get('id');
      if (id) return { provider: 'drive', kind: 'file', id: id, url: 'https://drive.google.com/file/d/' + id + '/view' };
    }
    return null;
  }
  function boxParseUrl(raw) {
    let u; try { u = new URL(raw); } catch (e) { return null; }
    const host = u.hostname.replace(/^www\./, '');
    if (host !== 'app.box.com' && host !== 'box.com') return null;
    let m;
    if ((m = u.pathname.match(/^\/s\/([A-Za-z0-9]{10,})/))) {
      const f = u.pathname.match(/\/folder\/(\d+)/);
      return { provider: 'box', kind: 'link', token: m[1], folderId: f ? f[1] : null, url: 'https://app.box.com/s/' + m[1] + (f ? '/folder/' + f[1] : '') };
    }
    if ((m = u.pathname.match(/^\/shared\/static\/([A-Za-z0-9]{10,})/))) return { provider: 'box', kind: 'link', token: m[1], folderId: null, direct: true, url: 'https://app.box.com/s/' + m[1] };
    return null;
  }
  function providerOf(raw) { return driveParseUrl(raw) || boxParseUrl(raw); }

  /* Lee una página que no da CORS a través de los puentes (devuelven el HTML original). Prueba uno
     y, si falla o está saturado, el siguiente. */
  async function readViaProxy(url) {
    /* En la app Android la página la descarga el puente nativo (sin CORS ni puentes de terceros). */
    if (E.netGet && window.EstanteAndroid && typeof window.EstanteAndroid.netOpen === 'function') {
      let res;
      try { res = await E.netGet(url); }
      catch (e) {
        const st = e && e.status;
        if (st === 429 || st === 403) throw new Error('Los lectores intermedios están saturados ahora mismo (demasiadas peticiones). Espera un minuto e inténtalo otra vez.');
        throw new Error('No se pudo leer la página: ' + ((e && e.message) || 'sin conexión') + '. Comprueba que hay internet e inténtalo otra vez.');
      }
      const html = new TextDecoder('utf-8').decode(res.bytes || new Uint8Array(0));
      if (html && html.length >= 20) return { html: html, url: url };
      throw new Error('El servidor devolvió una página vacía. Inténtalo otra vez.');
    }
    let busy = 0, last = '';
    for (let i = 0; i < PROXIES.length; i++) {
      const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 20000) : null;
      try {
        const r = await fetch(PROXIES[i](url), { credentials: 'omit', signal: ctrl ? ctrl.signal : undefined });
        if (timer) clearTimeout(timer);
        if (!r.ok) { if (r.status === 429 || r.status === 403) busy++; last = 'HTTP ' + r.status; continue; }
        const html = await r.text();
        if (!html || html.length < 20) { last = 'respuesta vacía'; continue; }
        return { html: html, url: url };
      } catch (e) {
        if (timer) clearTimeout(timer);
        last = (e && e.message) || 'sin respuesta';
      }
    }
    if (busy === PROXIES.length) throw new Error('Los lectores intermedios están saturados ahora mismo (demasiadas peticiones). Espera un minuto e inténtalo otra vez.');
    throw new Error('El servidor no deja leer esta página desde otra web (CORS) y los lectores intermedios no respondieron (sin conexión o ha tardado demasiado). Inténtalo dentro de un rato; en la app Android (APK) los enlaces de Google Drive y Box se leen directamente, sin estos puentes.');
  }

  /* Carpeta de Drive: listado del visor incrustado (embeddedfolderview). */
  function parseDrive(html) {
    let doc; try { doc = new DOMParser().parseFromString(String(html || ''), 'text/html'); } catch (e) { return { ok: false }; }
    const rows = doc.querySelectorAll('.flip-entry');
    const dirs = [], files = [], seen = {};
    Array.prototype.forEach.call(rows, function (el) {
      const a = el.querySelector('a[href]'), t = el.querySelector('.flip-entry-title');
      if (!a || !t) return;
      const href = a.getAttribute('href') || '', name = cleanName((t.textContent || '').replace(/\s+/g, ' ').trim());
      let m;
      if ((m = href.match(/\/drive\/folders\/([\w-]+)/))) {
        if (seen['d' + m[1]]) return; seen['d' + m[1]] = 1;
        dirs.push({ id: m[1], name: name || 'Carpeta', url: 'https://drive.google.com/drive/folders/' + m[1] });
      } else if ((m = href.match(/\/file\/d\/([\w-]+)/))) {
        if (seen['f' + m[1]]) return; seen['f' + m[1]] = 1;
        if (E.ACCEPT_EXT.indexOf(extOf(name)) < 0) return; /* Kindle y demás formatos no admitidos: fuera */
        files.push({ name: name, url: driveDl(m[1]), size: 0, provider: 'drive' });
      }
    });
    const ok = rows.length > 0 || /class="flip-entries"/.test(String(html || ''));
    return { ok: ok, dirs: dirs, files: files };
  }
  /* Los listados se guardan un minuto en memoria: así, al entrar/salir de subcarpetas o al marcar una carpeta entera,
     no se repiten peticiones al lector (que limita el número de peticiones por minuto). */
  const LIST_TTL = 60000, listCache = {};
  function cacheGet(k) { const c = listCache[k]; if (c && Date.now() - c.t < LIST_TTL) return c.v; return null; }
  function cachePut(k, v) { listCache[k] = { t: Date.now(), v: v }; return v; }
  async function driveList(folderId, fresh) {
    const ck = 'd:' + folderId;
    if (!fresh) { const c = cacheGet(ck); if (c) return c; }
    const page = await readViaProxy('https://drive.google.com/embeddedfolderview?id=' + encodeURIComponent(folderId));
    const L = parseDrive(page.html);
    if (!L.ok) throw new Error('No se pudo leer esa carpeta de Google Drive. Comprueba que el enlace es el de una carpeta compartida como «cualquier persona con el enlace» y que sigue existiendo.');
    return cachePut(ck, L);
  }
  /* Abre un id de Drive que no sabemos si es carpeta o archivo: primero carpeta, si no archivo. */
  async function probeDrive(id) {
    try { await driveList(id); return { type: 'folder' }; }
    catch (e1) { try { return { type: 'file', info: await driveFileInfo(id) }; } catch (e2) { throw e1; } }
  }
  /* Nombre de un archivo de Drive a partir del título de su página. */
  async function driveFileInfo(id) {
    const page = await readViaProxy('https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view');
    const html = page.html || '';
    let name = '';
    const m = html.match(/<title>([^<]*)<\/title>/i) || html.match(/property="og:title"\s+content="([^"]*)"/i) || html.match(/content="([^"]*)"\s+property="og:title"/i);
    if (m) name = decodeEnt(m[1]).replace(/\s*[-–]\s*Google Drive\s*$/i, '').trim();
    if (!name || /^(Google Drive|Meet Google Drive|Iniciar sesión|Sign in|Acceder)/i.test(name)) {
      throw new Error('No se pudo averiguar el nombre del archivo de Drive. Comprueba que está compartido como «cualquier persona con el enlace» o pega el enlace de la carpeta que lo contiene.');
    }
    return { name: name, url: driveDl(id) };
  }

  /* Box: los datos de la carpeta o del archivo vienen en el JSON Box.prefetchedData de la página ("items"). */
  function parseBox(html) {
    const s0 = String(html || '');
    const i = s0.indexOf('"items":[');
    if (i < 0) return { ok: false };
    const s = s0.slice(i + '"items":'.length);
    let depth = 0, end = -1, instr = false, esc = false;
    for (let j = 0; j < s.length; j++) {
      const ch = s[j];
      if (instr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') instr = false; continue; }
      if (ch === '"') instr = true;
      else if (ch === '[') depth++;
      else if (ch === ']') { depth--; if (depth === 0) { end = j + 1; break; } }
    }
    if (end < 0) return { ok: false };
    let items; try { items = JSON.parse(s.slice(0, end)); } catch (e) { return { ok: false }; }
    if (!Array.isArray(items)) return { ok: false };
    const dirs = [], files = [], seen = {};
    items.forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      const name = cleanName(it.name || '');
      if (it.type === 'folder') {
        if (seen['d' + it.id]) return; seen['d' + it.id] = 1;
        dirs.push({ id: String(it.id), name: name || 'Carpeta', count: it.filesCount || 0 });
      } else if (it.type === 'file') {
        if (seen['f' + it.id]) return; seen['f' + it.id] = 1;
        if (E.ACCEPT_EXT.indexOf(extOf(name)) < 0) return;
        files.push({ name: name, size: it.itemSize || 0, id: String(it.id), provider: 'box' });
      }
    });
    const single = /"itemType":"file"/.test(s0);
    let folderName = '';
    const m = s0.match(/"currentFolderName":"((?:[^"\\]|\\.)*)"/);
    if (m) { try { folderName = JSON.parse('"' + m[1] + '"'); } catch (e) { folderName = m[1]; } }
    const raw = (single && items[0]) ? { id: String(items[0].id), name: cleanName(items[0].name || ''), size: items[0].itemSize || 0, canDownload: items[0].canDownload !== false } : null;
    return { ok: true, dirs: dirs, files: files, single: single, folderName: folderName, raw: raw };
  }
  async function boxList(token, folderId, fresh) {
    const ck = 'b:' + token + ':' + (folderId || '');
    if (!fresh) { const c = cacheGet(ck); if (c) return c; }
    const url = 'https://app.box.com/s/' + token + (folderId ? '/folder/' + folderId : '');
    const page = await readViaProxy(url);
    const L = parseBox(page.html);
    if (!L.ok) throw new Error('No se pudo leer ese enlace de Box. Comprueba que está compartido como «cualquier persona con el enlace» y que sigue existiendo.');
    return cachePut(ck, L);
  }

  /* Recorre la carpeta y sus subcarpetas (mismos topes que una carpeta web). */
  async function driveCrawl(folderId, onProgress) {
    const out = [], seenDir = {}, seenFile = {}, queue = [{ id: folderId, depth: 0 }];
    let pages = 0;
    while (queue.length && pages < WEB_MAX_PAGES && out.length < WEB_MAX_FILES) {
      const it = queue.shift();
      if (seenDir[it.id]) continue; seenDir[it.id] = 1;
      let L;
      try { L = await driveList(it.id); } catch (e) { if (it.depth === 0) throw e; continue; }
      pages++;
      L.files.forEach(function (f) { if (!seenFile[f.url] && out.length < WEB_MAX_FILES) { seenFile[f.url] = 1; out.push(f); } });
      if (onProgress) onProgress(out.length);
      if (it.depth < WEB_MAX_DEPTH) L.dirs.forEach(function (d) { if (!seenDir[d.id]) queue.push({ id: d.id, depth: it.depth + 1 }); });
    }
    return out;
  }
  async function boxCrawl(token, folderId, onProgress) {
    const out = [], seenDir = {}, seenFile = {}, queue = [{ id: folderId || '', depth: 0 }];
    let pages = 0;
    while (queue.length && pages < WEB_MAX_PAGES && out.length < WEB_MAX_FILES) {
      const it = queue.shift();
      const k = it.id || '-';
      if (seenDir[k]) continue; seenDir[k] = 1;
      let L;
      try { L = await boxList(token, it.id || null); } catch (e) { if (it.depth === 0) throw e; continue; }
      pages++;
      L.files.forEach(function (f) {
        const u = boxDl(token, f.id);
        if (!seenFile[u] && out.length < WEB_MAX_FILES) { seenFile[u] = 1; out.push({ name: f.name, url: u, size: f.size || 0, provider: 'box' }); }
      });
      if (onProgress) onProgress(out.length);
      if (it.depth < WEB_MAX_DEPTH) L.dirs.forEach(function (d) { if (!seenDir[d.id]) queue.push({ id: d.id, depth: it.depth + 1 }); });
    }
    return out;
  }

  /* Convierte un enlace de Drive o Box en la URL de descarga directa (con CORS) y su nombre.
     Si es una carpeta, avisa de que hay que usar el tipo «Carpeta web (índice HTML)». */
  async function resolveCloudLink(raw) {
    const link = providerOf(raw);
    if (!link) return { url: raw, name: null, provider: null };
    const isFolderMsg = link.provider === 'drive'
      ? 'Esa dirección es una carpeta de Google Drive. Elige el tipo «Carpeta web (índice HTML)» para ver su contenido y elegir los libros.'
      : 'Esa dirección es una carpeta de Box. Elige el tipo «Carpeta web (índice HTML)» para ver su contenido y elegir los libros.';
    if (link.provider === 'drive') {
      if (link.kind === 'folder') throw new Error(isFolderMsg);
      if (link.kind === 'file') { const f = await driveFileInfo(link.id); return { url: f.url, name: f.name, provider: 'drive' }; }
      try { await driveList(link.id); } catch (e) { const f = await driveFileInfo(link.id); return { url: f.url, name: f.name, provider: 'drive' }; }
      throw new Error(isFolderMsg);
    }
    const L = await boxList(link.token, link.folderId || null);
    if (!L.single) throw new Error(isFolderMsg);
    const nm = cleanName((L.raw && L.raw.name) || '');
    if (E.ACCEPT_EXT.indexOf(extOf(nm)) < 0) throw new Error('Ese archivo de Box no es de un formato admitido (EPUB, PDF, CBZ/CBR, DOC/DOCX, MOBI/FB2/AZW3/TXT/MD/RTF).');
    return { url: boxDl(link.token, L.raw.id), name: nm, provider: 'box' };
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
          '<small>EPUB · PDF · CBZ y CBR · DOC y DOCX · MOBI · FB2 · AZW3 · TXT · MD · RTF</small>' +
          '<small style="display:block;margin-top:3px">Si eliges una carpeta, se añaden también los libros de sus subcarpetas.</small>' +
          '<div class="rowbtns"><button class="btn btn-primary" data-act="pick">' + E.ic('plus') + 'Elegir archivos</button><button class="btn btn-ghost" data-act="dir">' + E.ic('folder') + 'Elegir carpeta</button></div></div>';

        html += '<div class="sec-title"><h2>Fuentes</h2><small>' + (1 + E.S.sources.length) + ' activas</small></div>';
        html += '<div class="src"><div class="si">' + E.ic('note') + '</div><div class="stxt"><b>Este móvil</b><small>Lo que añades desde el dispositivo</small></div><span class="tagstate">Activa</span></div>';
        E.S.sources.forEach(function (s) {
          html += '<div class="src" data-src="' + s.id + '"><div class="si">' + E.ic(s.type === 'opds' ? 'catalog' : s.type === 'webdav' || s.type === 'web' || s.type === 'drive' || s.type === 'box' ? 'folder' : 'globe') + '</div><div class="stxt"><b>' + E.esc(s.name || s.url) + '</b><small>' + E.esc(({ webdav: 'WebDAV · ', web: 'Carpeta web · ', drive: 'Google Drive · ', box: 'Box · ', opds: 'Catálogo OPDS · ' })[s.type] || 'URL · ') + E.esc(s.url) + '</small></div><span class="tagstate">' + (s.lastCount ? s.lastCount + ' ' + E.plural(s.lastCount, 'libro', 'libros') : 'Conectada') + '</span><button class="moreb" data-srcmore="' + s.id + '" aria-label="Opciones de la fuente">' + E.ic('more') + '</button></div>';
        });
        CLOUD.forEach(function (c) {
          html += '<div class="src soon"><div class="si">' + E.ic(c[1]) + '</div><div class="stxt"><b>' + c[0] + '</b><small>' + c[2] + '</small></div><span class="soon-tag">Próximamente</span></div>';
        });
        html += '<button class="src add-src" data-act="addsrc"><div class="si">' + E.ic('plus') + '</div><div class="stxt"><b>Añadir una dirección</b><small>Un EPUB o PDF por URL, una carpeta web (o un enlace de Drive o Box), un catálogo WebDAV o un catálogo OPDS</small></div>' + E.ic('chevR') + '</button>';

        html += '<div class="sec-title"><h2>En tu estantería</h2><small>' + books.length + ' ' + E.plural(books.length, 'libro', 'libros') + '</small></div>';
        if (!books.length) {
          html += '<div class="empty-list" style="padding:18px 10px"><p>Todavía no has añadido ningún libro.</p></div>';
        } else {
          html += '<div class="imp-list">' + books.map(function (b) {
            return '<div class="imp-row" data-book="' + b.id + '">' + E.coverHTML(b) +
              '<div class="it"><b>' + E.esc(b.title) + '</b><small><span class="fmt">' + (E.FORMAT_LABEL[b.format] || b.format) + '</span>' + E.fmtBytes(b.fileSize || 0) + ' · ' + E.esc(b.author || 'Sin autor') + (b.ref && b.ref.provider ? ' · ' + (b.ref.provider === 'drive' ? 'Google Drive' : b.ref.provider === 'box' ? 'Box' : E.esc(b.ref.provider)) : '') + '</small></div>' +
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
          '<p class="lead">Puedes enlazar un archivo suelto (EPUB, PDF, CBZ…), una <b>carpeta web</b> o un enlace compartido de <b>Google Drive</b> o <b>Box</b>, un catálogo WebDAV o un <b>catálogo OPDS</b> (bibliotecas y librerías digitales). La dirección se guarda en tu móvil.</p>' +
          '<div class="field"><label for="srName">Nombre (opcional)</label><input id="srName" type="text" placeholder="Mi biblioteca"></div>' +
          '<div class="field"><label for="srUrl">Dirección</label><input id="srUrl" type="url" inputmode="url" placeholder="https://…"></div>' +
          '<div class="field"><label for="srType">Tipo</label><select id="srType"><option value="url">Archivo por URL directa</option><option value="web">Carpeta web (índice HTML)</option><option value="webdav">Carpeta WebDAV (PROPFIND)</option><option value="opds">Catálogo OPDS</option></select></div>' +
          '<div class="field" id="srAuth1"><label for="srUser">Usuario (sólo WebDAV, opcional)</label><input id="srUser" type="text" autocomplete="off"></div>' +
          '<div class="field" id="srAuth2"><label for="srPass">Contraseña (sólo WebDAV, opcional)</label><input id="srPass" type="password" autocomplete="off"></div>' +
          '<div class="sheet-actions"><button class="btn btn-primary" id="srGo">Conectar e importar</button></div></div>' +
          '<div id="srBrowse" hidden></div><div class="sheet-foot"></div>');
        if (!sh) return;
        const q = function (sel) { return sh.el.querySelector(sel); };
        const form = q('#srForm'), browse = q('#srBrowse'), go = q('#srGo'), typeSel = q('#srType');
        const titleEl = sh.el.querySelector('.sheet-head h2');
        const BTN = { url: 'Conectar e importar', web: 'Ver la carpeta', webdav: 'Conectar e importar', opds: 'Abrir el catálogo' };
        function syncType() {
          const t = typeSel.value;
          go.textContent = BTN[t] || 'Conectar e importar';
          q('#srAuth1').hidden = t !== 'webdav'; q('#srAuth2').hidden = t !== 'webdav';
          q('#srUrl').placeholder = t === 'opds' ? 'https://…/opds o …/ebooks.opds/' : 'https://…';
        }
        typeSel.addEventListener('change', syncType); syncType();

        /* --- navegador de la carpeta (web, Google Drive o Box) dentro de esta misma hoja --- */
        const W = { root: null, name: '', stack: [], dirs: [], files: [], byKey: {}, sel: {}, selDir: {} };
        function cur() { return W.stack[W.stack.length - 1]; }
        function locKey(loc) { return loc.kind === 'web' ? loc.url : loc.kind === 'drive' ? 'd:' + loc.id : 'b:' + loc.token + ':' + (loc.folderId || ''); }
        function locUrl(loc) { return loc.kind === 'web' ? loc.url : loc.kind === 'drive' ? 'https://drive.google.com/drive/folders/' + loc.id : 'https://app.box.com/s/' + loc.token + (loc.folderId ? '/folder/' + loc.folderId : ''); }
        function selStore() { const k = locKey(cur().loc); return W.sel[k] || (W.sel[k] = {}); }
        function dirStore() { const k = locKey(cur().loc); return W.selDir[k] || (W.selDir[k] = {}); }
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
          return W.files.every(function (f) { return !!selStore()[f.url]; }) && W.dirs.every(function (d) { return !!dirStore()[d.key]; });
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
            '<div class="wb-url">' + E.esc(locUrl(top.loc)) + '</div>' +
            '<div class="wb-bar"><button class="wb-all" id="wbAll">' + (allCur() ? 'Quitar todo' : 'Marcar todo') + '</button><span class="wb-count" id="wbCount">' + E.esc(selText()) + '</span></div>';
          if (!W.dirs.length && !W.files.length) {
            h += '<p class="lead">' + (top.loc.kind === 'web' ? 'Esta carpeta no tiene subcarpetas ni libros en formatos admitidos.' : 'Esta carpeta no tiene libros en formatos admitidos (EPUB, PDF, CBZ/CBR, DOC/DOCX, MOBI/FB2/AZW3/TXT/MD/RTF).') + '</p>';
          } else {
            h += '<div class="wb-list">';
            W.dirs.forEach(function (d) {
              h += '<div class="wb-row"><input type="checkbox" class="wb-cb" data-dir="' + E.esc(d.key) + '"' + (dirStore()[d.key] ? ' checked' : '') + ' aria-label="Marcar la carpeta ' + E.esc(d.name) + '">' +
                '<button class="wb-go" data-go="' + E.esc(d.key) + '" data-name="' + E.esc(d.name) + '">' + E.ic('folder') + '<span>' + E.esc(d.name) + '</span></button><small class="wb-meta">' + (d.count ? d.count + ' archivos' : 'carpeta') + '</small></div>';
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
          const src = W.root ? locUrl(W.root) : (q('#srUrl') ? q('#srUrl').value.trim() : '');
          browse.innerHTML = '<div class="wb-err">' + E.ic('globe') + '<p>' + E.esc(msg) + '</p></div>' +
            '<div class="sheet-actions"><button class="btn btn-primary" id="wbBack">' + E.ic('chevL') + 'Probar otra dirección</button>' +
            (providerOf(src) ? '' : '<button class="btn btn-ghost" id="wbDav">Usar WebDAV con esta dirección</button>') + '</div>';
        }
        function toForm() {
          browse.hidden = true; form.hidden = false;
          if (titleEl) titleEl.textContent = 'Añadir una dirección';
          go.disabled = false; go.textContent = BTN[typeSel.value] || 'Conectar e importar';
        }
        /* Carga una ubicación: {kind:'web', url} | {kind:'drive', id} | {kind:'box', token, folderId} */
        async function loadLoc(loc, how, name) {
          browse.innerHTML = '<div class="wb-load"><span class="wb-spin"></span>Leyendo la carpeta…</div>';
          let dirs = [], files = [];
          try {
            if (loc.kind === 'drive') {
              const L = await driveList(loc.id);
              dirs = L.dirs.map(function (d) { return { name: d.name, key: 'd:' + d.id, loc: { kind: 'drive', id: d.id } }; });
              files = L.files;
            } else if (loc.kind === 'box') {
              const L = await boxList(loc.token, loc.folderId || null);
              dirs = L.dirs.map(function (d) { return { name: d.name, key: 'b:' + loc.token + ':' + d.id, count: d.count, loc: { kind: 'box', token: loc.token, folderId: d.id } }; });
              files = L.files.map(function (f) { return { name: f.name, url: boxDl(loc.token, f.id), size: f.size, provider: 'box' }; });
            } else {
              const r = await webFetch(loc.url);
              let html = ''; try { html = await r.text(); } catch (e) { html = ''; }
              loc.url = r.url || loc.url;
              const L = parseListing(html, loc.url);
              dirs = L.dirs.map(function (d) { return { name: d.name, key: d.url, loc: { kind: 'web', url: d.url } }; });
              files = L.files;
            }
          } catch (e) {
            if (how === 'root') { showErr((e && e.message) || 'No se pudo leer la página.'); return; }
            E.toast((e && e.message) || 'No se pudo leer la carpeta'); paintWeb(); return;
          }
          if (how === 'root') { W.stack = [{ name: name || (loc.kind === 'drive' ? 'Google Drive' : loc.kind === 'box' ? 'Box' : 'Carpeta web'), loc: loc }]; W.root = loc; }
          else if (how === 'push') W.stack.push({ name: name || 'Carpeta', loc: loc });
          W.dirs = dirs; W.files = files; W.byKey = {};
          dirs.forEach(function (d) { W.byKey[d.key] = d; });
          if (how === 'root' && !dirs.length && !files.length) {
            showErr(loc.kind === 'web'
              ? 'Esta página no tiene un listado de carpetas ni enlaces a libros en formatos admitidos (EPUB, PDF, CBZ/CBR, DOC/DOCX, MOBI/FB2/AZW3/TXT/MD/RTF). Comprueba que la dirección es la de la carpeta (con «/» al final) o que el servidor enseña su índice.'
              : 'Esa carpeta no tiene libros en formatos admitidos (EPUB, PDF, CBZ/CBR, DOC/DOCX, MOBI/FB2/AZW3/TXT/MD/RTF).');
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
          if (t.id === 'wbBack') { W.root = null; toForm(); return; }
          if (t.id === 'wbDav') { typeSel.value = 'webdav'; toForm(); syncType(); return; }
          if (t.dataset.go) { const d = W.byKey[t.dataset.go]; if (d) await loadLoc(d.loc, 'push', d.name); return; }
          if (t.dataset.crumb != null) { const i = +t.dataset.crumb; if (i < W.stack.length - 1) { W.stack = W.stack.slice(0, i + 1); await loadLoc(cur().loc, 'stay'); } return; }
          if (t.id === 'wbUp') { if (W.stack.length > 1) { W.stack.pop(); await loadLoc(cur().loc, 'stay'); } return; }
          if (t.id === 'wbAll') {
            const on = allCur();
            if (on) { W.sel = {}; W.selDir = {}; } /* quitar todo: también lo marcado en otras carpetas */
            else {
              const st = selStore(), sd = dirStore();
              W.files.forEach(function (f) { st[f.url] = f; });
              W.dirs.forEach(function (d) { sd[d.key] = 1; });
            }
            paintWeb(); return;
          }
          if (t.id === 'wbAdd') { await addSelected(); }
        });
        async function crawlDir(dir, onProgress) {
          if (dir.loc.kind === 'drive') return driveCrawl(dir.loc.id, onProgress);
          if (dir.loc.kind === 'box') return boxCrawl(dir.loc.token, dir.loc.folderId || null, onProgress);
          return webCrawl(dir.loc.url, onProgress);
        }
        function sourceFor(rootLoc, name) {
          if (rootLoc.kind === 'drive') return { id: E.uid(), type: 'drive', name: name || 'Google Drive', url: 'https://drive.google.com/drive/folders/' + rootLoc.id, folderId: rootLoc.id, addedAt: Date.now() };
          if (rootLoc.kind === 'box') return { id: E.uid(), type: 'box', name: name || 'Box', url: 'https://app.box.com/s/' + rootLoc.token + (rootLoc.folderId ? '/folder/' + rootLoc.folderId : ''), token: rootLoc.token, folderId: rootLoc.folderId || null, addedAt: Date.now() };
          return { id: E.uid(), type: 'web', name: name || 'Carpeta web', url: rootLoc.url, addedAt: Date.now() };
        }
        /* Enlace de un archivo suelto de Drive o Box: se añade directamente como libro en la nube. */
        async function addDirectLink(provider, ref, info) {
          go.disabled = true; go.textContent = 'Añadiendo…';
          browse.innerHTML = '<div class="wb-load"><span class="wb-spin"></span>Añadiendo el libro…</div>';
          try {
            let url, fname;
            if (provider === 'drive') { const f = info || await driveFileInfo(ref); url = f.url; fname = f.name; }
            else { url = boxDl(ref.token, info.id); fname = info.name; }
            const r = await addCloudBook(url, fname, null, null, provider);
            sh.close(); paint();
            let extra = (provider === 'box' && info && info.canDownload === false) ? ' (su dueño no permite descargarlo: al abrirlo avisará)' : '';
            E.toast(r.status === 'ok' ? '«' + r.book.title + '» añadido a tu estantería' + extra : 'Ese libro ya estaba en tu estantería', r.status === 'ok' ? { action: 'Ver', ms: 4500, onAction: function () { E.Router.go('ficha', { id: r.book.id }); } } : { ms: 4000 });
          } catch (err) {
            showErr((err && err.message) || 'No se pudo añadir el libro');
          }
        }
        async function addSelected() {
          const files = [], dirs = [];
          Object.keys(W.sel).forEach(function (k) { Object.keys(W.sel[k]).forEach(function (u) { files.push(W.sel[k][u]); }); });
          Object.keys(W.selDir).forEach(function (k) { Object.keys(W.selDir[k]).forEach(function (u) { dirs.push(u); }); });
          if (!files.length && !dirs.length) return;
          const b = q('#wbAdd'); b.disabled = true; b.textContent = 'Buscando libros…';
          const all = files.slice(), seen = {};
          files.forEach(function (f) { seen[f.url] = 1; });
          for (let i = 0; i < dirs.length; i++) {
            const d = W.byKey[dirs[i]];
            if (!d) continue;
            try {
              const list = await crawlDir(d, function (n) { b.textContent = 'Buscando libros… ' + (all.length + n); });
              list.forEach(function (f) { if (!seen[f.url]) { seen[f.url] = 1; all.push(f); } });
            } catch (err) { /* una subcarpeta que falla no para las demás */ }
          }
          if (!all.length) { E.toast('No se encontraron libros en lo que has marcado'); b.disabled = false; refreshBar(); return; }
          b.textContent = 'Añadiendo ' + all.length + ' ' + E.plural(all.length, 'libro', 'libros') + '…';
          const fresh = sourceFor(W.root, W.name);
          /* si esa misma carpeta ya está en Fuentes, se reutiliza en vez de duplicarla */
          const prev = (E.S.sources || []).find(function (s) { return s.type === fresh.type && s.url === fresh.url; });
          const src = prev || fresh;
          let added = 0, dup = 0, err = 0;
          for (let i = 0; i < all.length; i++) {
            try { const r = await addCloudBook(all[i].url, all[i].name, null, src.id, all[i].provider || (W.root && W.root.kind === 'drive' ? 'drive' : W.root && W.root.kind === 'box' ? 'box' : null)); if (r.status === 'ok') added++; else if (r.status === 'dup') dup++; } catch (er) { err++; }
          }
          src.lastCount = (prev ? (prev.lastCount || 0) : 0) + added;
          await E.saveSource(src);
          sh.close(); paint();
          let msg = added ? (added === 1 ? '1 libro añadido a tu estantería' : added + ' libros añadidos a tu estantería') : (dup ? 'Esos libros ya estaban en tu estantería' : 'No se pudo añadir ningún libro');
          if (err) msg += ' · ' + err + ' con error';
          E.toast(msg, added ? { action: 'Ver', ms: 5500, onAction: function () { E.Router.tab('library'); } } : { ms: 5000 });
        }
        /* --- navegador de catálogo OPDS (v2.0) dentro de esta misma hoja --- */
        const O = { stack: [], searchTpl: null, tplFor: '', rootName: '' };
        function oCur() { return O.stack[O.stack.length - 1]; }
        function oBusy(txt) { browse.innerHTML = '<div class="wb-load"><span class="wb-spin"></span>' + E.esc(txt) + '</div>'; }
        function oErr(msg) {
          browse.innerHTML = '<div class="wb-err">' + E.ic('catalog') + '<p>' + E.esc(msg) + '</p></div>' +
            '<div class="sheet-actions"><button class="btn btn-primary" id="wbBack">' + E.ic('chevL') + 'Probar otra dirección</button></div>';
        }
        async function oOpen(url, how, name) {
          oBusy('Leyendo el catálogo…');
          let feed;
          try { feed = await E.OPDS.fetchFeed(url); }
          catch (e) {
            const msg = (e && e.message) || 'No se pudo leer el catálogo.';
            if (how === 'root') { oErr(msg); return; }
            E.toast(msg, { ms: 4200 }); paintO(); return;
          }
          if (how === 'root') { O.stack = [{ feed: feed, url: feed.url || url, name: name || feed.title }]; O.rootName = name || feed.title || 'Catálogo OPDS'; O.searchTpl = null; O.tplFor = ''; }
          else if (how === 'push') O.stack.push({ feed: feed, url: feed.url || url, name: name || feed.title });
          else O.stack[O.stack.length - 1] = { feed: feed, url: feed.url || url, name: oCur().name };
          if (titleEl && O.rootName) titleEl.textContent = O.rootName;
          paintO();
          const rootUrl = O.stack[0].url;
          if (O.tplFor !== rootUrl) {
            O.tplFor = rootUrl; O.searchTpl = null;
            E.OPDS.searchTemplate(O.stack[0].feed, rootUrl).then(function (tpl) {
              if (O.tplFor !== rootUrl) return;
              O.searchTpl = tpl || false;
              const box = q('#oSearchBox'); if (box) box.hidden = !tpl;
            }).catch(function () {});
          }
        }
        function oAcqBtns(en, i) {
          const acq = (en.acq || []).filter(function (a) { return E.OPDS.extFor(a.href, a.type); });
          if (!acq.length) return '';
          return '<div class="o-acq">' + acq.map(function (a, j) {
            const ext = E.OPDS.extFor(a.href, a.type);
            return '<button class="btn btn-sm btn-ghost o-dl" data-oacq="' + i + '" data-oaj="' + j + '" title="' + E.esc(a.title || '') + '">' + E.ic('download') + ' ' + E.esc(ext.toUpperCase()) + '</button>';
          }).join('') + '</div>';
        }
        function paintO() {
          const top = oCur(); const f = top.feed;
          let h = '<div class="wb-top"><button class="wb-up" id="oUp"' + (O.stack.length < 2 ? ' disabled' : '') + '>' + E.ic('chevL') + '<span>Subir</span></button>' +
            '<div class="wb-crumbs">' + O.stack.map(function (c, i) {
              const last = i === O.stack.length - 1;
              return (i ? '<span class="wb-sep">›</span>' : '') + (last ? '<b>' + E.esc(c.name || c.feed.title || 'Catálogo') + '</b>' : '<button data-ocrumb="' + i + '">' + E.esc(c.name || c.feed.title || 'Catálogo') + '</button>');
            }).join('') + '</div></div>' +
            '<div class="wb-url">' + E.esc(top.url) + '</div>' +
            '<div class="o-head"><b class="serif">' + E.esc(f.title || 'Catálogo') + '</b>' + (f.subtitle ? '<small>' + E.esc(f.subtitle) + '</small>' : '') + '<span class="o-kind">OPDS</span></div>' +
            '<div class="o-search" id="oSearchBox"' + (O.searchTpl ? '' : ' hidden') + '><div class="search"><span>' + E.ic('search') + '</span><input id="oQ" type="search" placeholder="Buscar en el catálogo" autocomplete="off" enterkeyhint="search"><button class="btn btn-sm btn-primary" id="oGo">Buscar</button></div></div>';
          if (!f.entries.length) h += '<p class="lead">Este catálogo no tiene secciones ni libros que mostrar.</p>';
          else {
            h += '<div class="wb-list o-list">';
            f.entries.forEach(function (en, i) {
              const navs = (en.nav || []).filter(function (n) { return n.href; });
              const acqBtns = oAcqBtns(en, i);
              if (navs.length) {
                h += '<div class="wb-row o-row"><button class="wb-go" data-onav="' + i + '" data-oji="0"><span class="o-ic">' + E.ic('folder') + '</span><span class="o-t"><b>' + E.esc(en.title) + '</b>' + (en.author ? '<small>' + E.esc(en.author) + '</small>' : '') + '</span></button>' +
                  (navs.length > 1 ? '<div class="o-acq">' + navs.slice(1).map(function (n, j) { return '<button class="btn btn-sm btn-ghost o-dl" data-onav="' + i + '" data-oji="' + (j + 1) + '">' + E.esc(n.title || 'Sección') + '</button>'; }).join('') + '</div>' : '') + acqBtns + '</div>';
              } else if (acqBtns) {
                h += '<div class="wb-row o-row"><div class="o-book">' + (en.thumb ? '<img class="o-thumb" src="' + E.esc(en.thumb) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : '') +
                  '<span class="o-t"><b>' + E.esc(en.title) + '</b>' + (en.author ? '<small>' + E.esc(en.author) + '</small>' : '') + (en.summary ? '<span class="o-sum">' + E.esc(en.summary.slice(0, 160)) + '</span>' : '') + '</span></div>' + acqBtns + '</div>';
              }
            });
            h += '</div>';
          }
          h += '<div class="o-pager"><button class="btn btn-ghost btn-sm" id="oPrev"' + (f.prev ? '' : ' disabled') + '>' + E.ic('chevL') + ' Anterior</button>' +
            '<span class="o-page">' + (f.next || f.prev ? 'Más páginas' : '') + '</span>' +
            '<button class="btn btn-ghost btn-sm" id="oNext"' + (f.next ? '' : ' disabled') + '>Siguiente ' + E.ic('chevR') + '</button></div>' +
            '<div class="sheet-actions"><button class="btn btn-ghost" id="wbBack">' + E.ic('chevL') + 'Cambiar dirección</button></div>';
          browse.innerHTML = h;
        }
        async function oSearch(qv) {
          const query = String(qv || '').trim();
          if (!query) { E.toast('Escribe qué quieres buscar', { ms: 2000 }); return; }
          if (!O.searchTpl) { E.toast('Este catálogo no admite búsqueda', { ms: 2600 }); return; }
          const url = E.OPDS.searchUrl(O.searchTpl, query);
          oBusy('Buscando «' + query + '»…');
          try {
            const feed = await E.OPDS.fetchFeed(url);
            O.stack.push({ feed: feed, url: feed.url || url, name: 'Buscar: ' + query });
            paintO();
            const inp = q('#oQ'); if (inp) inp.value = query;
          } catch (e) { E.toast((e && e.message) || 'No se pudo buscar', { ms: 4200 }); paintO(); }
        }
        async function oAdd(entry, link) {
          const ext = E.OPDS.extFor(link.href, link.type);
          if (!ext) { E.toast('Ese enlace no es de un formato admitido', { ms: 3200 }); return; }
          const base = String(entry.title || 'libro').replace(/[\\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'libro';
          const fname = base + '.' + ext;
          const rootUrl = O.stack[0].url;
          const prev = (E.S.sources || []).find(function (s) { return s.type === 'opds' && s.url === rootUrl; });
          const src = prev || { id: E.uid(), type: 'opds', name: O.rootName || O.stack[0].feed.title || 'Catálogo OPDS', url: rootUrl, addedAt: Date.now() };
          try {
            const r = await E.addCloudBook(link.href, fname, null, src.id, 'opds');
            if (r.status === 'ok') { src.lastCount = (prev ? (prev.lastCount || 0) : 0) + 1; await E.saveSource(src); paint(); }
            if (r.status === 'ok') E.toast('«' + r.book.title + '» añadido a tu estantería · se descarga al abrirlo', { action: 'Ver', ms: 4600, onAction: function () { E.Router.go('ficha', { id: r.book.id }); } });
            else E.toast('«' + ((r.book && r.book.title) || base) + '» ya estaba en tu estantería', { ms: 3200 });
          } catch (e) { E.toast((e && e.message) || 'No se pudo añadir el libro', { ms: 4200 }); }
        }
        browse.addEventListener('keydown', function (e) {
          if (e.target && e.target.id === 'oQ' && e.key === 'Enter') { e.preventDefault(); oSearch(e.target.value); }
        });
        browse.addEventListener('click', async function (e) {
          const t = e.target.closest ? e.target.closest('[data-onav],[data-oacq],[data-ocrumb],#oUp,#oNext,#oPrev,#oGo') : null;
          if (!t || !O.stack.length) return;
          if (t.dataset.onav != null) { const en = oCur().feed.entries[+t.dataset.onav]; const n = en && en.nav && en.nav[+t.dataset.oji || 0]; if (n) await oOpen(n.href, 'push', en.title); return; }
          if (t.dataset.oacq != null) { const en = oCur().feed.entries[+t.dataset.oacq]; const a = en && en.acq && en.acq[+t.dataset.oaj || 0]; if (a) { t.disabled = true; await oAdd(en, a); t.disabled = false; } return; }
          if (t.dataset.ocrumb != null) { const i = +t.dataset.ocrumb; if (i < O.stack.length - 1) { O.stack = O.stack.slice(0, i + 1); await oOpen(oCur().url, 'stay'); } return; }
          if (t.id === 'oUp') { if (O.stack.length > 1) { O.stack.pop(); await oOpen(oCur().url, 'stay'); } return; }
          if (t.id === 'oNext') { const nx = oCur().feed.next; if (nx) await oOpen(nx, 'stay'); return; }
          if (t.id === 'oPrev') { const pv = oCur().feed.prev; if (pv) await oOpen(pv, 'stay'); return; }
          if (t.id === 'oGo') { oSearch(q('#oQ') ? q('#oQ').value : ''); return; }
        });

        go.addEventListener('click', async function () {
          const name = q('#srName').value.trim();
          let url = q('#srUrl').value.trim();
          const type = typeSel.value;
          const user = q('#srUser').value, pass = q('#srPass').value;
          if (!/^https?:\/\//i.test(url)) { E.toast('Escribe una dirección que empiece por http:// o https://'); return; }
          if (type === 'opds') {
            O.stack = []; O.searchTpl = null; O.tplFor = ''; O.rootName = name || '';
            form.hidden = true; browse.hidden = false;
            go.disabled = true; go.textContent = 'Leyendo el catálogo…';
            await oOpen(url, 'root', name);
            return;
          }
          if (type === 'web') {
            const link = providerOf(url);
            if (link) {
              /* enlace compartido de Google Drive o Box: se abre en el mismo navegador de la hoja */
              W.name = name; W.sel = {}; W.selDir = {}; W.byKey = {}; W.root = null;
              form.hidden = true; browse.hidden = false;
              go.disabled = true; go.textContent = 'Leyendo la carpeta…';
              if (link.provider === 'drive') {
                if (link.kind === 'file') { await addDirectLink('drive', link.id, null); return; }
                if (link.kind === 'unknown') {
                  let p;
                  try { p = await probeDrive(link.id); } catch (e) { showErr((e && e.message) || 'No se pudo leer el enlace de Drive.'); return; }
                  if (p.type === 'file') { await addDirectLink('drive', link.id, p.info); return; }
                }
                await loadLoc({ kind: 'drive', id: link.id }, 'root', name);
                return;
              }
              let L;
              try { L = await boxList(link.token, link.folderId || null); }
              catch (e) { showErr((e && e.message) || 'No se pudo leer el enlace de Box.'); return; }
              if (L.single) { await addDirectLink('box', link, L.raw); return; }
              await loadLoc({ kind: 'box', token: link.token, folderId: link.folderId || null }, 'root', name);
              return;
            }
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
            W.name = name; W.sel = {}; W.selDir = {}; W.byKey = {}; W.root = null;
            form.hidden = true; browse.hidden = false;
            go.disabled = true; go.textContent = 'Leyendo la carpeta…';
            await loadLoc({ kind: 'web', url: url }, 'root', name);
            return;
          }
          btnBusy(true);
          try {
            const src = { id: E.uid(), type: type, name: name || (type === 'webdav' ? 'WebDAV' : decodeURIComponent(url.split('/').pop() || url)), url: url, user: user, pass: pass, addedAt: Date.now() };
            let count = 0, lastErr = null;
            if (type === 'url') {
              let link = null;
              try { link = await resolveCloudLink(url); } catch (e) { throw e; }
              src.url = link.url; if (link.name) { src.name = name || stripExt(link.name); } if (link.provider) src.provider = link.provider;
              const r = await addCloudBook(link.url, link.name, null, src.id, link.provider);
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
          '<p class="lead" style="word-break:break-all">' + E.esc(({ webdav: 'WebDAV · ', web: 'Carpeta web · ', drive: 'Google Drive · ', box: 'Box · ', opds: 'Catálogo OPDS · ' })[s.type] || 'URL · ') + E.esc(s.url) + '</p>' +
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
              if (s.type === 'url') { const link = await resolveCloudLink(s.url); const r = await addCloudBook(link.url, link.name, null, s.id, link.provider); if (r.status === 'ok') count = 1; }
              else if (s.type === 'drive' || s.type === 'box') {
                const list = s.type === 'drive' ? await driveCrawl(s.folderId) : await boxCrawl(s.token, s.folderId || null);
                if (!list.length) throw new Error('La carpeta no tiene ahora mismo libros en formatos admitidos.');
                for (let i = 0; i < list.length; i++) {
                  try { const r = await addCloudBook(list[i].url, list[i].name, null, s.id, s.type); if (r.status === 'ok') count++; } catch (e) { /* seguimos */ }
                }
              }
              else if (s.type === 'opds') {
                let pageUrl = s.url, pages = 0; const list = [];
                while (pageUrl && pages < 3) {
                  const f = await E.OPDS.fetchFeed(pageUrl); pages++;
                  f.entries.forEach(function (en) { (en.acq || []).forEach(function (a) { const ext = E.OPDS.extFor(a.href, a.type); if (ext) list.push({ url: a.href, name: (String(en.title || 'libro').replace(/[\\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'libro') + '.' + ext }); }); });
                  pageUrl = f.next;
                }
                if (!list.length) throw new Error('El catálogo no tiene ahora mismo libros descargables.');
                for (let i = 0; i < list.length; i++) {
                  try { const r = await addCloudBook(list[i].url, list[i].name, null, s.id, 'opds'); if (r.status === 'ok') count++; } catch (e) { /* seguimos */ }
                }
              }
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
            (nm === 'Google Drive' ? '<p class="lead">Los enlaces compartidos de Google Drive y de Box ya se pueden añadir: «Añadir una dirección» → «Carpeta web (índice HTML)».</p>' : '') +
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
