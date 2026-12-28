/* Estante · Catálogos OPDS (v2.0): OPDS 1.2 (Atom) y OPDS 2.0 (JSON) */
(function () {
  'use strict';
  const E = window.Estante;
  const BOOK_MIME = {
    'application/epub+zip': 'epub', 'application/pdf': 'pdf', 'application/x-mobipocket-ebook': 'mobi',
    'application/vnd.amazon.ebook': 'azw3', 'application/x-mobipocket': 'mobi', 'application/fb2+xml': 'fb2', 'application/x-fictionbook+xml': 'fb2',
    'application/vnd.comicbook+zip': 'cbz', 'application/x-cbr': 'cbr', 'text/plain': 'txt', 'text/markdown': 'md', 'application/rtf': 'rtf', 'text/rtf': 'rtf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/msword': 'doc'
  };
  function opdsErr(code, message) { const e = new Error(message); e.code = code; return e; }
  function absUrl(href, base) { if (!href) return ''; try { return new URL(String(href).trim(), base).href; } catch (e) { return ''; } }
  function isAtomType(t) { return /application\/atom\+xml|application\/opds\+json|opds-catalog|application\/xml|text\/xml/i.test(t || ''); }
  function isBookType(t) { t = String(t || '').split(';')[0].trim().toLowerCase(); return !!BOOK_MIME[t] || /epub|pdf|mobipocket|fb2|comicbook|markdown|rtf|msword|wordprocessingml/.test(t); }
  function extFor(url, type) {
    const clean = String(url || '').split('?')[0].split('#')[0];
    const m = clean.match(/\.([a-z0-9]{2,5})$/i);
    if (m && E.ACCEPT_EXT.indexOf(m[1].toLowerCase()) >= 0) return m[1].toLowerCase();
    const t = String(type || '').split(';')[0].trim().toLowerCase();
    return BOOK_MIME[t] || '';
  }
  E.OPDS = {
    isBookType: isBookType,
    extFor: extFor,
    /* Descarga el texto de una URL: en el APK por el puente nativo (sin CORS); en la web con fetch. */
    fetchText: async function (url) {
      if (window.EstanteAndroid && typeof window.EstanteAndroid.netOpen === 'function') {
        let res;
        try { res = await E.netGet(url); }
        catch (e) {
          const st = e && e.status;
          if (st === 401 || st === 403) throw opdsErr(String(st), 'El catálogo pide usuario y contraseña o no permite el acceso (' + st + ').');
          if (st) throw opdsErr(String(st), 'El servidor respondió ' + st + ' al pedir el catálogo.');
          throw opdsErr('network', 'No se pudo conectar con el catálogo: ' + ((e && e.message) || 'sin conexión') + '.');
        }
        return { text: new TextDecoder('utf-8').decode(res.bytes || new Uint8Array()), type: (res && res.type) || '', url: url, status: (res && res.status) || 200 };
      }
      let r;
      try {
        r = await fetch(url, { credentials: 'omit', redirect: 'follow', cache: 'no-store', headers: { 'Accept': 'application/atom+xml, application/opds+json, application/xml, application/json, */*' } });
      } catch (e) {
        throw opdsErr('cors', 'No se pudo leer el catálogo. Puede que el servidor no permita leerlo desde otro origen (CORS): en la app Android se lee por el puente nativo; en la web el catálogo tiene que permitir CORS.');
      }
      if (r.status === 401 || r.status === 403) throw opdsErr(String(r.status), 'El catálogo pide usuario y contraseña o no permite el acceso (' + r.status + ').');
      if (!r.ok) throw opdsErr(String(r.status), 'El servidor respondió ' + r.status + ' al pedir el catálogo.');
      return { text: await r.text(), type: (r.headers.get('content-type') || ''), url: r.url || url, status: r.status };
    },

    /* Lee un feed (Atom o JSON) y lo deja en una forma común:
       { title, subtitle, kind, entries:[{id,title,author,summary,nav:[{href,type,title}],acq:[{href,type,title,length}],image,thumb}], next, prev, first, last, start, search } */
    parse: function (text, url, contentType) {
      const t = String(text || '').replace(/^\uFEFF/, '').trim();
      const ct = String(contentType || '').toLowerCase();
      if (t.charAt(0) === '{' || ct.indexOf('json') >= 0) {
        let j;
        try { j = JSON.parse(t); } catch (e) { throw opdsErr('parse', 'El catálogo no es un JSON válido.'); }
        return this.parse2(j, url);
      }
      if (/<(\w+:)?feed[\s>]/.test(t) || /<(\w+:)?entry[\s>]/.test(t)) return this.parse1(t, url);
      throw opdsErr('parse', 'La dirección no parece un catálogo OPDS (ni Atom/OPDS 1.2 ni OPDS 2.0 JSON).');
    },
    parse1: function (text, url) {
      let doc;
      try { doc = new DOMParser().parseFromString(text, 'application/xml'); } catch (e) { doc = null; }
      if (!doc || doc.getElementsByTagName('parsererror').length) throw opdsErr('parse', 'El catálogo Atom no está bien formado.');
      const feed = doc.documentElement;
      const ln = function (el) { return (el.localName || el.nodeName.split(':').pop() || '').toLowerCase(); };
      const kids = function (el, name) { return Array.prototype.slice.call(el.children || []).filter(function (c) { return ln(c) === name; }); };
      const kid = function (el, name) { return kids(el, name)[0] || null; };
      const txt = function (el) { return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
      const linksOf = function (el, base) {
        return kids(el, 'link').map(function (l) {
          return { rel: (l.getAttribute('rel') || '').trim(), type: (l.getAttribute('type') || '').trim(), title: (l.getAttribute('title') || '').trim(), href: absUrl(l.getAttribute('href'), base), length: parseInt(l.getAttribute('length') || '', 10) || 0 };
        }).filter(function (l) { return l.href; });
      };
      const out = { kind: 'navigation', title: txt(kid(feed, 'title')) || 'Catálogo', subtitle: txt(kid(feed, 'subtitle')), id: txt(kid(feed, 'id')), entries: [], next: '', prev: '', first: '', last: '', start: '', search: null };
      const flinks = linksOf(feed, url);
      flinks.forEach(function (l) {
        if (l.rel === 'next') out.next = l.href;
        else if (l.rel === 'previous' || l.rel === 'prev') out.prev = l.href;
        else if (l.rel === 'first') out.first = l.href;
        else if (l.rel === 'last') out.last = l.href;
        else if (l.rel === 'start') out.start = l.href;
        else if (l.rel === 'search' && !out.search) out.search = { href: l.href, type: l.type };
      });
      kids(feed, 'entry').forEach(function (en) {
        const links = linksOf(en, url);
        const e = { id: txt(kid(en, 'id')), title: txt(kid(en, 'title')) || 'Sin título', author: txt(kid(en, 'author') ? kid(kid(en, 'author'), 'name') : null), summary: '', updated: txt(kid(en, 'updated')), nav: [], acq: [], image: '', thumb: '' };
        const sum = kid(en, 'summary') || kid(en, 'content');
        if (sum) e.summary = txt(sum).slice(0, 400);
        links.forEach(function (l) {
          if (l.rel === 'http://opds-spec.org/image/thumbnail' || l.rel === 'http://opds-spec.org/thumbnail') { e.thumb = l.href; return; }
          if (l.rel === 'http://opds-spec.org/image' || l.rel === 'http://opds-spec.org/cover') { e.image = l.href; return; }
          if (l.rel.indexOf('http://opds-spec.org/acquisition') === 0 || l.rel.indexOf('acquisition') === 0 || (isBookType(l.type) && l.rel !== 'alternate' && l.rel !== 'self')) { e.acq.push(l); return; }
          if (l.rel === 'subsection' || l.rel === 'http://opds-spec.org/sort/popular' || isAtomType(l.type) && l.rel !== 'self' && l.rel !== 'search') { e.nav.push(l); return; }
        });
        if (!e.acq.length && !e.nav.length) { if (isAtomType(e.id)) e.nav.push({ href: e.id, type: 'application/atom+xml;profile=opds-catalog', title: '' }); }
        if (!e.acq.length && !e.nav.length) return; // entradas sin enlaces útiles (por ejemplo, solo «alternate» HTML)
        out.entries.push(e);
      });
      out.kind = out.entries.some(function (e) { return e.acq.length; }) ? (out.entries.some(function (e) { return e.nav.length; }) ? 'mixed' : 'acquisition') : 'navigation';
      return out;
    },
    parse2: function (j, url) {
      const out = { kind: 'navigation', title: (j.metadata && j.metadata.title) || 'Catálogo', subtitle: (j.metadata && j.metadata.subtitle) || '', id: j.metadata && j.metadata.identifier || '', entries: [], next: '', prev: '', first: '', last: '', start: '', search: null };
      const linkList = function (arr, base) {
        return (arr || []).map(function (l) {
          let href = String(l.href || '');
          if (l.templated) {
            // plantilla RFC 6570: se resuelve la parte fija contra la URL del catálogo y se deja la variable
            const cut = href.search(/\{/);
            if (cut >= 0 && !/^https?:/i.test(href)) href = absUrl(href.slice(0, cut), base) + href.slice(cut);
          } else href = absUrl(href, base);
          return { rel: l.rel || '', type: l.type || '', title: l.title || '', href: href, length: l.properties && l.properties.length || 0 };
        }).filter(function (l) { return l.href; });
      };
      const flinks = linkList(j.links, url);
      flinks.forEach(function (l) {
        if (l.rel === 'next') out.next = l.href;
        else if (l.rel === 'previous' || l.rel === 'prev') out.prev = l.href;
        else if (l.rel === 'first') out.first = l.href;
        else if (l.rel === 'last') out.last = l.href;
        else if (l.rel === 'start') out.start = l.href;
        else if (l.rel === 'search' && !out.search) out.search = { href: l.href, type: l.type || 'application/opds+json' };
      });
      const navItem = function (n, base) {
        return { id: absUrl(n.href, base), title: n.title || 'Sin título', author: '', summary: '', nav: [{ href: absUrl(n.href, base), type: n.type || 'application/atom+xml;profile=opds-catalog', title: n.title || '' }], acq: [], image: '', thumb: '' };
      };
      const pubItem = function (p, base) {
        const md = p.metadata || {};
        const links = linkList(p.links, base);
        const e = { id: md.identifier || '', title: md.title || 'Sin título', author: (md.author && (md.author.name || (md.author[0] && md.author[0].name))) || (Array.isArray(md.author) ? md.author.map(function (a) { return a.name || ''; }).join(', ') : ''), summary: md.description || '', nav: [], acq: [], image: '', thumb: '' };
        const alt = [];
        links.forEach(function (l) {
          if (/\/image\/thumbnail$|thumbnail/.test(l.rel)) { e.thumb = l.href; return; }
          if (/\/image$|^cover$|\/cover$/.test(l.rel)) { e.image = l.href; return; }
          if (/acquisition/.test(l.rel)) { e.acq.push(l); return; }
          if (isBookType(l.type)) { if (l.rel === 'self' || l.rel === 'alternate' || !l.rel) alt.push(l); else e.acq.push(l); return; }
          if (isAtomType(l.type)) e.nav.push(l);
        });
        if (!e.acq.length && alt.length) e.acq = alt;   // catálogos 2.0 sin rel de adquisición: se usa el enlace propio del libro
        (p.images || []).forEach(function (im) { const h = absUrl(im.href, base); if (h) { if (im.rel === 'thumbnail' || !e.thumb) e.thumb = h; if (!e.image) e.image = h; } });
        return e;
      };
      (j.navigation || []).forEach(function (n) { out.entries.push(navItem(n, url)); });
      (j.groups || []).forEach(function (g) {
        (g.navigation || []).forEach(function (n) { out.entries.push(navItem(n, url)); });
        (g.publications || []).forEach(function (p) { out.entries.push(pubItem(p, url)); });
      });
      (j.publications || []).forEach(function (p) { out.entries.push(pubItem(p, url)); });
      out.kind = out.entries.some(function (e) { return e.acq.length; }) ? (out.entries.some(function (e) { return e.nav.length; }) ? 'mixed' : 'acquisition') : 'navigation';
      return out;
    },
    fetchFeed: async function (url) {
      const r = await this.fetchText(url);
      const f = this.parse(r.text, r.url || url, r.type);
      f.url = r.url || url;
      return f;
    },
    /* Plantilla de búsqueda: {searchTerms}. Primero el enlace «search» del feed (plantilla directa u OpenSearch),
       y si no, las convenciones habituales de los catálogos OPDS (search.opds/?query=). */
    searchTemplate: async function (feed, feedUrl) {
      if (feed.search && feed.search.href) {
        const norm = String(feed.search.href).replace(/\{\?([^}]+)\}/g, function (m, v) { return '?' + v + '={searchTerms}'; });
        if (/\{searchTerms\}|\{query\}|\{q\}/.test(norm)) return norm.replace(/\{query\}|\{q\}/g, '{searchTerms}');
        try {
          const r = await this.fetchText(feed.search.href);
          const doc = new DOMParser().parseFromString(r.text, 'application/xml');
          const urls = Array.prototype.slice.call(doc.getElementsByTagName('Url'));
          for (let i = 0; i < urls.length; i++) {
            const tpl = urls[i].getAttribute('template') || '';
            const type = urls[i].getAttribute('type') || '';
            if (tpl && /\{searchTerms\}/.test(tpl) && (/atom|opds|xml|json/i.test(type) || !type)) return tpl;
          }
          // una plantilla sin {searchTerms} no sirve
        } catch (e) { /* la descripción OpenSearch no está: se prueban las convenciones */ }
      }
      // Convenciones habituales: search.opds/?query=, search/?query=, opds/search?query=
      // Se prueban tanto la carpeta del catálogo como la carpeta hermana cuando la URL acaba en «algo.opds/»
      // (p. ej. Project Gutenberg: https://www.gutenberg.org/ebooks.opds/ → https://www.gutenberg.org/ebooks/search.opds/?query=)
      const clean = String(feedUrl || '').split('?')[0].split('#')[0];
      const noSlash = clean.replace(/\/+$/, '');
      const dir = noSlash.replace(/[^\/]*$/, '');
      const leaf = noSlash.slice(dir.length).replace(/\.(opds|atom|xml|json)$/i, '');
      const bases = [/\/$/.test(clean) ? clean : dir];
      if (leaf && bases.indexOf(dir + leaf + '/') < 0) bases.push(dir + leaf + '/');
      const cands = [];
      bases.forEach(function (b) {
        ['search.opds/?query={searchTerms}', 'search/?query={searchTerms}', 'opds/search?query={searchTerms}'].forEach(function (x) {
          if (cands.indexOf(b + x) < 0) cands.push(b + x);
        });
      });
      for (let i = 0; i < cands.length; i++) {
        try {
          const test = cands[i].replace('{searchTerms}', 'alice');
          const f = await this.fetchFeed(test);
          if (f && f.entries && f.entries.length) return cands[i];
        } catch (e) { /* siguiente candidata */ }
      }
      return null;
    },
    searchUrl: function (template, query) {
      return template.replace(/\{searchTerms\}/g, encodeURIComponent(query));
    }
  };
})();
