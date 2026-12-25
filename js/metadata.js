/* Estante · búsqueda de datos en internet (Google Books + Open Library) */
(function () {
  'use strict';
  const E = window.Estante;

  function tokens(s) {
    return E.stripAccents(s || '').replace(/[^a-z0-9ñçü ]+/g, ' ').split(/\s+/).filter(function (w) { return w.length > 2; });
  }

  function score(cand, book) {
    let sc = 0;
    const bt = E.stripAccents(book.title || ''), ct = E.stripAccents(cand.title || '');
    if (bt && ct) {
      if (bt === ct) sc += 60;
      else {
        const a = tokens(book.title), b = tokens(cand.title);
        if (a.length && b.length) {
          let hit = 0;
          a.forEach(function (w) { if (b.indexOf(w) >= 0) hit++; });
          sc += Math.round(hit / Math.max(a.length, b.length) * 45);
        }
        if (ct.indexOf(bt) >= 0 || bt.indexOf(ct) >= 0) sc += 12;
      }
    }
    const ba = E.stripAccents(book.author || '');
    const ca = E.stripAccents((cand.authors || []).join(' '));
    if (ba && ca) {
      const surname = ba.split(/\s+/).pop();
      if (surname && surname.length > 2 && ca.indexOf(surname) >= 0) sc += 28;
      else if (tokens(book.author).some(function (w) { return ca.indexOf(w) >= 0; })) sc += 12;
    }
    if (book.isbn && cand.isbn && String(cand.isbn).replace(/[^0-9xX]/g, '').indexOf(String(book.isbn).replace(/[^0-9xX]/g, '')) >= 0) sc += 40;
    if (cand.synopsis) sc += 4;
    if (cand.coverUrl) sc += 4;
    if (cand.pages) sc += 2;
    return sc;
  }

  async function getJSON(url, ms) {
    const ctl = new AbortController();
    const t = setTimeout(function () { ctl.abort(); }, ms || 9000);
    try {
      const r = await fetch(url, { signal: ctl.signal, headers: { 'Accept': 'application/json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }

  async function google(q) {
    const url = 'https://www.googleapis.com/books/v1/volumes?maxResults=20&printType=books&q=' + encodeURIComponent(q);
    const j = await getJSON(url);
    return (j.items || []).map(function (it) {
      const v = it.volumeInfo || {};
      let isbn = '';
      (v.industryIdentifiers || []).forEach(function (x) { if (x.type === 'ISBN_13') isbn = x.identifier; });
      if (!isbn) (v.industryIdentifiers || []).forEach(function (x) { if (x.type === 'ISBN_10' && !isbn) isbn = x.identifier; });
      let cover = (v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)) || '';
      cover = cover.replace(/^http:/, 'https:').replace(/&edge=curl/, '');
      return {
        source: 'Google Books', sourceKey: 'google',
        title: v.title || '', subtitle: v.subtitle || '',
        authors: v.authors || [], publisher: v.publisher || '',
        year: (v.publishedDate || '').slice(0, 4), pages: v.pageCount || 0,
        isbn: isbn, language: v.language || '', synopsis: v.description || '',
        genre: (v.categories || [])[0] || '', coverUrl: cover, key: it.id
      };
    });
  }

  async function openlibrary(q) {
    const url = 'https://openlibrary.org/search.json?limit=20&fields=key,title,author_name,first_publish_year,publisher,isbn,cover_i,number_of_pages_median,language,subject,first_sentence&q=' + encodeURIComponent(q);
    const j = await getJSON(url);
    return (j.docs || []).map(function (d) {
      let syn = '';
      if (Array.isArray(d.first_sentence)) syn = d.first_sentence[0] || '';
      else if (typeof d.first_sentence === 'string') syn = d.first_sentence;
      return {
        source: 'Open Library', sourceKey: 'openlibrary',
        title: d.title || '', subtitle: '',
        authors: d.author_name || [], publisher: (d.publisher && d.publisher[0]) || '',
        year: d.first_publish_year ? String(d.first_publish_year) : '', pages: d.number_of_pages_median || 0,
        isbn: (d.isbn && d.isbn[0]) || '', language: (d.language && d.language[0]) || '', synopsis: syn,
        genre: (d.subject && d.subject[0]) || '', coverUrl: d.cover_i ? 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-M.jpg' : '',
        coverLarge: d.cover_i ? 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-L.jpg' : '', key: d.key
      };
    });
  }

  async function coverBlob(url) {
    if (!url) return null;
    try {
      const ctl = new AbortController();
      const t = setTimeout(function () { ctl.abort(); }, 12000);
      const r = await fetch(url, { signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) return null;
      const b = await r.blob();
      if (!b.size || !/^image\//.test(b.type || '')) return null;
      return b;
    } catch (e) { return null; }
  }

  async function workDescription(cand) {
    if (!cand || cand.sourceKey !== 'openlibrary' || !cand.key) return '';
    try {
      const j = await getJSON('https://openlibrary.org' + cand.key + '.json', 8000);
      const d = j.description;
      if (!d) return '';
      return typeof d === 'string' ? d : (d.value || '');
    } catch (e) { return ''; }
  }

  E.Metadata = {
    search: async function (query, book) {
      const q = String(query || '').trim();
      if (!q) throw new Error('Escribe un título o autor para buscar.');
      const out = { results: [], failed: [] };
      const jobs = [google(q), openlibrary(q)];
      const names = ['Google Books', 'Open Library'];
      const settled = await Promise.allSettled(jobs);
      settled.forEach(function (s, i) {
        if (s.status === 'fulfilled') out.results = out.results.concat(s.value);
        else out.failed.push(names[i]);
      });
      if (!settled.some(function (s) { return s.status === 'fulfilled'; })) {
        throw new Error('No hay conexión con los servicios de datos (Google Books y Open Library). Comprueba tu internet e inténtalo de nuevo.');
      }
      // deduplicar por título+autor
      const seen = {};
      out.results = out.results.filter(function (c) {
        const k = E.stripAccents(c.title + '|' + (c.authors || []).join(','));
        if (seen[k]) return false;
        seen[k] = 1;
        return true;
      });
      out.results.forEach(function (c) { c.score = score(c, book || {}); });
      out.results.sort(function (a, b) { return b.score - a.score; });
      out.results = out.results.slice(0, 14);
      return out;
    },
    coverBlob: coverBlob,
    workDescription: workDescription
  };
})();
