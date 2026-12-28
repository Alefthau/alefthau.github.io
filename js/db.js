/* Estante · almacenamiento local (IndexedDB) */
(function () {
  'use strict';
  const E = window.Estante;
  const NAME = 'estante';
  const VERSION = 2;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains('books')) db.createObjectStore('books', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('journal')) db.createObjectStore('journal', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('notes')) db.createObjectStore('notes', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('sources')) db.createObjectStore('sources', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'k' });
        if (!db.objectStoreNames.contains('annotations')) db.createObjectStore('annotations', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('translations')) db.createObjectStore('translations', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('collections')) db.createObjectStore('collections', { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbp;
  }

  function tx(store, mode) {
    return open().then(function (db) {
      return db.transaction(store, mode || 'readonly').objectStore(store);
    });
  }

  function wrap(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  const DB = {
    get: function (store, key) { return tx(store).then(function (s) { return wrap(s.get(key)); }); },
    all: function (store) { return tx(store).then(function (s) { return wrap(s.getAll()); }); },
    put: function (store, val) { return tx(store, 'readwrite').then(function (s) { return wrap(s.put(val)); }); },
    del: function (store, key) { return tx(store, 'readwrite').then(function (s) { return wrap(s.delete(key)); }); },
    clear: function (store) { return tx(store, 'readwrite').then(function (s) { return wrap(s.clear()); }); },
    kvGet: function (k, def) {
      return DB.get('kv', k).then(function (r) { return r ? r.v : def; });
    },
    kvSet: function (k, v) { return DB.put('kv', { k: k, v: v }); }
  };
  E.DB = DB;

  /* ---------- estado en memoria ---------- */
  E.S = {
    books: [],
    journal: [],
    notes: [],
    sources: [],
    annotations: [],
    translations: [],
    collections: [],
    settings: {
      reader: { size: 20, theme: 'sepia', turn: 'flip', font: 'newsreader', margin: 'normal', lh: 'normal', mode: 'paginated' },
      library: { sort: 'recent', filter: 'todo', view: 'grid' },
      profile: { name: 'Clara' },
      openrouter: { model: '', target: 'es', style: 'natural', block: 2400, ctxPrev: 300, ctxNext: 200, retries: 2, glossary: '' }
    },
    ready: false
  };
  const SETTINGS_DEFAULT = JSON.parse(JSON.stringify(E.S.settings));
  E.SETTINGS_DEFAULT = function () { return JSON.parse(JSON.stringify(SETTINGS_DEFAULT)); };

  E.loadAll = function () {
    return Promise.all([DB.all('books'), DB.all('journal'), DB.all('notes'), DB.all('sources'), DB.kvGet('settings', null), DB.all('annotations'), DB.all('translations'), DB.all('collections')]).then(function (r) {
      E.S.books = (r[0] || []).filter(function (b) { return !b.deleted; });
      E.S.journal = r[1] || [];
      E.S.notes = r[2] || [];
      E.S.sources = r[3] || [];
      if (r[4]) E.S.settings = Object.assign({}, SETTINGS_DEFAULT, r[4]);
      // los ajustes nuevos pueden faltar en instalaciones anteriores: se completan con los valores por defecto
      ['reader', 'library', 'profile', 'openrouter'].forEach(function (k) {
        E.S.settings[k] = Object.assign({}, SETTINGS_DEFAULT[k], E.S.settings[k] || {});
      });
      if (E.S.settings.openrouter && E.S.settings.openrouter.apiKey) delete E.S.settings.openrouter.apiKey;
      E.S.annotations = r[5] || [];
      E.S.translations = r[6] || [];
      E.S.collections = r[7] || [];
      // la URL de la portada se crea de nuevo en cada sesión (las de antes ya no existen)
      E.S.books.forEach(function (b) {
        if (b.coverBlob) { try { b._coverUrl = URL.createObjectURL(b.coverBlob); } catch (e) { b._coverUrl = ''; } }
        else b._coverUrl = '';
      });
      E.S.ready = true;
      if (E.Widget) E.Widget.sync();
    });
  };

  E.saveSettings = function () { if (E.Widget) E.Widget.sync(); return DB.kvSet('settings', E.S.settings); };

  E.attachCoverUrl = function (book) {
    // la URL de la portada es de esta sesión: si se guardó en una sesión anterior ya no sirve
    if (book.coverBlob && (!book._coverUrl || !/^blob:/.test(book._coverUrl))) {
      try { book._coverUrl = URL.createObjectURL(book.coverBlob); } catch (e) { book._coverUrl = ''; }
    }
    return book;
  };

  E.putBook = function (book) {
    E.attachCoverUrl(book);
    // en la base de datos no se guarda la URL temporal de la portada
    const rec = Object.assign({}, book);
    delete rec._coverUrl;
    return DB.put('books', rec).then(function () {
      const i = E.S.books.findIndex(function (b) { return b.id === book.id; });
      if (i >= 0) E.S.books[i] = book; else E.S.books.unshift(book);
      if (E.Widget) E.Widget.sync();
      return book;
    });
  };

  E.deleteBook = function (id) {
    return DB.del('books', id).then(function () {
      const i = E.S.books.findIndex(function (b) { return b.id === id; });
      if (i >= 0) E.S.books.splice(i, 1);
      if (E.Widget) E.Widget.sync();
    });
  };

  E.getBook = function (id) {
    return E.S.books.find(function (b) { return b.id === id; }) || null;
  };

  E.saveJournal = function (entry) {
    return DB.put('journal', entry).then(function () {
      const i = E.S.journal.findIndex(function (e) { return e.id === entry.id; });
      if (i >= 0) E.S.journal[i] = entry; else E.S.journal.push(entry);
      if (E.Widget) E.Widget.sync();
      return entry;
    });
  };
  E.removeJournal = function (id) {
    return DB.del('journal', id).then(function () {
      const i = E.S.journal.findIndex(function (e) { return e.id === id; });
      if (i >= 0) E.S.journal.splice(i, 1);
      if (E.Widget) E.Widget.sync();
    });
  };
  E.saveNote = function (note) {
    return DB.put('notes', note).then(function () {
      const i = E.S.notes.findIndex(function (e) { return e.id === note.id; });
      if (i >= 0) E.S.notes[i] = note; else E.S.notes.push(note);
      if (E.Widget) E.Widget.sync();
      return note;
    });
  };
  E.removeNote = function (id) {
    return DB.del('notes', id).then(function () {
      const i = E.S.notes.findIndex(function (e) { return e.id === id; });
      if (i >= 0) E.S.notes.splice(i, 1);
      if (E.Widget) E.Widget.sync();
    });
  };
  E.saveSource = function (src) {
    return DB.put('sources', src).then(function () {
      const i = E.S.sources.findIndex(function (s) { return s.id === src.id; });
      if (i >= 0) E.S.sources[i] = src; else E.S.sources.push(src);
      return src;
    });
  };
  E.removeSource = function (id) {
    return DB.del('sources', id).then(function () {
      const i = E.S.sources.findIndex(function (s) { return s.id === id; });
      if (i >= 0) E.S.sources.splice(i, 1);
    });
  };

  /* ---- v2.0: anotaciones (resaltados, notas y traducciones guardadas) ---- */
  E.saveAnnotation = function (ann) {
    return DB.put('annotations', ann).then(function () {
      const i = E.S.annotations.findIndex(function (a) { return a.id === ann.id; });
      if (i >= 0) E.S.annotations[i] = ann; else E.S.annotations.push(ann);
      return ann;
    });
  };
  E.removeAnnotation = function (id) {
    return DB.del('annotations', id).then(function () {
      const i = E.S.annotations.findIndex(function (a) { return a.id === id; });
      if (i >= 0) E.S.annotations.splice(i, 1);
    });
  };
  E.annotationsOf = function (bookId) {
    return E.S.annotations.filter(function (a) { return a.bookId === bookId; });
  };
  E.removeAnnotationsOfBook = function (bookId) {
    const list = E.annotationsOf(bookId);
    return Promise.all(list.map(function (a) { return E.removeAnnotation(a.id); }));
  };

  /* ---- v2.0: traducciones (trabajos por capítulos y bloques, con segmentos para reanudar) ---- */
  E.saveTranslation = function (tr) {
    return DB.put('translations', tr).then(function () {
      const i = E.S.translations.findIndex(function (t) { return t.id === tr.id; });
      if (i >= 0) E.S.translations[i] = tr; else E.S.translations.push(tr);
      return tr;
    });
  };
  E.removeTranslation = function (id) {
    return DB.del('translations', id).then(function () {
      const i = E.S.translations.findIndex(function (t) { return t.id === id; });
      if (i >= 0) E.S.translations.splice(i, 1);
    });
  };
  E.translationOfBook = function (bookId) {
    return E.S.translations.find(function (t) { return t.bookId === bookId; }) || null;
  };
  E.translationByResult = function (bookId) {
    return E.S.translations.find(function (t) { return t.resultBookId === bookId; }) || null;
  };

  /* ---- v2.0: colecciones (listas del usuario) ---- */
  E.saveCollection = function (col) {
    return DB.put('collections', col).then(function () {
      const i = E.S.collections.findIndex(function (c) { return c.id === col.id; });
      if (i >= 0) E.S.collections[i] = col; else E.S.collections.push(col);
      return col;
    });
  };
  E.removeCollection = function (id) {
    return DB.del('collections', id).then(function () {
      const i = E.S.collections.findIndex(function (c) { return c.id === id; });
      if (i >= 0) E.S.collections.splice(i, 1);
    });
  };
})();
