/* Estante · widget de la pantalla de inicio: instantánea de libros en curso y últimas notas */
(function () {
  'use strict';
  const E = window.Estante;
  const MAX_BOOKS = 4;
  const MAX_NOTES = 2;
  const COVER_W = 150;
  let timer = null;
  let busy = false;
  let again = false;

  function hasWidget() {
    return !!(window.EstanteAndroid && typeof window.EstanteAndroid.updateWidget === 'function');
  }

  function loadImg(url) {
    return new Promise(function (resolve, reject) {
      const im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { reject(new Error('img')); };
      im.src = url;
    });
  }

  /* Portada pequeña en JPEG (dataURL) para que el widget nativo la pinte sin cargar el archivo del libro. */
  async function coverDataURL(book) {
    const blob = book.coverBlob;
    if (!blob || !blob.size) return '';
    const url = URL.createObjectURL(blob);
    try {
      const img = await loadImg(url);
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      if (!iw || !ih) return '';
      const w = COVER_W, h = Math.max(1, Math.round(w * ih / iw));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#E7DAC6'; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const data = c.toDataURL('image/jpeg', 0.72);
      return data && data.length <= 120000 ? data : '';
    } catch (e) { return ''; }
  }

  function shortDate(ts) {
    if (!ts) return '';
    try {
      const d = new Date(ts);
      return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
    } catch (e) { return E.isoDate(new Date(ts)); }
  }

  function widgetBooks() {
    const all = (E.S.books || []).filter(function (b) { return b && !b.deleted; });
    const reading = all.filter(function (b) { return b.status === 'leyendo' && b.progress; });
    reading.sort(function (a, b) { return ((b.progress && b.progress.updatedAt) || b.lastReadAt || 0) - ((a.progress && a.progress.updatedAt) || a.lastReadAt || 0); });
    if (reading.length >= MAX_BOOKS) return reading.slice(0, MAX_BOOKS);
    // si hay pocos «Leyendo», se completan con los últimos libros abiertos que tengan progreso
    const extra = all.filter(function (b) { return b.progress && reading.indexOf(b) < 0 && b.status !== 'leido'; });
    extra.sort(function (a, b) { return ((b.progress && b.progress.updatedAt) || b.lastReadAt || 0) - ((a.progress && a.progress.updatedAt) || a.lastReadAt || 0); });
    return reading.concat(extra).slice(0, MAX_BOOKS);
  }

  function widgetNotes() {
    const notes = (E.S.notes || []).filter(function (n) { return n && (n.html || n.title); });
    notes.sort(function (a, b) { return ((b.updatedAt || b.createdAt) || 0) - ((a.updatedAt || a.createdAt) || 0); });
    return notes.slice(0, MAX_NOTES).map(function (n) {
      const text = E.htmlToText(n.html || '').replace(/\s+/g, ' ').trim();
      return {
        id: n.id || '',
        title: (n.title || 'Nota').trim(),
        text: text.length > 150 ? text.slice(0, 150).replace(/\s+\S*$/, '') + '…' : text,
        date: shortDate(n.updatedAt || n.createdAt)
      };
    });
  }

  async function snapshot() {
    const list = widgetBooks();
    const books = [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const p = b.progress || {};
      const pct = Math.max(0, Math.min(100, Math.round(p.percent || 0)));
      books.push({
        id: b.id, title: b.title || 'Sin título', author: b.author || '',
        rating: Math.max(0, Math.min(5, Math.round(b.rating || 0))),
        percent: pct, page: p.page || 1, total: p.total || 0,
        cover: await coverDataURL(b)
      });
    }
    return { v: 1, updatedAt: Date.now(), books: books, notes: widgetNotes() };
  }

  async function pushNow() {
    if (!hasWidget()) return false;
    if (busy) { again = true; return false; }
    busy = true;
    try {
      const snap = await snapshot();
      E.Widget.last = snap;
      try { window.EstanteAndroid.updateWidget(JSON.stringify(snap)); return true; }
      catch (e) { return false; }
    } finally {
      busy = false;
      if (again) { again = false; schedule(200); }
    }
  }

  function schedule(ms) {
    if (!hasWidget()) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { timer = null; pushNow(); }, ms == null ? 900 : ms);
  }

  E.Widget = {
    last: null,
    available: hasWidget,
    snapshot: snapshot,
    /* Pide una actualización diferida (agrupa varios cambios seguidos). */
    sync: function () { schedule(); },
    /* Empuja ya (al salir a segundo plano o al abrir la app). */
    flush: function () {
      if (timer) { clearTimeout(timer); timer = null; }
      return pushNow();
    },
    open: function (kind, id) {
      if (kind === 'notes') { if (E.Router) E.Router.tab('notes'); return; }
      if (kind === 'book' && id) { if (E.openReader) E.openReader(id); return; }
    }
  };

  // la app Android puede pedir abrir un libro o las notas desde el widget
  window.__estanteOpen = function (kind, id) { E.Widget.open(kind, id); };
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') E.Widget.flush();
    else if (document.visibilityState === 'visible') schedule(400);
  });
  window.addEventListener('pagehide', function () { E.Widget.flush(); });
})();
