/* Estante · archivos de los libros (lectura perezosa) y carpeta de copias/descargas del móvil */
(function () {
  'use strict';
  const E = window.Estante;
  const CHUNK = 256 * 1024;
  const MIME = {
    epub: 'application/epub+zip', pdf: 'application/pdf', cbz: 'application/vnd.comicbook+zip', cbr: 'application/x-cbr',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
    mobi: 'application/x-mobipocket-ebook', fb2: 'application/x-fictionbook+xml'
  };

  function bridge() { return window.EstanteAndroid || null; }
  function has(name) { const b = bridge(); return !!(b && typeof b[name] === 'function'); }
  function extOf(name) { return (String(name || '').split('.').pop() || '').toLowerCase(); }
  function b64ToBytes(s) {
    const bin = atob(s), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  function bytesToB64(u8) {
    let s = '';
    const step = 0x8000;
    for (let i = 0; i < u8.length; i += step) s += String.fromCharCode.apply(null, u8.subarray(i, i + step));
    return btoa(s);
  }
  function join(parts) {
    let total = 0; parts.forEach(function (p) { total += p.length; });
    const out = new Uint8Array(total);
    let off = 0; parts.forEach(function (p) { out.set(p, off); off += p.length; });
    return out;
  }
  /* Lee un content:// por trozos con el puente de la app Android. */
  function readUri(uri) {
    const b = bridge();
    if (!b || typeof b.readUriChunk !== 'function') throw new Error('Esta app no puede leer archivos del móvil');
    const parts = [];
    let offset = 0;
    for (let guard = 0; guard < 40000; guard++) {
      const raw = b.readUriChunk(uri, offset, CHUNK);
      if (raw == null) break;
      const s = String(raw);
      if (s.indexOf('error:') === 0) throw new Error(s.slice(6) || 'No se pudo leer el archivo');
      if (!s) break;
      const u8 = b64ToBytes(s);
      if (!u8.length) break;
      parts.push(u8);
      offset += u8.length;
      if (u8.length < CHUNK) break;
    }
    try { if (typeof b.closeUri === 'function') b.closeUri(uri); } catch (e) { /* nada */ }
    return join(parts);
  }

  /* Descarga por el puente nativo de la app Android (window.EstanteAndroid.netOpen / netRead / netClose):
     la petición la hace la app, sin CORS y sin las cabeceras Sec-Fetch que Google rechaza, así que sirve para
     los listados y las descargas de Google Drive y Box. Devuelve {bytes, type, status} o null si no hay puente. */
  E.netGet = async function (url) {
    if (!has('netOpen')) return null;
    const b = bridge();
    let info = null;
    try { info = JSON.parse(String(b.netOpen(String(url)))); }
    catch (e) { throw new Error('No se pudo conectar: ' + ((e && e.message) || 'error de red')); }
    if (!info || !info.ok) {
      const err = new Error((info && info.error) || ('HTTP ' + ((info && info.status) || 0)));
      err.status = (info && info.status) || 0;
      err.netError = (info && info.error) || '';
      throw err;
    }
    const parts = [];
    let off = 0;
    try {
      while (off < info.len) {
        const raw = String(b.netRead(info.id, off, CHUNK) || '');
        if (raw.indexOf('error:') === 0) throw new Error(raw.slice(6) || 'No se pudo leer la descarga');
        if (!raw) break;
        const u8 = b64ToBytes(raw);
        if (!u8.length) break;
        parts.push(u8);
        off += u8.length;
      }
    } finally { try { if (typeof b.netClose === 'function') b.netClose(info.id); } catch (e) { /* nada */ } }
    return { bytes: join(parts), type: info.type || '', status: info.status || 200 };
  };

  /* =====================================================================
     E.BookFile · abre un libro desde su archivo real (sólo al leerlo)
     ===================================================================== */
  const cache = new Map(); // id del libro → {content, fileBlob}

  /* Solo los formatos que son texto se pueden rescatar cuando el servidor no da CORS (se piden a un puente
     CORS que devuelve el archivo tal cual): un EPUB, PDF, CBZ o DOCX es binario/zip y no se puede rescatar así. */
  const TEXT_EXT = ['fb2'];
  const PROXIES = [
    function (u) { return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u); },
    function (u) { return 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u); },
    function (u) { return 'https://proxy.corsfix.com/?' + u; },
    function (u) { return 'https://cors.eu.org/' + u; }
  ];
  async function textViaProxy(url) {
    for (let i = 0; i < PROXIES.length; i++) {
      try {
        const r = await fetch(PROXIES[i](url), { credentials: 'omit' });
        if (!r.ok) continue;
        const t = await r.text();
        if (t && t.length >= 20) return t;
      } catch (e) { /* siguiente puente */ }
    }
    throw new Error('sin respuesta');
  }
  function extOfName(n) { const m = String(n || '').split('?')[0].split('#')[0].toLowerCase().match(/\.([a-z0-9]+)$/); return m ? m[1] : ''; }
  async function fetchBytes(url, headers, book) {
    /* En la app Android la descarga la hace el puente nativo: sin CORS y sin el 403 de Google a las peticiones
       de otro sitio (Sec-Fetch-Site: cross-site). En la web se intenta el fetch normal. */
    if (has('netOpen')) {
      let res;
      try { res = await E.netGet(url); }
      catch (e) {
        const st = e && e.status;
        if (st === 403 && book && book.ref && book.ref.provider === 'box') throw new Error('Box no permite descargar este archivo (403): su dueño ha desactivado la descarga en el enlace compartido.');
        if (st === 403) throw new Error('El servidor no permite descargar el libro (403). Puede que el enlace haya caducado o que su dueño haya desactivado la descarga.');
        if (st) throw new Error('El servidor respondió ' + st + ' al descargar el libro.');
        throw new Error('No se pudo descargar el libro: ' + ((e && e.message) || 'sin conexión o el servidor no responde') + '.');
      }
      if (!res || !res.bytes.length) throw new Error('El servidor devolvió un archivo vacío.');
      return res.bytes;
    }
    let r;
    try { r = await fetch(url, { headers: headers || {} }); }
    catch (e) {
      /* sin CORS: si el libro es texto (FB2) se intenta leer a través de los puentes CORS; si no, aviso claro */
      const ext = (book && (book.format || extOfName(book.fileName))) || extOfName(url);
      if (TEXT_EXT.indexOf(String(ext).toLowerCase()) >= 0) {
        try {
          return new TextEncoder().encode(await textViaProxy(url));
        } catch (e2) {
          throw new Error('No se pudo descargar el libro: el servidor no permite descargas desde otra web (CORS) y los lectores intermedios tampoco pudieron leerlo' + ((e2 && e2.message) ? ' (' + e2.message + ')' : '') + '.');
        }
      }
      throw new Error('No se pudo descargar el libro: el servidor no permite descargas desde otra web (o no hay conexión). Si el enlace es de Google Drive o Box, añádelo desde «Carpeta web (índice HTML)»: así se usa su descarga directa.');
    }
    if (!r.ok) {
      if (r.status === 403 && book && book.ref && book.ref.provider === 'box') throw new Error('Box no permite descargar este archivo (403): su dueño ha desactivado la descarga en el enlace compartido.');
      if (r.status === 403) throw new Error('El servidor no permite descargar el libro (403). Puede que el enlace haya caducado o que su dueño haya desactivado la descarga.');
      throw new Error('El servidor respondió ' + r.status + ' al descargar el libro.');
    }
    return new Uint8Array(await r.arrayBuffer());
  }

  E.BookFile = {
    cache: cache,
    has: function (book) { return !!(book && (book.fileBlob || book.ref)); },
    cached: function (id) { return cache.get(id) || null; },
    contentOf: function (book) {
      if (!book) return null;
      const c = cache.get(book.id);
      return book.content || (c && c.content) || null;
    },
    /* ¿Se puede abrir ya, sin volver a leer el archivo? (los formatos fijos necesitan además los bytes) */
    ready: function (book) {
      if (!book) return false;
      const c = cache.get(book.id);
      const content = book.content || (c && c.content) || null;
      if (!content) return false;
      if (content.type === 'fixed' && content.kind !== 'cbr' && !(book.fileBlob || (c && c.fileBlob))) return false;
      return true;
    },
    fileOf: function (book) {
      if (!book) return null;
      const c = cache.get(book.id);
      return book.fileBlob || (c && c.fileBlob) || null;
    },
    put: function (id, content, fileBlob) { cache.set(id, { content: content, fileBlob: fileBlob || null }); },
    forget: function (id) { cache.delete(id); },

    /* Devuelve {content, fileBlob} listo para el lector. Lanza Error con un mensaje claro si no se puede. */
    load: async function (book, opts) {
      opts = opts || {};
      const c = cache.get(book.id);
      if (c && c.content) return c;
      if (book.content && (book.content.type !== 'fixed' || book.fileBlob)) {
        const r0 = { content: book.content, fileBlob: book.fileBlob || null };
        cache.set(book.id, r0);
        return r0;
      }
      const ref = book.ref;
      if (!ref) throw new Error('nofile');
      const fname = book.fileName || ref.name || ('libro.' + (book.format || 'epub'));
      let bytes = null;
      if (ref.kind === 'local') {
        if (!ref.uri) throw new Error('El archivo original ya no está en este móvil. Vuelve a añadirlo desde Carpetas.');
        try { bytes = readUri(ref.uri); }
        catch (e) { throw new Error('No se pudo leer «' + fname + '» desde su carpeta: puede que se haya movido o borrado, o que la app ya no tenga permiso para esa carpeta.'); }
        if (!bytes || !bytes.length) throw new Error('«' + fname + '» está vacío o ya no está en su carpeta. Vuelve a añadirlo desde Carpetas.');
      } else if (ref.kind === 'cloud') {
        // si ya se descargó antes a la carpeta de descargas, se lee de ahí sin volver a bajarlo
        if (ref.uri && has('readUriChunk')) {
          try { const prev = readUri(ref.uri); if (prev && prev.length) bytes = prev; } catch (e) { bytes = null; }
        }
        if (!bytes) {
          bytes = await fetchBytes(ref.url, ref.headers, book);
          if (!bytes.length) throw new Error('El servidor devolvió un archivo vacío.');
          // copia en la carpeta de descargas elegida (sólo en la app Android y si está activada)
          if (E.Folder && E.Folder.ready()) {
            try {
              const saved = E.Folder.saveBytes(fname, bytes);
              if (saved && saved.ok) {
                book.ref.uri = saved.uri;
                book.ref.downloadedName = saved.name || fname;
                book.ref.downloadedAt = Date.now();
                if (saved.size) book.fileSize = saved.size;
                await E.putBook(book);
              }
            } catch (e) { /* sin copia local: se lee igualmente */ }
          }
        }
      } else {
        throw new Error('Este libro no tiene un archivo que se pueda leer.');
      }
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      let parsed;
      try { parsed = await E.Parsers.parse(buf, fname); }
      catch (e) { throw new Error((e && e.message) || 'No se pudo leer el archivo del libro.'); }
      const file = new File([bytes], fname, { type: MIME[extOf(fname)] || 'application/octet-stream' });
      const res = { content: parsed.content || book.content || null, fileBlob: file, format: parsed.format };
      cache.set(book.id, res);
      return res;
    }
  };

  /* =====================================================================
     E.Folder · carpeta del móvil para copias de seguridad y libros de la nube
     ===================================================================== */
  const dl = { info: { uri: '', name: '', enabled: false }, wait: null };
  window.__estanteDlFolderPicked = function (res) {
    const w = dl.wait; dl.wait = null;
    if (typeof res === 'string') { try { res = JSON.parse(res); } catch (e) { res = { ok: false, error: 'Respuesta no válida del selector de carpetas' }; } }
    if (w) w(res || { ok: false, error: 'El selector de carpetas no respondió' });
  };

  E.Folder = {
    available: function () { return has('pickDownloadFolder'); },
    info: function () { return dl.info; },
    refresh: function () {
      if (!has('getDownloadFolder')) { dl.info = { uri: '', name: '', enabled: false }; return dl.info; }
      try {
        const raw = window.EstanteAndroid.getDownloadFolder();
        const o = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
        dl.info = { uri: o.uri || '', name: o.name || '', enabled: !!o.enabled && !!o.uri };
      } catch (e) { dl.info = { uri: '', name: '', enabled: false }; }
      return dl.info;
    },
    ready: function () {
      // la app Android guarda la carpeta en sus preferencias: se pregunta la primera vez
      if (!dl.info.uri && has('getDownloadFolder')) { try { E.Folder.refresh(); } catch (e) { /* nada */ } }
      const i = E.Folder.info();
      return !!(i.uri && i.enabled);
    },
    pick: function () {
      return new Promise(function (resolve) {
        if (!has('pickDownloadFolder')) { resolve({ ok: false, error: 'soloapp' }); return; }
        dl.wait = resolve;
        try { window.EstanteAndroid.pickDownloadFolder(); }
        catch (e) { dl.wait = null; resolve({ ok: false, error: (e && e.message) || 'No se pudo abrir el selector de carpetas' }); }
      }).then(function (res) { E.Folder.refresh(); return res; });
    },
    setEnabled: function (on) {
      if (has('setDownloadFolderEnabled')) { try { window.EstanteAndroid.setDownloadFolderEnabled(!!on); } catch (e) { /* nada */ } }
      dl.info.enabled = !!on && !!dl.info.uri;
      return dl.info;
    },
    /* Guarda un archivo en la carpeta elegida. Devuelve {ok, uri, name, size} o {ok:false, error}. */
    saveBytes: function (name, bytes) {
      if (!E.Folder.ready() || !has('writeDownloadFile')) return { ok: false, error: 'No hay carpeta de copias elegida' };
      let r;
      try { r = String(window.EstanteAndroid.writeDownloadFile(name, bytesToB64(bytes)) || ''); }
      catch (e) { return { ok: false, error: (e && e.message) || 'No se pudo guardar el archivo' }; }
      if (r.indexOf('ok:') !== 0) return { ok: false, error: r.replace(/^error:/, '') || 'No se pudo guardar el archivo' };
      let o; try { o = JSON.parse(r.slice(3)); } catch (e) { o = {}; }
      return { ok: true, uri: o.uri || '', name: o.name || name, size: o.size || bytes.length, modified: o.modified || Date.now() };
    },
    list: function () {
      if (!has('listDownloadFiles') || !dl.info.uri) return [];
      try {
        const raw = window.EstanteAndroid.listDownloadFiles();
        const arr = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
        return Array.isArray(arr) ? arr : [];
      } catch (e) { return []; }
    },
    remove: function (uri) {
      if (!has('deleteDownloadFile')) return { ok: false, error: 'Esta app no puede borrar archivos de la carpeta' };
      let r;
      try { r = String(window.EstanteAndroid.deleteDownloadFile(uri) || ''); } catch (e) { return { ok: false, error: (e && e.message) || 'No se pudo borrar' }; }
      if (r.indexOf('ok') === 0) return { ok: true };
      return { ok: false, error: r.replace(/^error:/, '') || 'No se pudo borrar el archivo' };
    },
    readBytes: function (uri) { return readUri(uri); },
    /* Abre un archivo de la lista: una copia de seguridad se restaura; un libro se abre (o se añade). */
    activate: async function (entry) {
      const name = entry.name || '';
      const ext = extOf(name);
      if (ext === 'estante' || ext === 'json') {
        const bytes = readUri(entry.uri);
        const text = new TextDecoder('utf-8').decode(bytes);
        return await E.Backup.importText(text, name);
      }
      const book = E.S.books.find(function (b) { return b && b.ref && (b.ref.uri === entry.uri || b.ref.downloadedName === name || b.ref.name === name); }) ||
        E.S.books.find(function (b) { return b && b.fileName === name; });
      if (book) { await E.openReader(book.id); return { status: 'opened', book: book }; }
      // un libro de la nube que aún no está en la estantería: se añade enlazado a este archivo
      const bytes = readUri(entry.uri);
      const res = await E.Parsers.peek(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), name);
      const meta = res.meta || {};
      const now = Date.now();
      const nb = {
        id: E.uid(), fileName: name, fileSize: bytes.length, format: res.format,
        title: (meta.title || '').trim() || name.replace(/\.[^.]+$/, ''), author: (meta.author || '').trim(), authors: meta.authors || [],
        publisher: meta.publisher || '', year: meta.year || '', isbn: meta.isbn || '', language: meta.language || '',
        synopsis: meta.synopsis || '', genre: meta.genre || '', meta: { pages: meta.pages || 0 },
        coverBlob: res.coverBlob || null, content: res.content || null, fileBlob: null,
        ref: { kind: 'local', uri: entry.uri, name: name, size: bytes.length, path: name },
        rating: 0, status: 'porleer', note: '', progress: null,
        addedAt: now, updatedAt: now, sourceId: null, missing: false
      };
      await E.putBook(nb);
      await E.openReader(nb.id);
      return { status: 'ok', book: nb };
    }
  };
  // estado inicial de la carpeta de copias (si ya se eligió en otra sesión)
  try { E.Folder.refresh(); } catch (e) { /* nada */ }
})();
