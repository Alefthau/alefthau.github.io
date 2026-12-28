/* Estante · copia de seguridad: exporta e importa los datos "guardables" (sin los archivos de los libros) */
(function () {
  'use strict';
  const E = window.Estante;
  const KIND = 'estante-backup';
  const VERSION = 2;   // v2: añade anotaciones, etiquetas, colecciones, traducciones y ajustes de OpenRouter (sin la clave)
  const COVER_MAX = 160 * 1024;   // portadas de hasta 160 KB se incluyen como dataURL; las mayores se omiten
  const EXT = '.estante';

  /* ---------- utilidades ---------- */
  function str(v) { return v == null ? '' : String(v); }
  function num(v, d) { const n = Number(v); return isFinite(n) ? n : (d || 0); }

  function blobToDataURL(blob) {
    return new Promise(function (resolve) {
      try {
        const fr = new FileReader();
        fr.onload = function () { resolve(typeof fr.result === 'string' ? fr.result : null); };
        fr.onerror = function () { resolve(null); };
        fr.readAsDataURL(blob);
      } catch (e) { resolve(null); }
    });
  }

  function dataURLToBlob(url) {
    try {
      const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(String(url || ''));
      if (!m) return null;
      const type = m[1] || 'application/octet-stream';
      if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type: type });
      const bin = atob(m[3].replace(/\s+/g, ''));
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return new Blob([u8], { type: type });
    } catch (e) { return null; }
  }

  function readText(file) {
    return new Promise(function (resolve, reject) {
      try {
        const fr = new FileReader();
        fr.onload = function () { resolve(String(fr.result == null ? '' : fr.result)); };
        fr.onerror = function () { reject(fr.error || new Error('No se pudo leer el archivo')); };
        fr.readAsText(file);
      } catch (e) { reject(e); }
    });
  }

  function bytesToB64(u8) {
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(s);
  }

  function sameFile(a, b) {
    return !!a && !!b && !!a.fileName && !!b.fileName &&
      str(a.fileName).toLowerCase() === str(b.fileName).toLowerCase() &&
      num(a.fileSize, 0) === num(b.fileSize, 0);
  }

  function plural(n, one, many) { return E.plural ? E.plural(n, one, many) : (n === 1 ? one : many); }

  E.Backup = { KIND: KIND, VERSION: VERSION, COVER_MAX: COVER_MAX, EXT: EXT, sameFile: sameFile };

  /* Ajustes de OpenRouter que sí viajan en la copia: nunca la clave ni nada cifrado */
  function cleanOR(o) {
    o = o || {};
    const out = {};
    ['model', 'target', 'style', 'block', 'ctxPrev', 'ctxNext', 'retries', 'glossary', 'freeRouter', 'noticeAck'].forEach(function (k) { if (o[k] !== undefined) out[k] = o[k]; });
    if (typeof out.glossary === 'string') out.glossary = out.glossary.slice(0, 4000);
    if (typeof out.model === 'string') out.model = out.model.slice(0, 120);
    delete out.apiKey;
    return out;
  }

  /* ---------- construir la copia ---------- */
  E.Backup.build = async function () {
    const S = E.S.settings || {};
    const stats = { books: 0, covers: 0, coversSkipped: 0, journal: 0, notes: 0, sources: 0, annotations: 0, collections: 0, translations: 0 };
    const books = [];
    for (const b of (E.S.books || [])) {
      const o = {
        id: b.id, fileName: b.fileName || '', fileSize: b.fileSize || 0, format: b.format || '',
        title: b.title || '', author: b.author || '', authors: Array.isArray(b.authors) ? b.authors.slice() : [],
        publisher: b.publisher || '', year: b.year || '', isbn: b.isbn || '', language: b.language || '',
        synopsis: b.synopsis || '', genre: b.genre || '', meta: (b.meta && typeof b.meta === 'object') ? b.meta : {},
        rating: b.rating || 0, status: b.status || 'porleer', note: b.note || '',
        progress: b.progress || null, bookmark: b.bookmark || null,
        lastReadAt: b.lastReadAt || 0, addedAt: b.addedAt || 0, updatedAt: b.updatedAt || 0,
        sourceId: b.sourceId || null, cover: null,
        favorite: !!b.favorite, tags: Array.isArray(b.tags) ? b.tags.slice(0, 40) : [],
        originalBookId: b.originalBookId || null, translatedWith: b.translatedWith || '',
        // de dónde sale el archivo (nube) o cómo se llamaba en su carpeta; nunca el archivo en sí
        ref: b.ref ? { kind: b.ref.kind === 'cloud' ? 'cloud' : 'local', url: b.ref.kind === 'cloud' ? (b.ref.url || '') : '', name: b.ref.name || b.fileName || '', path: b.ref.path || '', size: b.ref.size || 0, provider: (b.ref.kind === 'cloud' && (b.ref.provider === 'drive' || b.ref.provider === 'box' || b.ref.provider === 'opds')) ? b.ref.provider : null } : null
      };
      if (b.coverBlob) {
        if ((b.coverBlob.size || 0) <= COVER_MAX) {
          const d = await blobToDataURL(b.coverBlob);
          if (d && d.length <= COVER_MAX * 1.4 + 300) { o.cover = d; stats.covers++; }
          else stats.coversSkipped++;
        } else stats.coversSkipped++;
      }
      books.push(o);
      stats.books++;
    }
    const data = {
      app: 'Estante', kind: KIND, version: VERSION,
      exportedAt: Date.now(), exportedAtIso: new Date().toISOString(),
      profile: { name: (S.profile && S.profile.name) || '' },
      settings: {
        reader: Object.assign({}, S.reader || {}),
        library: Object.assign({}, S.library || {}),
        // ajustes de OpenRouter SIN la clave: la clave nunca sale del móvil
        openrouter: cleanOR(S.openrouter)
      },
      // las fuentes se guardan sin la contraseña (no se exportan credenciales)
      sources: (E.S.sources || []).map(function (s) {
        const t = ['webdav', 'web', 'drive', 'box', 'opds'].indexOf(s.type) >= 0 ? s.type : 'url';
        const o = { id: s.id, type: t, name: s.name || '', url: s.url || '', user: s.user || '', addedAt: s.addedAt || 0, lastCount: s.lastCount || 0 };
        if (t === 'drive' || t === 'box') { o.folderId = s.folderId || null; if (s.token) o.token = s.token; }
        return o;
      }),
      books: books,
      journal: (E.S.journal || []).map(function (e) {
        return { id: e.id, title: e.title || '', html: e.html || '', date: e.date || '', time: e.time || '', createdAt: e.createdAt || 0, updatedAt: e.updatedAt || 0 };
      }),
      notes: (E.S.notes || []).map(function (e) {
        return { id: e.id, title: e.title || '', html: e.html || '', createdAt: e.createdAt || 0, updatedAt: e.updatedAt || 0 };
      }),
      // v2: resaltados, notas y traducciones guardadas en los libros
      annotations: (E.S.annotations || []).map(function (a) {
        return { id: a.id, bookId: a.bookId, chapter: a.chapter || 0, locator: a.locator || null, quote: a.quote || '', color: a.color || 'yellow', note: a.note || '', type: a.type || 'highlight', createdAt: a.createdAt || 0, updatedAt: a.updatedAt || 0 };
      }),
      // v2: colecciones (listas del usuario); los libros llevan sus etiquetas y su idioma
      collections: (E.S.collections || []).map(function (c) {
        return { id: c.id, name: c.name || '', bookIds: Array.isArray(c.bookIds) ? c.bookIds.slice() : [], createdAt: c.createdAt || 0, updatedAt: c.updatedAt || 0 };
      }),
      // v2: traducciones completas (con sus segmentos para poder reanudar; nunca incluyen la clave)
      translations: (E.S.translations || []).map(function (t) {
        const st = (t.status === 'running' || t.status === 'pending' || t.status === 'building') ? 'paused' : t.status;
        return { id: t.id, bookId: t.bookId, model: t.model || '', target: t.target || '', style: t.style || '', status: st, totalBlocks: t.totalBlocks || 0, doneBlocks: t.doneBlocks || 0, totalChunks: t.totalChunks || 0, doneChunks: t.doneChunks || 0, segments: Object.assign({}, t.segments || {}), errors: Object.assign({}, t.errors || {}), usage: Object.assign({}, t.usage || {}), resultBookId: t.resultBookId || null, lastError: t.lastError || '', createdAt: t.createdAt || 0, updatedAt: t.updatedAt || 0 };
      })
    };
    stats.journal = data.journal.length;
    stats.notes = data.notes.length;
    stats.sources = data.sources.length;
    stats.annotations = data.annotations.length;
    stats.collections = data.collections.length;
    stats.translations = data.translations.length;
    return { data: data, stats: stats };
  };

  E.Backup.serialize = async function () {
    const r = await E.Backup.build();
    return { text: JSON.stringify(r.data), data: r.data, stats: r.stats };
  };

  /* ---------- leer y validar ---------- */
  E.Backup.parse = function (text) {
    let data;
    try { data = JSON.parse(String(text == null ? '' : text).replace(/^\uFEFF/, '')); }
    catch (e) { throw new Error('El archivo no es una copia de seguridad de Estante (no se pudo leer como JSON).'); }
    if (!data || typeof data !== 'object' || data.kind !== KIND) throw new Error('El archivo no es una copia de seguridad de Estante.');
    if (num(data.version, 1) > VERSION) throw new Error('Esta copia se hizo con una versión más nueva de Estante. Actualiza la app para poder importarla.');
    if (!Array.isArray(data.books)) data.books = [];
    if (!Array.isArray(data.journal)) data.journal = [];
    if (!Array.isArray(data.notes)) data.notes = [];
    if (!Array.isArray(data.sources)) data.sources = [];
    if (!Array.isArray(data.annotations)) data.annotations = [];
    if (!Array.isArray(data.collections)) data.collections = [];
    if (!Array.isArray(data.translations)) data.translations = [];
    data.books = data.books.filter(function (b) { return b && typeof b === 'object'; });
    data.journal = data.journal.filter(function (b) { return b && typeof b === 'object'; });
    data.notes = data.notes.filter(function (b) { return b && typeof b === 'object'; });
    data.sources = data.sources.filter(function (b) { return b && typeof b === 'object'; });
    data.annotations = data.annotations.filter(function (b) { return b && typeof b === 'object'; });
    data.collections = data.collections.filter(function (b) { return b && typeof b === 'object'; });
    data.translations = data.translations.filter(function (b) { return b && typeof b === 'object'; });
    return data;
  };

  E.Backup.summary = function (data) {
    return {
      books: data.books.length, journal: data.journal.length, notes: data.notes.length, sources: data.sources.length,
      annotations: data.annotations.length, collections: data.collections.length, translations: data.translations.length,
      exportedAt: num(data.exportedAt, 0), name: (data.profile && data.profile.name) || ''
    };
  };

  /* ---------- restaurar ---------- */
  function cleanBook(raw) {
    const b = {
      id: str(raw.id), fileName: str(raw.fileName), fileSize: num(raw.fileSize, 0), format: str(raw.format),
      title: str(raw.title) || 'Sin título', author: str(raw.author),
      authors: Array.isArray(raw.authors) ? raw.authors.map(str) : [],
      publisher: str(raw.publisher), year: str(raw.year), isbn: str(raw.isbn), language: str(raw.language),
      synopsis: str(raw.synopsis), genre: str(raw.genre), meta: (raw.meta && typeof raw.meta === 'object') ? raw.meta : {},
      rating: Math.max(0, Math.min(5, Math.round(num(raw.rating, 0)))),
      status: (E.STATUS && E.STATUS[raw.status]) ? raw.status : 'porleer',
      note: str(raw.note),
      progress: (raw.progress && typeof raw.progress === 'object') ? raw.progress : null,
      bookmark: (raw.bookmark && typeof raw.bookmark === 'object') ? raw.bookmark : null,
      lastReadAt: num(raw.lastReadAt, 0), addedAt: num(raw.addedAt, 0), updatedAt: num(raw.updatedAt, 0),
      sourceId: raw.sourceId ? str(raw.sourceId) : null, ref: null,
      favorite: !!raw.favorite,
      tags: Array.isArray(raw.tags) ? raw.tags.map(function (t) { return str(t).trim().slice(0, 30); }).filter(Boolean).slice(0, 40) : [],
      originalBookId: raw.originalBookId ? str(raw.originalBookId) : null,
      translatedWith: str(raw.translatedWith).slice(0, 160)
    };
    if (raw.ref && typeof raw.ref === 'object' && raw.ref.kind === 'cloud' && raw.ref.url) {
      b.ref = { kind: 'cloud', url: str(raw.ref.url), name: str(raw.ref.name) || b.fileName, headers: {}, provider: (raw.ref.provider === 'drive' || raw.ref.provider === 'box' || raw.ref.provider === 'opds') ? raw.ref.provider : null };
    }
    let cover = null;
    if (typeof raw.cover === 'string' && raw.cover.indexOf('data:image/') === 0 && raw.cover.length <= COVER_MAX * 1.4 + 400) {
      cover = dataURLToBlob(raw.cover);
    }
    return { book: b, cover: cover };
  }

  E.Backup.apply = async function (data, mode) {
    mode = mode === 'replace' ? 'replace' : 'merge';
    const res = {
      mode: mode,
      books: { added: 0, updated: 0, noFile: 0, relinked: 0 },
      journal: { added: 0, updated: 0, kept: 0 },
      notes: { added: 0, updated: 0, kept: 0 },
      sources: { added: 0, updated: 0 },
      annotations: { added: 0, updated: 0, kept: 0 },
      collections: { added: 0, updated: 0 },
      translations: { added: 0, updated: 0, kept: 0 },
      settings: false
    };

    // copia de la estantería actual: al reemplazar, los archivos que ya están en el móvil se conservan
    const prev = (E.S.books || []).slice();
    if (mode === 'replace') {
      for (const st of ['books', 'journal', 'notes', 'sources', 'annotations', 'translations', 'collections']) await E.DB.clear(st);
      E.S.books = []; E.S.journal = []; E.S.notes = []; E.S.sources = []; E.S.annotations = []; E.S.translations = []; E.S.collections = [];
      // los ajustes también se reemplazan: se parte de los valores por defecto y luego se aplica la copia
      E.S.settings = E.SETTINGS_DEFAULT ? E.SETTINGS_DEFAULT() : { reader: { size: 20, theme: 'sepia', turn: 'flip', font: 'newsreader', margin: 'normal', lh: 'normal', mode: 'paginated' }, library: { sort: 'recent', filter: 'todo', view: 'grid' }, profile: { name: '' }, openrouter: { model: '', target: 'es', style: 'natural', block: 2400, ctxPrev: 300, ctxNext: 200, retries: 2, glossary: '' } };
      E.S.settings.profile = { name: '' };
    }

    /* perfil y ajustes */
    const S = E.S.settings = E.S.settings || {};
    if (data.profile && typeof data.profile.name === 'string') {
      S.profile = S.profile || {};
      S.profile.name = data.profile.name.slice(0, 40);
    }
    if (data.settings && typeof data.settings === 'object') {
      if (data.settings.reader && typeof data.settings.reader === 'object') S.reader = Object.assign({}, S.reader || {}, data.settings.reader);
      if (data.settings.library && typeof data.settings.library === 'object') S.library = Object.assign({}, S.library || {}, data.settings.library);
      if (data.settings.openrouter && typeof data.settings.openrouter === 'object') S.openrouter = Object.assign({}, S.openrouter || {}, cleanOR(data.settings.openrouter));
      if (S.openrouter) delete S.openrouter.apiKey;
    }
    if (E.saveSettings) await E.saveSettings();
    res.settings = true;

    /* fuentes (la contraseña no viaja en la copia: si ya existía en el móvil se conserva) */
    for (const raw of data.sources) {
      if (!raw.url) continue;
      const src = {
        id: str(raw.id) || E.uid(), type: ['webdav', 'web', 'drive', 'box', 'opds'].indexOf(raw.type) >= 0 ? raw.type : 'url',
        name: str(raw.name), url: str(raw.url), user: str(raw.user), pass: '',
        addedAt: num(raw.addedAt, 0) || Date.now(), lastCount: num(raw.lastCount, 0)
      };
      if (src.type === 'drive' || src.type === 'box') { src.folderId = raw.folderId ? str(raw.folderId) : null; if (raw.token) src.token = str(raw.token); }
      const cur = (E.S.sources || []).find(function (s) { return s.id === src.id || s.url === src.url; });
      if (cur) {
        const keepPass = cur.pass || '';
        Object.assign(cur, src, { id: cur.id, pass: keepPass });
        await E.saveSource(cur);
        res.sources.updated++;
      } else {
        await E.saveSource(src);
        res.sources.added++;
      }
    }

    /* libros: los datos sí; el archivo (fileBlob/content) nunca viaja en la copia */
    for (const raw of data.books) {
      const c = cleanBook(raw);
      const b = c.book;
      const cur = (mode === 'replace') ? null : (E.getBook(b.id) || (E.S.books || []).find(function (x) { return sameFile(x, b); }));
      if (cur) {
        const keepFile = cur.fileBlob || null;
        const keepContent = cur.content || null;
        const keepCover = cur.coverBlob || null;
        const keepRef = cur.ref || b.ref || null;
        cur.fileName = b.fileName || cur.fileName;
        cur.fileSize = b.fileSize || cur.fileSize;
        cur.format = b.format || cur.format;
        cur.title = b.title; cur.author = b.author; cur.authors = b.authors.length ? b.authors : cur.authors;
        cur.publisher = b.publisher; cur.year = b.year; cur.isbn = b.isbn; cur.language = b.language;
        cur.synopsis = b.synopsis; cur.genre = b.genre;
        if (Object.keys(b.meta).length) cur.meta = b.meta;
        cur.rating = b.rating; cur.status = b.status; cur.note = b.note;
        cur.favorite = b.favorite; cur.tags = b.tags; cur.originalBookId = b.originalBookId; cur.translatedWith = b.translatedWith;
        // progreso y marcador: gana el más reciente de los dos
        if (b.progress && (!cur.progress || num(b.progress.updatedAt, 0) >= num(cur.progress.updatedAt, 0))) cur.progress = b.progress;
        if (b.bookmark && (!cur.bookmark || num(b.bookmark.ts, 0) >= num(cur.bookmark.ts, 0))) cur.bookmark = b.bookmark;
        cur.lastReadAt = Math.max(num(cur.lastReadAt, 0), num(b.lastReadAt, 0));
        cur.addedAt = num(cur.addedAt, 0) || b.addedAt || Date.now();
        cur.updatedAt = Date.now();
        cur.fileBlob = keepFile;
        cur.content = keepContent;
        cur.ref = keepRef;
        if (!keepCover && c.cover) cur.coverBlob = c.cover;
        cur.missing = !cur.fileBlob && !cur.ref;
        await E.putBook(cur);
        res.books.updated++;
        if (cur.missing) res.books.noFile++;
      } else {
        const nb = Object.assign({}, b, {
          id: b.id || E.uid(), fileBlob: null, content: null, coverBlob: c.cover || null,
          addedAt: b.addedAt || Date.now(), updatedAt: b.updatedAt || Date.now(), missing: true
        });
        // si el libro (mismo id o mismo nombre y tamaño) ya estaba en el móvil con su archivo o su carpeta, se le une
        const local = prev.find(function (x) { return x.id === b.id; }) || prev.find(function (x) { return sameFile(x, b); });
        if (local && (local.fileBlob || local.ref)) {
          nb.fileBlob = local.fileBlob || null;
          nb.content = local.content || null;
          nb.ref = local.ref || nb.ref || null;
          if (local.coverBlob) { nb.coverBlob = local.coverBlob; nb._coverUrl = ''; }
          nb.missing = !nb.fileBlob && !nb.ref;
        }
        await E.putBook(nb);
        res.books.added++;
        if (nb.missing) res.books.noFile++;
      }
    }

    /* diario */
    for (const raw of data.journal) {
      const e = {
        id: str(raw.id) || E.uid(), title: str(raw.title), html: str(raw.html),
        date: str(raw.date), time: str(raw.time),
        createdAt: num(raw.createdAt, 0) || Date.now(), updatedAt: num(raw.updatedAt, 0) || num(raw.createdAt, 0) || Date.now()
      };
      const cur = (mode === 'replace') ? null : (E.S.journal || []).find(function (x) { return x.id === e.id; });
      if (cur) {
        if (num(e.updatedAt, 0) > num(cur.updatedAt, 0)) { await E.saveJournal(Object.assign({}, cur, e)); res.journal.updated++; }
        else res.journal.kept++;
      } else { await E.saveJournal(e); res.journal.added++; }
    }

    /* notas */
    for (const raw of data.notes) {
      const e = {
        id: str(raw.id) || E.uid(), title: str(raw.title), html: str(raw.html),
        createdAt: num(raw.createdAt, 0) || Date.now(), updatedAt: num(raw.updatedAt, 0) || num(raw.createdAt, 0) || Date.now()
      };
      const cur = (mode === 'replace') ? null : (E.S.notes || []).find(function (x) { return x.id === e.id; });
      if (cur) {
        if (num(e.updatedAt, 0) > num(cur.updatedAt, 0)) { await E.saveNote(Object.assign({}, cur, e)); res.notes.updated++; }
        else res.notes.kept++;
      } else { await E.saveNote(e); res.notes.added++; }
    }

    /* v2: anotaciones (resaltados, notas y traducciones guardadas dentro de los libros) */
    for (const raw of data.annotations) {
      if (!raw.id || !raw.bookId) continue;
      const a = {
        id: str(raw.id), bookId: str(raw.bookId), chapter: num(raw.chapter, 0), locator: (raw.locator && typeof raw.locator === 'object') ? raw.locator : null,
        quote: str(raw.quote), color: ['yellow', 'green', 'blue', 'pink'].indexOf(raw.color) >= 0 ? raw.color : 'yellow', note: str(raw.note),
        type: (raw.type === 'translation' || raw.type === 'note' || raw.type === 'highlight') ? raw.type : (str(raw.note) ? 'note' : 'highlight'),
        createdAt: num(raw.createdAt, 0) || Date.now(), updatedAt: num(raw.updatedAt, 0) || num(raw.createdAt, 0) || Date.now()
      };
      const cur = (mode === 'replace') ? null : (E.S.annotations || []).find(function (x) { return x.id === a.id; });
      if (cur) {
        if (a.updatedAt > num(cur.updatedAt, 0)) { await E.saveAnnotation(a); res.annotations.updated++; }
        else res.annotations.kept++;
      } else { await E.saveAnnotation(a); res.annotations.added++; }
    }

    /* v2: colecciones (listas) */
    for (const raw of data.collections) {
      if (!raw.name && !raw.id) continue;
      const ids = Array.isArray(raw.bookIds) ? raw.bookIds.map(str).filter(Boolean) : [];
      const c = { id: str(raw.id) || E.uid(), name: str(raw.name).slice(0, 60) || 'Colección', bookIds: ids, createdAt: num(raw.createdAt, 0) || Date.now(), updatedAt: num(raw.updatedAt, 0) || Date.now() };
      const cur = (mode === 'replace') ? null : (E.S.collections || []).find(function (x) { return x.id === c.id || (x.name || '').toLowerCase() === c.name.toLowerCase(); });
      if (cur) {
        const merged = cur.bookIds.slice();
        c.bookIds.forEach(function (id) { if (merged.indexOf(id) < 0) merged.push(id); });
        cur.bookIds = merged;
        if (c.updatedAt > num(cur.updatedAt, 0)) { cur.name = c.name; cur.updatedAt = c.updatedAt; }
        await E.saveCollection(cur);
        res.collections.updated++;
      } else { await E.saveCollection(c); res.collections.added++; }
    }

    /* v2: traducciones (con sus segmentos para poder reanudar; nunca incluyen la clave) */
    for (const raw of data.translations) {
      if (!raw.id || !raw.bookId) continue;
      const st = ['paused', 'done', 'cancelled', 'error'].indexOf(raw.status) >= 0 ? raw.status : 'paused';
      const t = {
        id: str(raw.id), bookId: str(raw.bookId), model: str(raw.model), target: str(raw.target) || 'es', style: str(raw.style) || 'natural',
        status: st, totalBlocks: num(raw.totalBlocks, 0), doneBlocks: num(raw.doneBlocks, 0), totalChunks: num(raw.totalChunks, 0), doneChunks: num(raw.doneChunks, 0),
        segments: (raw.segments && typeof raw.segments === 'object') ? raw.segments : {}, errors: (raw.errors && typeof raw.errors === 'object') ? raw.errors : {},
        usage: (raw.usage && typeof raw.usage === 'object') ? raw.usage : {}, resultBookId: raw.resultBookId ? str(raw.resultBookId) : null,
        lastError: str(raw.lastError), createdAt: num(raw.createdAt, 0) || Date.now(), updatedAt: num(raw.updatedAt, 0) || num(raw.createdAt, 0) || Date.now()
      };
      const cur = (mode === 'replace') ? null : (E.S.translations || []).find(function (x) { return x.id === t.id || x.bookId === t.bookId; });
      if (cur) {
        if (t.updatedAt > num(cur.updatedAt, 0)) { const keepStatus = cur.status === 'done' ? 'done' : t.status; await E.saveTranslation(Object.assign({}, t, { status: keepStatus, resultBookId: t.resultBookId || cur.resultBookId || null })); res.translations.updated++; }
        else res.translations.kept++;
      } else { await E.saveTranslation(t); res.translations.added++; }
    }

    await E.loadAll();
    return res;
  };

  /* ---------- guardar el archivo ---------- */
  function hasNativeSave() {
    return !!(window.EstanteAndroid && typeof window.EstanteAndroid.saveBackup === 'function');
  }
  E.Backup.hasNativeSave = hasNativeSave;

  E.Backup.fileName = function (d) { return 'Estante-copia-' + E.isoDate(d || new Date()) + EXT; };

  /* Devuelve {ok, native, where} o {ok:false, error}. En el APK escribe el archivo la parte nativa
     (el WebView de Android no descarga blob:); en el navegador se descarga con <a download>. */
  E.Backup.saveText = function (name, text) {
    // si el usuario eligió una carpeta de copias en la app Android, la copia se guarda ahí
    if (E.Folder && E.Folder.ready()) {
      try {
        const r = E.Folder.saveBytes(name, new TextEncoder().encode(text));
        if (r.ok) return { ok: true, native: true, folder: true, where: (E.Folder.info().name || 'carpeta') + '/' + r.name, uri: r.uri, size: r.size };
        return { ok: false, error: r.error || 'La app no pudo guardar el archivo en la carpeta' };
      } catch (e) { return { ok: false, error: (e && e.message) || 'No se pudo guardar el archivo' }; }
    }
    if (hasNativeSave()) {
      try {
        const u8 = new TextEncoder().encode(text);
        const r = String(window.EstanteAndroid.saveBackup(name, bytesToB64(u8)) || '');
        if (r.indexOf('ok:') === 0) return { ok: true, native: true, where: r.slice(3) || name };
        return { ok: false, error: r.replace(/^error:/, '') || 'La app no pudo guardar el archivo' };
      } catch (e) { return { ok: false, error: (e && e.message) || 'No se pudo guardar el archivo' }; }
    }
    try {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.rel = 'noopener'; a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { a.remove(); URL.revokeObjectURL(url); } catch (e) { /* nada */ } }, 60000);
      return { ok: true, native: false, where: name, size: blob.size };
    } catch (e) { return { ok: false, error: (e && e.message) || 'El navegador no pudo descargar el archivo' }; }
  };

  E.Backup.parts = function (st) {
    let s = st.books + ' ' + plural(st.books, 'libro', 'libros') + ', ' + st.journal + ' ' + plural(st.journal, 'entrada', 'entradas') + ' y ' + st.notes + ' ' + plural(st.notes, 'nota', 'notas');
    if (st.annotations) s += ' · ' + st.annotations + ' ' + plural(st.annotations, 'anotación', 'anotaciones');
    if (st.collections) s += ' · ' + st.collections + ' ' + plural(st.collections, 'colección', 'colecciones');
    return s;
  };

  E.Backup.exportNow = async function () {
    let r;
    try { r = await E.Backup.serialize(); }
    catch (e) { E.toast('No se pudo preparar la copia: ' + ((e && e.message) || 'error'), { ms: 4600 }); return { ok: false }; }
    const name = E.Backup.fileName();
    const out = E.Backup.saveText(name, r.text);
    const parts = E.Backup.parts(r.stats);
    if (!out.ok) { E.toast(out.error || 'No se pudo exportar la copia', { ms: 4600 }); return out; }
    const extra = r.stats.coversSkipped ? ' · ' + r.stats.coversSkipped + ' ' + plural(r.stats.coversSkipped, 'portada omitida', 'portadas omitidas') + ' por tamaño' : '';
    E.toast(out.native ? ('Copia guardada en ' + out.where + ' · ' + parts) : ('Copia descargada: ' + name + ' · ' + parts + extra), { ms: 6500 });
    if (E.Backup.onSaved) { try { E.Backup.onSaved(out); } catch (e) { /* nada */ } }
    return out;
  };

  /* ---------- importar ---------- */
  let pickInput = null;
  E.Backup.pickFile = function () {
    if (!pickInput) {
      pickInput = document.createElement('input');
      pickInput.type = 'file';
      pickInput.id = 'bkFile';
      pickInput.accept = EXT + ',.json,application/json';
      pickInput.style.display = 'none';
      pickInput.setAttribute('aria-hidden', 'true');
      document.body.appendChild(pickInput);
      pickInput.addEventListener('change', function () {
        const f = pickInput.files && pickInput.files[0];
        pickInput.value = '';
        if (f) E.Backup.importFile(f);
      });
    }
    pickInput.click();
  };

  function fmtWhen(ts) {
    if (!ts) return 'sin fecha';
    const d = new Date(ts);
    try { const s = E.fmtDateLong(E.isoDate(d)); return s.charAt(0).toLowerCase() + s.slice(1) + ' de ' + d.getFullYear(); }
    catch (e) { return E.isoDate(d); }
  }

  E.Backup.importFile = async function (file) {
    let text;
    try { text = await readText(file); }
    catch (e) { E.toast('No se pudo leer el archivo', { ms: 4200 }); return null; }
    return await E.Backup.importText(text, file && file.name);
  };

  /* Importa una copia que ya está en texto (por ejemplo, un archivo de la carpeta de copias). */
  E.Backup.importText = async function (text, fileName) {
    let data;
    try { data = E.Backup.parse(text); }
    catch (e) { E.toast(e.message || 'El archivo no es válido', { ms: 5000 }); return null; }
    const sum = E.Backup.summary(data);
    if (!sum.books && !sum.journal && !sum.notes && !sum.sources && !sum.annotations && !sum.collections && !sum.translations) {
      E.toast('La copia está vacía: no tiene libros, entradas ni notas', { ms: 4400 });
      return null;
    }

    let lead = 'Copia del ' + fmtWhen(sum.exportedAt) + ': ' + sum.books + ' ' + plural(sum.books, 'libro', 'libros') + ', ' + sum.journal + ' ' + plural(sum.journal, 'entrada', 'entradas') + ' y ' + sum.notes + ' ' + plural(sum.notes, 'nota', 'notas');
    if (sum.annotations) lead += ', ' + sum.annotations + ' ' + plural(sum.annotations, 'anotación', 'anotaciones');
    if (sum.collections) lead += ', ' + sum.collections + ' ' + plural(sum.collections, 'colección', 'colecciones');
    if (sum.translations) lead += ', ' + sum.translations + ' ' + plural(sum.translations, 'traducción', 'traducciones');
    lead += '. ¿Cómo quieres restaurarla?';
    const html = '<div class="sheet-head"><h2 class="serif">Importar copia</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
      '<p class="lead">' + E.esc(lead) + '</p>' +
      '<div class="bk-opts">' +
        '<button class="opt" id="bkMerge"><span class="oi">' + E.ic('plus') + '</span><span class="ot"><b>Combinar con lo que tengo</b><small>Añade lo que falte y actualiza lo que ya exista. Los archivos de los libros que ya están en el móvil se conservan.</small></span></button>' +
        '<button class="opt" id="bkReplace"><span class="oi oi-danger">' + E.ic('trash') + '</span><span class="ot"><b class="red">Reemplazar todo</b><small>Borra tu estantería, diario, notas y fuentes actuales y deja solo lo que hay en la copia. Los archivos de los libros se conservan.</small></span></button>' +
      '</div>' +
      '<div class="sheet-actions"><button class="btn btn-ghost" data-close>Cancelar</button></div><div class="sheet-foot"></div>';

    const mode = await new Promise(function (resolve) {
      let done = false;
      function fin(v) { if (done) return; done = true; resolve(v); }
      const sh = E.openSheet(html, { onClose: function () { fin(null); } });
      if (!sh) { fin(null); return; }
      sh.el.querySelector('#bkMerge').addEventListener('click', function () { fin('merge'); sh.close(); });
      sh.el.querySelector('#bkReplace').addEventListener('click', function () { fin('replace'); sh.close(); });
    });
    if (!mode) return null;

    const scr = E.screen ? E.screen() : null;
    if (scr && E.loading) E.loading(scr, mode === 'replace' ? 'Restaurando la copia…' : 'Combinando con tu estantería…');
    let res;
    try { res = await E.Backup.apply(data, mode); }
    catch (e) {
      if (scr && E.stopLoading) E.stopLoading(scr);
      E.toast('No se pudo restaurar la copia: ' + ((e && e.message) || 'error'), { ms: 5200 });
      return null;
    }
    if (scr && E.stopLoading) E.stopLoading(scr);
    if (E.Router && E.Router.cur) { try { E.Router.refresh(); } catch (e) { /* nada */ } }
    E.Backup.showResult(res, data, fileName);
    return res;
  };

  E.Backup.showResult = function (res, data, fileName) {
    const b = res.books, j = res.journal, n = res.notes, s = res.sources;
    function row(label, total, detail) {
      const lab = label.charAt(0).toUpperCase() + label.slice(1);
      return '<div class="bk-row"><span class="bk-num">' + total + '</span><span class="bk-lab"><b>' + lab + '</b>' + (detail ? '<small>' + detail + '</small>' : '') + '</span></div>';
    }
    function det(a, u, la, lu) {
      const p = [];
      if (a) p.push(a + ' ' + la);
      if (u) p.push(u + ' ' + lu);
      return p.join(' · ');
    }
    let rows = '';
    rows += row(plural(b.added + b.updated, 'libro', 'libros'), b.added + b.updated, det(b.added, b.updated, plural(b.added, 'nuevo', 'nuevos'), plural(b.updated, 'actualizado', 'actualizados')));
    rows += row(plural(j.added + j.updated, 'entrada del diario', 'entradas del diario'), j.added + j.updated, det(j.added, j.updated, plural(j.added, 'nueva', 'nuevas'), plural(j.updated, 'actualizada', 'actualizadas')));
    rows += row(plural(n.added + n.updated, 'nota', 'notas'), n.added + n.updated, det(n.added, n.updated, plural(n.added, 'nueva', 'nuevas'), plural(n.updated, 'actualizada', 'actualizadas')));
    if (s.added + s.updated) rows += row(plural(s.added + s.updated, 'fuente', 'fuentes'), s.added + s.updated, det(s.added, s.updated, plural(s.added, 'nueva', 'nuevas'), plural(s.updated, 'actualizada', 'actualizadas')));
    const an = res.annotations || { added: 0, updated: 0, kept: 0 }, co = res.collections || { added: 0, updated: 0 }, tr = res.translations || { added: 0, updated: 0, kept: 0 };
    if (an.added + an.updated + an.kept) rows += row(plural(an.added + an.updated + an.kept, 'anotación', 'anotaciones'), an.added + an.updated + an.kept, det(an.added, an.updated, plural(an.added, 'nueva', 'nuevas'), plural(an.updated, 'actualizada', 'actualizadas')));
    if (co.added + co.updated) rows += row(plural(co.added + co.updated, 'colección', 'colecciones'), co.added + co.updated, det(co.added, co.updated, plural(co.added, 'nueva', 'nuevas'), plural(co.updated, 'actualizada', 'actualizadas')));
    if (tr.added + tr.updated + tr.kept) rows += row(plural(tr.added + tr.updated + tr.kept, 'traducción', 'traducciones'), tr.added + tr.updated + tr.kept, det(tr.added, tr.updated, plural(tr.added, 'nueva', 'nuevas'), plural(tr.updated, 'actualizada', 'actualizadas')));
    rows += '<div class="bk-row bk-row-set"><span class="bk-num">' + E.ic('check') + '</span><span class="bk-lab"><b>Perfil y ajustes</b><small>' + (data && data.profile && data.profile.name ? 'Nombre: ' + E.esc(data.profile.name) + ' · ' : '') + 'lector, librería y OpenRouter restaurados (la clave de OpenRouter no viaja en la copia)</small></span></div>';

    const noFile = b.noFile;
    const note = noFile
      ? '<p class="mt-warn bk-note">' + noFile + ' ' + plural(noFile, 'libro aún no tiene archivo en este móvil', 'libros aún no tienen archivo en este móvil') + '. Aparecen en la estantería como «Sin archivo»; cuando vuelvas a añadir el archivo (mismo nombre y tamaño) se unirá a su ficha con tu progreso, marcador y notas.</p>'
      : '';
    const html = '<div class="sheet-head"><h2 class="serif">' + (res.mode === 'replace' ? 'Copia restaurada' : 'Copia combinada') + '</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div>' +
      '<p class="lead">' + (fileName ? 'Archivo: ' + E.esc(fileName) + '. ' : '') + 'Esto es lo que se ha restaurado:</p>' +
      '<div class="bk-res">' + rows + '</div>' + note +
      '<div class="sheet-actions"><button class="btn btn-primary" id="bkGo">Ver estantería</button></div><div class="sheet-foot"></div>';
    const sh = E.openSheet(html);
    if (!sh) return;
    const go = sh.el.querySelector('#bkGo');
    if (go) go.addEventListener('click', function () { sh.close(); if (E.Router) E.Router.tab('library'); });
    const tot = (b.added + b.updated) + ' ' + plural(b.added + b.updated, 'libro', 'libros') + ', ' + (j.added + j.updated) + ' ' + plural(j.added + j.updated, 'entrada', 'entradas') + ' y ' + (n.added + n.updated) + ' ' + plural(n.added + n.updated, 'nota', 'notas');
    E.toast((res.mode === 'replace' ? 'Copia restaurada: ' : 'Copia combinada: ') + tot, { ms: 6000 });
  };
})();
