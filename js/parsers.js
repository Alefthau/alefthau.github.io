/* Estante · lectura de formatos: EPUB, PDF, CBZ/CBR, DOCX, DOC, MOBI (sin DRM) y FB2 */
(function () {
  'use strict';
  const E = window.Estante;

  /* ---------- utilidades XML / HTML ---------- */
  function parseXml(str) {
    return new DOMParser().parseFromString(str, 'application/xml');
  }
  function parseHtml(str) {
    return new DOMParser().parseFromString(str, 'text/html');
  }
  function allByLocal(root, name) {
    const out = [];
    const list = root.getElementsByTagName('*');
    for (let i = 0; i < list.length; i++) {
      if (list[i].localName && list[i].localName.toLowerCase() === name) out.push(list[i]);
    }
    return out;
  }
  function childByLocal(root, name) {
    for (let i = 0; i < root.children.length; i++) {
      if (root.children[i].localName.toLowerCase() === name) return root.children[i];
    }
    return null;
  }
  function textOf(el) { return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
  function latin1(buf, off, len) {
    const u8 = buf instanceof Uint8Array ? buf.subarray(off, off + len) : new Uint8Array(buf, off, len);
    return new TextDecoder('latin1').decode(u8);
  }
  function decodeBytes(bytes, encoding) {
    try { return new TextDecoder(encoding === 65001 ? 'utf-8' : 'windows-1252').decode(bytes); }
    catch (e) { return new TextDecoder('utf-8').decode(bytes); }
  }
  function blobToDataURL(blob) {
    return new Promise(function (resolve) {
      const fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { resolve(''); };
      fr.readAsDataURL(blob);
    });
  }
  function resolvePath(base, href) {
    href = href.split('#')[0];
    try { href = decodeURIComponent(href); } catch (e) { /* dejar tal cual */ }
    if (href.charAt(0) === '/') return href.slice(1);
    const parts = (base + href).split('/');
    const out = [];
    parts.forEach(function (p) {
      if (p === '..') out.pop();
      else if (p !== '.' && p !== '') out.push(p);
    });
    return out.join('/');
  }
  function dirname(p) { const i = p.lastIndexOf('/'); return i >= 0 ? p.slice(0, i + 1) : ''; }

  const BLOCK = /^(p|div|section|article|h[1-6]|ul|ol|li|blockquote|table|figure|figcaption|pre|hr|header|footer|aside|main|nav)$/;
  const DROP = /^(script|style|link|meta|title|head|iframe|object|embed|video|audio|canvas|form|input|button|select|textarea|noscript|svg|math)$/;

  /* Limpia un nodo del libro: quita scripts y estilos, deja HTML semántico seguro.
     opts.resolveImg(src, el) -> Promise<string|null> (data URL) */
  async function cleanNode(node, opts) {
    opts = opts || {};
    const out = document.createElement('div');
    async function walk(src, dest) {
      const kids = Array.prototype.slice.call(src.childNodes);
      for (const k of kids) {
        if (k.nodeType === 3) {
          dest.appendChild(document.createTextNode(k.nodeValue.replace(/\s+/g, ' ')));
          continue;
        }
        if (k.nodeType !== 1) continue;
        const tag = k.tagName.toLowerCase();
        if (DROP.test(tag)) continue;
        if (tag === 'br') { dest.appendChild(document.createElement('br')); continue; }
        if (tag === 'img' || tag === 'image') {
          const src = k.getAttribute('src') || k.getAttribute('xlink:href') || k.getAttribute('href') || '';
          if (opts.resolveImg && src) {
            const data = await opts.resolveImg(src, k);
            if (data) {
              const img = document.createElement('img');
              img.src = data;
              img.alt = k.getAttribute('alt') || '';
              dest.appendChild(img);
            }
          }
          continue;
        }
        if (tag === 'hr') { dest.appendChild(document.createElement('hr')); continue; }
        if (tag === 'a') { await walk(k, dest); continue; } // enlaces internos: solo el texto
        if (/^(span|font|center|small|big|tt|code|kbd|var|cite|dfn|abbr|q|time|mark|ins|del|s|strike|u|b|strong|i|em|sup|sub)$/.test(tag)) {
          const map = { b: 'strong', i: 'em', strike: 's', font: 'span', center: 'div', tt: 'span', code: 'span', small: 'span', big: 'span', cite: 'em', dfn: 'em', q: 'span', time: 'span', mark: 'span', ins: 'span', del: 's', abbr: 'span', var: 'em', kbd: 'span' };
          const t = map[tag] || tag;
          const el = document.createElement(t);
          if (t === 'span') {
            await walk(k, el);
            if (!el.textContent.trim() && !el.querySelector('img')) continue;
            dest.appendChild(el);
          } else if (t === 'div') {
            await walk(k, el);
            dest.appendChild(el);
          } else {
            await walk(k, el);
            if (el.childNodes.length) dest.appendChild(el);
          }
          continue;
        }
        if (BLOCK.test(tag)) {
          let t = tag;
          if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'header' || tag === 'footer' || tag === 'aside' || tag === 'nav') {
            // un div con solo texto o elementos en línea se convierte en párrafo
            const hasBlock = Array.prototype.slice.call(k.children).some(function (c) { return BLOCK.test(c.tagName.toLowerCase()); });
            t = hasBlock ? 'div' : 'p';
          }
          const el = document.createElement(t);
          await walk(k, el);
          if (t === 'p' || t === 'li' || t === 'blockquote' || t === 'figcaption') {
            if (!el.textContent.trim() && !el.querySelector('img')) continue;
          }
          dest.appendChild(el);
          continue;
        }
        await walk(k, dest);
      }
    }
    await walk(node, out);
    return out;
  }

  function tidyBlocks(html) {
    // envuelve nodos sueltos en párrafos y normaliza párrafos vacíos
    const d = document.createElement('div');
    d.innerHTML = html;
    const out = document.createElement('div');
    let inline = null;
    Array.prototype.slice.call(d.childNodes).forEach(function (n) {
      if (n.nodeType === 1 && BLOCK.test(n.tagName.toLowerCase())) {
        if (inline) { out.appendChild(inline); inline = null; }
        out.appendChild(n);
      } else if (n.nodeType === 3 && !n.nodeValue.trim()) {
        return;
      } else {
        if (!inline) inline = document.createElement('p');
        inline.appendChild(n);
      }
    });
    if (inline) out.appendChild(inline);
    out.querySelectorAll('p, div, li').forEach(function (p) {
      if (!p.textContent.trim() && !p.querySelector('img')) p.remove();
    });
    return out.innerHTML;
  }

  function addDropcap(html) {
    const d = document.createElement('div');
    d.innerHTML = html;
    const first = d.querySelector('p');
    if (!first) return html;
    const walker = document.createTreeWalker(first, NodeFilter.SHOW_TEXT);
    const tn = walker.nextNode();
    if (!tn) return html;
    const m = /^([¿¡"«“]?)([A-Za-zÁÉÍÓÚÜÑáéíóúüñ])/.exec(tn.nodeValue);
    if (!m) return html;
    const span = document.createElement('span');
    span.className = 'dropcap';
    span.textContent = m[2];
    const before = m[1] || '';
    tn.nodeValue = before + tn.nodeValue.slice(m[0].length);
    const range = document.createRange();
    range.setStart(tn, before.length);
    range.setEnd(tn, before.length);
    range.insertNode(span);
    first.classList.add('first');
    return d.innerHTML;
  }

  /* Quita el título de capítulo que ya pinta el lector (kicker / h1 repetido) */
  function stripLead(html, kicker, title) {
    try {
      const d = document.createElement('div');
      d.innerHTML = html;
      const norm = function (x) { return (x || '').replace(/\s+/g, ' ').trim().toLowerCase(); };
      const k = norm(kicker), t = norm(title);
      let box = d;
      while (box.children.length === 1 && /^(DIV|SECTION|ARTICLE)$/.test(box.firstElementChild.tagName) && !box.firstElementChild.className && !box.firstElementChild.id) box = box.firstElementChild;
      let guard = 0;
      while (box.firstElementChild && guard++ < 5) {
        const el = box.firstElementChild;
        const tx = norm(el.textContent);
        const isHead = /^H[1-4]$/.test(el.tagName) || el.classList.contains('kicker') || el.classList.contains('chapter-title');
        const isShortP = el.tagName === 'P' && tx.length < 60 && (tx === k || tx === t || /^(cap[ií]tulo|chapter|parte)\b/i.test(tx));
        if ((isHead && (tx === t || tx === k || !tx)) || isShortP) el.remove(); else break;
      }
      return d.innerHTML;
    } catch (e) { return html; }
  }

  function firstHeading(doc) {
    const hs = doc.querySelectorAll('h1,h2,h3,h4');
    for (let i = 0; i < hs.length; i++) {
      const t = textOf(hs[i]);
      if (t) return t;
    }
    return '';
  }
  function norm(s) { return E.stripAccents(s || '').replace(/[^a-z0-9]+/g, ' ').trim(); }

  /* ---------- EPUB ---------- */
  async function parseEPUB(buf, peek) {
    if (!window.JSZip) throw new Error('No se pudo cargar el lector de EPUB.');
    const zip = await JSZip.loadAsync(buf);
    const container = zip.file('META-INF/container.xml');
    if (!container) throw new Error('El EPUB no tiene META-INF/container.xml');
    const cxml = parseXml(await container.async('string'));
    const rf = cxml.getElementsByTagName('rootfile')[0];
    const opfPath = rf && rf.getAttribute('full-path');
    if (!opfPath) throw new Error('No se encontró el paquete del EPUB');
    const opfDir = dirname(opfPath);
    const opfFile = zip.file(opfPath);
    if (!opfFile) throw new Error('No se encontró el paquete del EPUB');
    const opf = parseXml(await opfFile.async('string'));
    const metadata = childByLocal(opf.documentElement, 'metadata') || opf.documentElement;
    const title = textOf(allByLocal(metadata, 'title')[0]);
    const creators = allByLocal(metadata, 'creator').map(textOf).filter(Boolean);
    const publisher = textOf(allByLocal(metadata, 'publisher')[0]);
    const dateRaw = textOf(allByLocal(metadata, 'date')[0]);
    const year = (/(\d{4})/.exec(dateRaw) || [])[1] || '';
    const language = textOf(allByLocal(metadata, 'language')[0]).split(/[-,]/)[0];
    const descEl = allByLocal(metadata, 'description')[0];
    const synopsis = descEl ? textOf(descEl) : '';
    const subjects = allByLocal(metadata, 'subject').map(textOf).filter(Boolean);
    const ids = allByLocal(metadata, 'identifier').map(textOf);
    let isbn = '';
    ids.forEach(function (id) {
      const digits = id.replace(/[^0-9Xx]/g, '');
      if (!isbn && (digits.length === 13 || digits.length === 10)) isbn = digits;
    });

    const manifest = {};
    const items = allByLocal(opf, 'item');
    items.forEach(function (it) {
      manifest[it.getAttribute('id')] = {
        id: it.getAttribute('id'),
        href: resolvePath(opfDir, it.getAttribute('href') || ''),
        type: it.getAttribute('media-type') || '',
        props: it.getAttribute('properties') || ''
      };
    });

    // portada
    let coverItem = null;
    allByLocal(opf, 'meta').forEach(function (m) {
      if (m.getAttribute('name') === 'cover' && !coverItem) coverItem = manifest[m.getAttribute('content')];
    });
    if (!coverItem) {
      Object.keys(manifest).forEach(function (k) {
        const it = manifest[k];
        if (!coverItem && /cover-image/.test(it.props)) coverItem = it;
      });
    }
    if (!coverItem) {
      Object.keys(manifest).forEach(function (k) {
        const it = manifest[k];
        if (!coverItem && /^image\//.test(it.type) && /cover/i.test(it.href)) coverItem = it;
      });
    }
    let coverBlob = null, coverType = '';
    if (coverItem) {
      const f = zip.file(coverItem.href);
      if (f) {
        const bytes = await f.async('uint8array');
        coverType = coverItem.type || 'image/jpeg';
        coverBlob = new Blob([bytes], { type: coverType });
      }
    }
    // Lectura ligera: sólo metadatos y portada (el texto se leerá al abrir el libro)
    if (peek) return {
      format: 'epub',
      meta: { title: title || '', author: creators[0] || '', authors: creators, publisher: publisher, year: year, isbn: isbn, language: language, synopsis: synopsis, genre: subjects[0] || '' },
      coverBlob: coverBlob, content: null
    };

    // índice (nav o ncx)
    const tocMap = {};
    async function readNav() {
      let navItem = null;
      Object.keys(manifest).forEach(function (k) {
        const it = manifest[k];
        if (!navItem && /nav/.test(it.props) && /html/.test(it.type)) navItem = it;
      });
      if (navItem) {
        const f = zip.file(navItem.href);
        if (f) {
          const doc = parseHtml(await f.async('string'));
          const navs = doc.querySelectorAll('nav');
          let toc = null;
          navs.forEach(function (n) { if (!toc && /toc/i.test(n.getAttribute('epub:type') || n.getAttribute('type') || '')) toc = n; });
          if (!toc && navs.length) toc = navs[0];
          if (toc) {
            toc.querySelectorAll('a[href]').forEach(function (a) {
              const p = resolvePath(dirname(navItem.href), a.getAttribute('href'));
              const label = textOf(a);
              if (label && !tocMap[p]) tocMap[p] = label;
            });
          }
        }
      }
      if (Object.keys(tocMap).length) return;
      let ncxItem = null;
      Object.keys(manifest).forEach(function (k) {
        const it = manifest[k];
        if (!ncxItem && /ncx/.test(it.type)) ncxItem = it;
      });
      if (ncxItem) {
        const f = zip.file(ncxItem.href);
        if (f) {
          const doc = parseXml(await f.async('string'));
          allByLocal(doc, 'navpoint').forEach(function (np) {
            const label = textOf(allByLocal(np, 'text')[0]);
            const content = allByLocal(np, 'content')[0];
            if (content && label) {
              const p = resolvePath(dirname(ncxItem.href), content.getAttribute('src') || '');
              if (!tocMap[p]) tocMap[p] = label;
            }
          });
        }
      }
    }
    try { await readNav(); } catch (e) { console.warn('TOC', e); }

    // orden de lectura
    const spine = [];
    const spineEl = childByLocal(opf.documentElement, 'spine');
    if (spineEl) {
      Array.prototype.slice.call(spineEl.children).forEach(function (ref) {
        if (ref.localName.toLowerCase() !== 'itemref') return;
        if (ref.getAttribute('linear') === 'no') return;
        const it = manifest[ref.getAttribute('idref')];
        if (it && /html|xml/.test(it.type || 'xhtml')) spine.push(it);
      });
    }
    if (!spine.length) {
      Object.keys(manifest).forEach(function (k) { if (/html/.test(manifest[k].type)) spine.push(manifest[k]); });
    }

    let imgBudget = 40 * 1024 * 1024;
    const chapters = [];
    for (let si = 0; si < spine.length; si++) {
      const it = spine[si];
      const f = zip.file(it.href);
      if (!f) continue;
      let doc;
      try { doc = parseHtml(await f.async('string')); } catch (e) { continue; }
      const body = doc.body;
      if (!body) continue;
      const heading = firstHeading(doc);
      const cleaned = await cleanNode(body, {
        resolveImg: async function (src) {
          if (/^data:/.test(src)) return src;
          const path = resolvePath(dirname(it.href), src);
          const img = zip.file(path) || zip.file(decodeURIComponent(path));
          if (!img) return null;
          try {
            const bytes = await img.async('uint8array');
            if (bytes.length > imgBudget) return null;
            imgBudget -= bytes.length;
            const mime = /\.svg$/i.test(path) ? 'image/svg+xml' : /\.png$/i.test(path) ? 'image/png' : /\.gif$/i.test(path) ? 'image/gif' : /\.webp$/i.test(path) ? 'image/webp' : 'image/jpeg';
            return await blobToDataURL(new Blob([bytes], { type: mime }));
          } catch (e) { return null; }
        }
      });
      let html = tidyBlocks(cleaned.innerHTML);
      const textLen = E.htmlToText(html).length;
      if (textLen < 20 && !/<img/.test(html)) continue;
      let label = tocMap[it.href] || '';
      let kicker = '', title = '';
      if (label && heading && norm(label) !== norm(heading)) { kicker = label.length > 70 ? '' : label; title = heading; }
      else if (heading) { title = heading; }
      else if (label) { title = label; }
      else { title = 'Capítulo ' + (chapters.length + 1); }
      html = stripLead(html, kicker, title);
      html = addDropcap(html);
      chapters.push({ kicker: kicker, title: title, html: html });
    }
    if (!chapters.length) throw new Error('No se encontró texto legible en este EPUB');

    return {
      format: 'epub',
      meta: { title: title || '', author: creators[0] || '', authors: creators, publisher: publisher, year: year, isbn: isbn, language: language, synopsis: synopsis, genre: subjects[0] || '' },
      coverBlob: coverBlob,
      content: { type: 'reflow', chapters: chapters }
    };
  }

  /* ---------- PDF ---------- */
  function pdfLib() {
    if (!window.pdfjsLib) throw new Error('No se pudo cargar el lector de PDF.');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    return window.pdfjsLib;
  }
  async function openPdfDoc(buf) {
    const lib = pdfLib();
    return lib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  }
  async function pdfCover(doc) {
    try {
      const page = await doc.getPage(1);
      const vp1 = page.getViewport({ scale: 1 });
      const scale = 320 / vp1.width;
      const vp = page.getViewport({ scale: scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise(function (r) { canvas.toBlob(r, 'image/jpeg', 0.84); });
      page.cleanup();
      return blob;
    } catch (e) { return null; }
  }
  async function parsePDF(buf) {
    let doc;
    try { doc = await openPdfDoc(buf); }
    catch (e) {
      if (e && e.name === 'PasswordException') throw new Error('Este PDF está protegido con contraseña y no se puede abrir.');
      throw new Error('No se pudo leer el PDF: ' + (e && e.message ? e.message : 'archivo dañado'));
    }
    let info = {}, xmp = {};
    try { const m = await doc.getMetadata(); info = m.info || {}; xmp = m.metadata || {}; } catch (e) { /* sin metadatos */ }
    const title = info.Title || (xmp.get && xmp.get('dc:title')) || '';
    let author = info.Author || (xmp.get && xmp.get('dc:creator')) || '';
    if (Array.isArray(author)) author = author.join(', ');
    const pages = doc.numPages;
    const cover = await pdfCover(doc);
    const created = String(info.CreationDate || '');
    const year = (/(\d{4})/.exec(created) || [])[1] || '';
    try { doc.destroy(); } catch (e) { /* nada */ }
    return {
      format: 'pdf',
      meta: { title: String(title || ''), author: String(author || ''), authors: author ? [String(author)] : [], year: year, pages: pages, publisher: '', isbn: '', language: '', synopsis: String(info.Subject || ''), genre: '' },
      coverBlob: cover,
      content: { type: 'fixed', kind: 'pdf', pages: pages }
    };
  }

  /* ---------- CBZ / CBR ---------- */
  const IMG_RE = /\.(jpe?g|png|gif|webp|bmp|avif)$/i;
  async function imageCoverFromBlob(blob) {
    try {
      const url = URL.createObjectURL(blob);
      const img = await new Promise(function (resolve, reject) {
        const im = new Image();
        im.onload = function () { resolve(im); };
        im.onerror = reject;
        im.src = url;
      });
      const w = 320, h = Math.round(320 * img.naturalHeight / img.naturalWidth);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      return await new Promise(function (r) { c.toBlob(r, 'image/jpeg', 0.84); });
    } catch (e) { return null; }
  }
  async function parseCBZ(buf) {
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files).filter(function (n) {
      const f = zip.files[n];
      return !f.dir && IMG_RE.test(n) && !/(^|\/)__MACOSX\//.test(n) && !/(^|\/)\.[^/]/.test(n);
    }).sort(E.naturalCompare);
    if (!names.length) throw new Error('El cómic no contiene imágenes.');
    let cover = null;
    try {
      const first = await zip.file(names[0]).async('blob');
      cover = await imageCoverFromBlob(first);
    } catch (e) { /* sin portada */ }
    const base = (E.currentFileName || 'Cómic').replace(/\.[^.]+$/, '');
    return {
      format: 'cbz',
      meta: { title: base, author: '', authors: [], pages: names.length, publisher: '', year: '', isbn: '', language: '', synopsis: '', genre: 'Cómic' },
      coverBlob: cover,
      content: { type: 'fixed', kind: 'cbz', pages: names.length }
    };
  }
  let unrarWasm = null;
  async function getUnrarWasm() {
    if (unrarWasm) return unrarWasm;
    const res = await fetch('vendor/unrar.wasm');
    unrarWasm = await res.arrayBuffer();
    return unrarWasm;
  }
  async function parseCBR(buf) {
    if (!window.UnrarJS) throw new Error('No se pudo cargar el descompresor de CBR.');
    let extractor;
    try {
      extractor = await window.UnrarJS.createExtractorFromData({ wasmBinary: await getUnrarWasm(), data: new Uint8Array(buf) });
    } catch (e) {
      throw new Error('No se pudo abrir el archivo CBR.');
    }
    let files;
    try { files = extractor.extract(); } catch (e) {
      throw new Error('Este CBR está dañado o protegido con contraseña y no se puede abrir.');
    }
    const zip = new JSZip();
    let count = 0;
    try {
      for (const f of files.files) {
        const name = f.fileHeader.name;
        if (!IMG_RE.test(name)) continue;
        zip.file(name, f.extraction);
        count++;
      }
    } catch (e) {
      throw new Error('No se pudo descomprimir el CBR (archivo dañado o con contraseña).');
    }
    if (!count) throw new Error('El cómic no contiene imágenes.');
    const cbz = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    return await parseCBZ(await cbz.arrayBuffer());
  }

  /* ---------- DOCX ---------- */
  async function docxMeta(zip) {
    const meta = {};
    try {
      const core = zip.file('docProps/core.xml');
      if (core) {
        const x = parseXml(await core.async('string'));
        meta.title = textOf(allByLocal(x, 'title')[0]);
        meta.author = textOf(allByLocal(x, 'creator')[0]);
        meta.synopsis = textOf(allByLocal(x, 'description')[0]);
        meta.subject = textOf(allByLocal(x, 'subject')[0]);
        const created = textOf(allByLocal(x, 'created')[0]);
        meta.year = (/(\d{4})/.exec(created) || [])[1] || '';
      }
      const app = zip.file('docProps/app.xml');
      if (app) {
        const x = parseXml(await app.async('string'));
        const p = textOf(allByLocal(x, 'Pages')[0]);
        if (p) meta.pages = parseInt(p, 10) || 0;
        const comp = textOf(allByLocal(x, 'Company')[0]);
        if (comp) meta.publisher = comp;
      }
    } catch (e) { /* metadatos opcionales */ }
    return meta;
  }
  function splitByHeadings(html, fallbackTitle) {
    const d = document.createElement('div');
    d.innerHTML = html;
    const kids = Array.prototype.slice.call(d.childNodes);
    const chapters = [];
    let cur = null;
    function pushCur() {
      if (!cur) return;
      const wrap = document.createElement('div');
      cur.nodes.forEach(function (n) { wrap.appendChild(n); });
      const body = tidyBlocks(wrap.innerHTML);
      if (E.htmlToText(body).length > 0 || /<img/.test(body)) {
        chapters.push({ kicker: '', title: cur.title, html: addDropcap(body) });
      }
    }
    kids.forEach(function (n) {
      if (n.nodeType === 1 && /^h[12]$/i.test(n.tagName)) {
        const t = textOf(n);
        if (t && t.length < 140) {
          pushCur();
          cur = { title: t, nodes: [] };
          return;
        }
      }
      if (!cur) cur = { title: fallbackTitle || '', nodes: [] };
      cur.nodes.push(n);
    });
    pushCur();
    if (!chapters.length) {
      const body = tidyBlocks(d.innerHTML);
      if (E.htmlToText(body).length) chapters.push({ kicker: '', title: fallbackTitle || 'Documento', html: addDropcap(body) });
    }
    return chapters;
  }
  async function parseDOCX(buf, peek) {
    if (!window.mammoth) throw new Error('No se pudo cargar el conversor de DOCX.');
    const zip = await JSZip.loadAsync(buf);
    const meta = await docxMeta(zip);
    if (peek) return {
      format: 'docx',
      meta: { title: meta.title || '', author: meta.author || '', authors: meta.author ? [meta.author] : [], publisher: meta.publisher || '', year: meta.year || '', pages: meta.pages || 0, isbn: '', language: '', synopsis: meta.synopsis || '', genre: meta.subject || '' },
      coverBlob: null, content: null
    };
    let res;
    try {
      res = await window.mammoth.convertToHtml({ arrayBuffer: buf.slice(0) }, { styleMap: ['u => u', 'strike => s'] });
    } catch (e) {
      throw new Error('No se pudo leer el DOCX: ' + (e.message || 'archivo dañado'));
    }
    const html = res.value || '';
    if (!E.htmlToText(html) && !/<img/.test(html)) throw new Error('El documento no tiene texto legible.');
    const chapters = splitByHeadings(html, meta.title || 'Documento');
    return {
      format: 'docx',
      meta: { title: meta.title || '', author: meta.author || '', authors: meta.author ? [meta.author] : [], publisher: meta.publisher || '', year: meta.year || '', pages: meta.pages || 0, isbn: '', language: '', synopsis: meta.synopsis || '', genre: meta.subject || '' },
      coverBlob: null,
      content: { type: 'reflow', chapters: chapters }
    };
  }

  /* ---------- DOC (Word 97-2003 binario) ---------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function parseDOC(buf, peek) {
    if (!window.CFB) throw new Error('No se pudo cargar el lector de DOC.');
    let cfb;
    try { cfb = window.CFB.read(new Uint8Array(buf), { type: 'array' }); }
    catch (e) { throw new Error('El archivo DOC está dañado.'); }
    const wd = window.CFB.find(cfb, 'WordDocument');
    if (!wd) throw new Error('No parece un documento de Word 97-2003.');
    const doc = wd.content;
    const flags = u16(doc, 0x0A);
    const tableName = (flags & 0x0200) ? '1Table' : '0Table';
    const tbl = window.CFB.find(cfb, tableName);
    let text = '';
    if (tbl && doc.length > 0x01AA) {
      const fcClx = u32(doc, 0x01A2), lcbClx = u32(doc, 0x01A6);
      const t = tbl.content;
      let p = fcClx;
      const end = fcClx + lcbClx;
      while (p < end && p < t.length) {
        if (t[p] === 1) { p += 3 + u16(t, p + 1); continue; }
        if (t[p] === 2) {
          const lcb = u32(t, p + 1);
          const n = Math.floor((lcb - 4) / 12);
          const cpStart = p + 5;
          const pcdStart = cpStart + 4 * (n + 1);
          for (let i = 0; i < n; i++) {
            const cp0 = u32(t, cpStart + i * 4), cp1 = u32(t, cpStart + (i + 1) * 4);
            let fc = u32(t, pcdStart + i * 8 + 2);
            const compressed = (fc & 0x40000000) !== 0;
            fc = fc & 0x3FFFFFFF;
            const len = cp1 - cp0;
            if (len <= 0 || len > 5000000) continue;
            if (compressed) {
              fc = Math.floor(fc / 2);
              if (fc + len > doc.length) continue;
              text += new TextDecoder('windows-1252').decode(doc.slice(fc, fc + len));
            } else {
              if (fc + len * 2 > doc.length) continue;
              text += new TextDecoder('utf-16le').decode(doc.slice(fc, fc + len * 2));
            }
          }
          break;
        }
        break;
      }
    }
    if (!text) {
      // último recurso: buscar texto legible en el flujo principal
      let s = new TextDecoder('windows-1252').decode(doc);
      s = s.replace(/[^\x20-\x7E\xA0-\xFF\r\n\t]/g, ' ').replace(/ {3,}/g, '  ');
      const chunks = s.match(/[^\x00]{40,}/g) || [];
      text = chunks.join('\n');
    }
    // limpieza de marcas de Word
    text = text.replace(/\x13[\s\S]*?\x14/g, '').replace(/\x15/g, '')
      .replace(/\x07/g, '\t').replace(/[\x00-\x08\x0e-\x1f]/g, '').replace(/\r\n?/g, '\n');
    const lines = text.split('\n').map(function (l) { return l.trim(); }).filter(function (l) { return l.length > 0; });
    if (!lines.length) throw new Error('No se encontró texto en este DOC.');
    const paras = lines.map(function (l) { return '<p>' + E.esc(l) + '</p>'; }).join('');
    return {
      format: 'doc',
      meta: { title: '', author: '', authors: [], publisher: '', year: '', pages: 0, isbn: '', language: '', synopsis: '', genre: '' },
      coverBlob: null,
      content: peek ? null : { type: 'reflow', chapters: [{ kicker: '', title: 'Documento', html: addDropcap(paras) }] }
    };
  }

  /* ---------- MOBI (sin DRM) ---------- */
  function palmdoc(data) {
    const out = [];
    let i = 0;
    while (i < data.length) {
      const c = data[i++];
      if (c === 0) out.push(0);
      else if (c <= 8) { for (let j = 0; j < c && i < data.length; j++) out.push(data[i++]); }
      else if (c <= 0x7f) out.push(c);
      else if (c <= 0xbf) {
        if (i >= data.length) break;
        const c2 = data[i++];
        const pair = (c << 8) | c2;
        const dist = (pair >> 3) & 0x7ff;
        const len = (pair & 7) + 3;
        if (!dist) continue;
        for (let j = 0; j < len; j++) out.push(out[out.length - dist] || 32);
      } else { out.push(32); out.push(c ^ 0x80); }
    }
    return new Uint8Array(out);
  }
  function imageMime(b) {
    if (b[0] === 0xFF && b[1] === 0xD8) return 'image/jpeg';
    if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
    if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
    return '';
  }
  async function parseMOBI(buf, peek) {
    const dv = new DataView(buf);
    if (buf.byteLength < 100) throw new Error('Archivo MOBI no válido.');
    if (latin1(buf, 60, 8).indexOf('BOOK') !== 0 && latin1(buf, 60, 8).indexOf('TEXt') !== 0) throw new Error('No parece un archivo MOBI.');
    const nrec = dv.getUint16(76);
    function recOff(i) { return dv.getUint32(78 + i * 8); }
    const rec0 = buf.slice(recOff(0), recOff(1));
    const d0 = new DataView(rec0);
    const compression = d0.getUint16(0);
    const textLen = d0.getUint32(4);
    const textRecs = d0.getUint16(8);
    const encryption = d0.getUint16(12);
    if (encryption !== 0) throw new Error('Este MOBI tiene DRM y no se puede abrir. Solo se leen MOBI sin protección.');
    if (compression !== 1 && compression !== 2) throw new Error('Este MOBI usa una compresión (HUFF/CDIC) que no se puede leer aquí. Conviértelo a EPUB.');
    let encoding = 1252, firstImage = -1, version = 0, fullName = '', exth = {};
    if (latin1(rec0, 16, 4) === 'MOBI') {
      const hlen = d0.getUint32(20);
      version = d0.getUint32(36);
      encoding = d0.getUint32(28);
      const fnOff = d0.getUint32(84), fnLen = d0.getUint32(88);
      fullName = decodeBytes(rec0.slice(fnOff, fnOff + fnLen), encoding).replace(/\0/g, '').trim();
      firstImage = d0.getUint32(108);
      const exthFlags = d0.getUint32(128);
      if ((exthFlags & 0x40) && latin1(rec0, 16 + hlen, 4) === 'EXTH') {
        const exthLen = d0.getUint32(16 + hlen + 4);
        const count = d0.getUint32(16 + hlen + 8);
        let p = 16 + hlen + 12;
        const exthEnd = Math.min(rec0.byteLength, 16 + hlen + (exthLen || 12));
        for (let i = 0; i < count && p + 8 <= exthEnd; i++) {
          const type = d0.getUint32(p), len = d0.getUint32(p + 4);
          if (len < 8 || p + len > exthEnd) break;
          exth[type] = rec0.slice(p + 8, p + len);
          p += len;
        }
      }
    }
    const parts = [];
    for (let i = 1; i <= textRecs && i < nrec; i++) {
      const raw = new Uint8Array(buf.slice(recOff(i), recOff(i + 1)));
      parts.push(compression === 2 ? palmdoc(raw) : raw);
    }
    let total = 0; parts.forEach(function (p) { total += p.length; });
    const all = new Uint8Array(total);
    let off = 0; parts.forEach(function (p) { all.set(p, off); off += p.length; });
    const textBytes = all.slice(0, Math.min(textLen || all.length, all.length));
    let html = decodeBytes(textBytes, encoding);
    if (!html.trim()) throw new Error('No se encontró texto en este MOBI (puede ser un archivo KF8 sin la parte MOBI clásica).');

    // portada desde EXTH
    let coverBlob = null;
    try {
      const cb201 = exth[201];
      const coverOff = cb201 ? (cb201 instanceof ArrayBuffer ? new DataView(cb201).getUint32(0) : new DataView(cb201.buffer, cb201.byteOffset, cb201.byteLength).getUint32(0)) : -1;
      if (coverOff >= 0 && firstImage >= 0) {
        const idx = firstImage + coverOff;
        if (idx < nrec) {
          const img = new Uint8Array(buf.slice(recOff(idx), recOff(idx + 1)));
          const mime = imageMime(img);
          if (mime) coverBlob = new Blob([img], { type: mime });
        }
      }
    } catch (e) { /* sin portada */ }
    if (peek) {
      const pa = exth[100] ? decodeBytes(exth[100], 65001).replace(/\0/g, '').trim() : '';
      let pt = fullName || '';
      if (exth[503]) pt = decodeBytes(exth[503], 65001).replace(/\0/g, '').trim() || pt;
      return {
        format: 'mobi',
        meta: { title: pt, author: pa, authors: pa ? [pa] : [], publisher: exth[101] ? decodeBytes(exth[101], 65001).replace(/\0/g, '') : '', year: '', pages: 0, isbn: exth[104] ? decodeBytes(exth[104], 65001).replace(/\0/g, '') : '', language: '', synopsis: exth[103] ? decodeBytes(exth[103], 65001).replace(/\0/g, '') : '', genre: '' },
        coverBlob: coverBlob, content: null
      };
    }

    // el texto MOBI es HTML: convertir a capítulos
    const doc = parseHtml(html);
    const body = doc.body || doc.documentElement;
    body.querySelectorAll('script,style').forEach(function (n) { n.remove(); });
    const cleaned = await cleanNode(body, {});
    let outHtml = tidyBlocks(cleaned.innerHTML);
    const author = exth[100] ? decodeBytes(exth[100], 65001).replace(/\0/g, '').trim() : '';
    let title = fullName || '';
    if (exth[503]) title = decodeBytes(exth[503], 65001).replace(/\0/g, '').trim() || title;
    if (!title && exth[503] === undefined && exth[100]) title = '';
    const chapters = splitByHeadings(outHtml, title || 'Libro');
    return {
      format: 'mobi',
      meta: { title: title, author: author, authors: author ? [author] : [], publisher: exth[101] ? decodeBytes(exth[101], 65001).replace(/\0/g, '') : '', year: '', pages: 0, isbn: exth[104] ? decodeBytes(exth[104], 65001).replace(/\0/g, '') : '', language: '', synopsis: exth[103] ? decodeBytes(exth[103], 65001).replace(/\0/g, '') : '', genre: '' },
      coverBlob: coverBlob,
      content: { type: 'reflow', chapters: chapters }
    };
  }

  /* ---------- FB2 (FictionBook 2, XML) ---------- */
  function fb2Attr(el, local) {
    if (!el || !el.attributes) return '';
    for (let i = 0; i < el.attributes.length; i++) {
      const a = el.attributes[i];
      if ((a.localName || a.name.split(':').pop()).toLowerCase() === local) return a.value || '';
    }
    return '';
  }
  /* texto con formato en línea (emphasis, strong, etc.) dentro de un párrafo FB2 */
  function fb2Inline(node) {
    let out = '';
    const kids = node.childNodes || [];
    for (let i = 0; i < kids.length; i++) {
      const n = kids[i];
      if (n.nodeType === 3) { out += E.esc(n.nodeValue); continue; }
      if (n.nodeType !== 1) continue;
      const tag = (n.localName || n.nodeName).toLowerCase();
      if (tag === 'emphasis') out += '<em>' + fb2Inline(n) + '</em>';
      else if (tag === 'strong') out += '<strong>' + fb2Inline(n) + '</strong>';
      else if (tag === 'strikethrough') out += '<s>' + fb2Inline(n) + '</s>';
      else if (tag === 'code') out += '<code>' + fb2Inline(n) + '</code>';
      else if (tag === 'sup') out += '<sup>' + fb2Inline(n) + '</sup>';
      else if (tag === 'sub') out += '<sub>' + fb2Inline(n) + '</sub>';
      else if (tag === 'image') { /* imágenes incrustadas: se omiten dentro del texto */ }
      else if (tag === 'a') out += fb2Inline(n); // enlaces: sólo el texto
      else out += fb2Inline(n);
    }
    return out;
  }
  /* convierte el cuerpo FB2 (section, title, p, poem, epigraph…) en HTML de bloques */
  function fb2Blocks(container) {
    let out = '';
    const kids = container.children || [];
    for (let i = 0; i < kids.length; i++) {
      const el = kids[i];
      const tag = (el.localName || el.nodeName).toLowerCase();
      if (tag === 'title') {
        const t = textOf(el);
        if (t) out += '<h2>' + E.esc(t) + '</h2>';
      } else if (tag === 'subtitle') {
        const t = textOf(el);
        if (t) out += '<p><em>' + E.esc(t) + '</em></p>';
      } else if (tag === 'p') {
        const t = fb2Inline(el).trim();
        if (t) out += '<p>' + t + '</p>';
      } else if (tag === 'v') {
        const t = fb2Inline(el).trim();
        if (t) out += '<p>' + t + '</p>';
      } else if (tag === 'epigraph' || tag === 'cite') {
        const inner = fb2Blocks(el);
        if (inner) out += '<blockquote>' + inner + '</blockquote>';
      } else if (tag === 'poem' || tag === 'stanza') {
        out += fb2Blocks(el);
      } else if (tag === 'tr') {
        const cells = Array.prototype.slice.call(el.children).map(function (c) { return textOf(c); }).filter(Boolean);
        if (cells.length) out += '<p>' + E.esc(cells.join(' · ')) + '</p>';
      } else if (tag === 'image' || tag === 'empty-line') {
        /* sin salto: los huecos vacíos no aportan nada al texto */
      } else {
        out += fb2Blocks(el);
      }
    }
    return out;
  }
  const FB2_GENRE = {
    prose_classic: 'Novela clásica', prose_contemporary: 'Novela contemporánea', prose: 'Narrativa',
    sf: 'Ciencia ficción', sf_history: 'Ucronía', sf_fantasy: 'Fantasía', fantasy: 'Fantasía',
    detective: 'Novela negra', thriller: 'Thriller', adventure: 'Aventura', love: 'Romántica', romance: 'Romántica',
    poetry: 'Poesía', humor: 'Humor', nonfiction: 'No ficción', history: 'Historia', science: 'Ciencia',
    children: 'Infantil', teen: 'Juvenil', horror: 'Terror', mystery: 'Misterio', biography: 'Biografía',
    memoir: 'Memorias', religion: 'Religión', philosophy: 'Filosofía', shortstory: 'Relatos', short_story: 'Relatos',
    epic: 'Épica', folklore: 'Folclore', drama: 'Teatro', dramatic_work: 'Teatro', computers: 'Informática'
  };
  async function parseFB2(buf, peek) {
    const u8 = new Uint8Array(buf);
    const head = latin1(buf, 0, 400);
    const encMatch = /<\?xml[^>]*encoding\s*=\s*["']([\w.-]+)["']/i.exec(head);
    let enc = (encMatch ? encMatch[1] : 'utf-8').toLowerCase();
    if (enc === 'utf8') enc = 'utf-8';
    let xml;
    try { xml = new TextDecoder(enc).decode(u8); }
    catch (e) { xml = new TextDecoder('utf-8').decode(u8); }
    xml = xml.replace(/^\uFEFF/, '');
    if (!/<FictionBook/i.test(xml)) throw new Error('No parece un archivo FB2 (FictionBook).');
    // algunos FB2 usan entidades HTML (&nbsp;) que el XML estricto no conoce
    xml = xml.replace(/&nbsp;/g, '&#160;');
    const doc = parseXml(xml);
    if (!doc || !doc.documentElement || doc.getElementsByTagName('parsererror').length) throw new Error('El FB2 está dañado o no es XML válido.');
    const desc = allByLocal(doc, 'description')[0] || doc.documentElement;
    const ti = childByLocal(desc, 'title-info') || desc;
    const pi = childByLocal(desc, 'publish-info');
    const title = textOf(childByLocal(ti, 'book-title'));
    const authors = allByLocal(ti, 'author').map(function (a) {
      const nm = ['first-name', 'middle-name', 'last-name'].map(function (k) { return textOf(childByLocal(a, k)); }).filter(Boolean).join(' ');
      return nm || textOf(childByLocal(a, 'nickname'));
    }).filter(Boolean);
    const genres = allByLocal(ti, 'genre').map(textOf).filter(Boolean);
    const dateRaw = textOf(childByLocal(ti, 'date'));
    const year = (/(\d{4})/.exec(dateRaw) || [])[1] || (pi ? (/(\d{4})/.exec(textOf(childByLocal(pi, 'year'))) || [])[1] || '' : '');
    const lang = textOf(childByLocal(ti, 'lang')).split(/[-,]/)[0];
    const ann = childByLocal(ti, 'annotation');
    const synopsis = ann ? allByLocal(ann, 'p').map(textOf).filter(Boolean).join('\n\n') : '';
    const publisher = pi ? textOf(childByLocal(pi, 'publisher')) : '';
    const isbn = pi ? textOf(childByLocal(pi, 'isbn')) : '';
    // portada: <coverpage><image l:href="#cover.jpg"/></coverpage> + <binary id="cover.jpg">
    let coverBlob = null;
    try {
      const cp = childByLocal(ti, 'coverpage');
      const imgEl = cp ? childByLocal(cp, 'image') : null;
      const href = imgEl ? fb2Attr(imgEl, 'href').replace(/^#/, '') : '';
      if (href) {
        const bin = allByLocal(doc, 'binary').filter(function (b) { return b.getAttribute('id') === href; })[0];
        if (bin) {
          const b64 = (bin.textContent || '').replace(/\s+/g, '');
          const raw = atob(b64);
          const bytes = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
          coverBlob = new Blob([bytes], { type: bin.getAttribute('content-type') || 'image/jpeg' });
        }
      }
    } catch (e) { coverBlob = null; }
    if (peek) return {
      format: 'fb2',
      meta: { title: title, author: authors.join(', '), authors: authors, publisher: publisher, year: year, pages: 0, isbn: isbn, language: lang, synopsis: synopsis,
        genre: genres.length ? (FB2_GENRE[genres[0]] || genres[0].replace(/_/g, ' ')) : '' },
      coverBlob: coverBlob, content: null
    };
    // cuerpo principal (se ignoran las notas al pie y los comentarios)
    const bodies = allByLocal(doc, 'body').filter(function (b) { return !b.getAttribute('name'); });
    let html = '';
    bodies.forEach(function (b) { html += fb2Blocks(b); });
    html = tidyBlocks(html);
    if (!E.htmlToText(html)) throw new Error('No se encontró texto en este FB2.');
    const chapters = splitByHeadings(html, title || 'Libro');
    return {
      format: 'fb2',
      meta: { title: title, author: authors.join(', '), authors: authors, publisher: publisher, year: year, pages: 0, isbn: isbn, language: lang, synopsis: synopsis,
        genre: genres.length ? (FB2_GENRE[genres[0]] || genres[0].replace(/_/g, ' ')) : '' },
      coverBlob: coverBlob,
      content: { type: 'reflow', chapters: chapters }
    };
  }
  /* ---------- TXT, Markdown y RTF (v2.0) ---------- */
  function decodeTextBytes(buf) {
    const u8 = new Uint8Array(buf);
    if (u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) return new TextDecoder('utf-8').decode(u8.subarray(3));
    if (u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8.subarray(2));
    if (u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8.subarray(2));
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); }
    catch (e) { return new TextDecoder('windows-1252').decode(u8); }
  }
  const TXT_HEAD = /^(cap[ií]tulo|cap\.|chapter|parte|part|libro|book|secci[oó]n|section|pr[oó]logo|prologue|ep[ií]logo|epilogue|introducci[oó]n|introduction|ap[eé]ndice|appendix|acto|act|escena|scene)\b/i;
  function txtHeading(line) {
    const t = line.trim();
    if (!t || t.length > 70) return false;
    if (/[.!?;:]$/.test(t)) return false;
    if (TXT_HEAD.test(t)) return true;
    // línea en mayúsculas (con al menos una letra) que no sea una frase larga
    const letters = t.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
    if (letters.length >= 2 && letters === letters.toUpperCase() && t.split(/\s+/).length <= 8) return true;
    return false;
  }
  function txtToChapters(text, fallbackTitle) {
    const raw = String(text || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/[\t\f\v]+/g, ' ');
    const lines = raw.split('\n');
    // bloques separados por líneas en blanco
    const blocks = [];
    let cur = [];
    lines.forEach(function (l) {
      if (!l.trim()) { if (cur.length) { blocks.push(cur); cur = []; } }
      else cur.push(l);
    });
    if (cur.length) blocks.push(cur);
    if (!blocks.length) return [];
    // si no hay líneas en blanco (un párrafo por línea), cada línea es un párrafo
    let paras;
    if (blocks.length === 1 && blocks[0].length > 1) paras = blocks[0].map(function (l) { return [l]; });
    else paras = blocks;
    const chapters = [];
    let ch = null, pre = [];
    function open(title) { ch = { title: title, paras: [] }; chapters.push(ch); }
    function flushPre() {
      if (pre.length) {
        if (ch) ch.paras = ch.paras.concat(pre);
        else { open(fallbackTitle || 'Texto'); ch.paras = pre.slice(); }
        pre = [];
      }
    }
    paras.forEach(function (p) {
      if (p.length === 1 && txtHeading(p[0])) {
        if (ch) { ch.paras = ch.paras.concat(pre); }
        pre = [];
        open(p[0].trim());
        return;
      }
      pre.push(p.join(' ').replace(/\s+/g, ' ').trim());
    });
    if (pre.length) {
      if (ch) ch.paras = ch.paras.concat(pre);
      else { open(fallbackTitle || 'Texto'); ch.paras = pre.slice(); }
    }
    return chapters.map(function (c) {
      const html = c.paras.filter(Boolean).map(function (t) { return '<p>' + E.esc(t) + '</p>'; }).join('');
      return { kicker: '', title: c.title || fallbackTitle || 'Texto', html: addDropcap(html) };
    }).filter(function (c) { return E.htmlToText(c.html).length > 0; });
  }
  function parseTXT(buf, peek, fileName) {
    const text = decodeTextBytes(buf);
    if (!text.trim()) throw new Error('El archivo de texto está vacío.');
    const base = String(fileName || '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
    const firstLine = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean)[0] || '';
    let title = base;
    if (firstLine && firstLine.length <= 70 && !/[.!?;:]$/.test(firstLine) && /^[A-ZÁÉÍÓÚÑ¿¡"«]/.test(firstLine) && firstLine.split(/\s+/).length <= 8) {
      // la primera línea suele ser el título cuando el archivo se llama como un número o «texto»
      if (!base || /^(\d+|texto|documento|book|libro)$/i.test(base)) title = firstLine;
    }
    return {
      format: 'txt',
      meta: { title: title, author: '', authors: [], publisher: '', year: '', pages: 0, isbn: '', language: '', synopsis: '', genre: '' },
      coverBlob: null,
      content: peek ? null : { type: 'reflow', chapters: txtToChapters(text, title) }
    };
  }
  function mdInline(s) {
    return s
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_]+)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/(^|[^_\w])_([^_\s][^_]*?)_(?![\w_])/g, '$1<em>$2</em>')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, txt, url) {
        return /^https?:\/\//i.test(url) ? '<a href="' + url + '">' + txt + '</a>' : txt;
      })
      .replace(/&lt;((?:https?:\/\/|mailto:)[^>\s]+)&gt;/g, function (m, url) {
        return '<a href="' + url + '">' + url.replace(/^mailto:/, '') + '</a>';
      });
  }
  function mdToHtml(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0, para = [];
    function flushPara() {
      if (!para.length) return;
      const t = mdInline(E.esc(para.join(' ').trim()));
      if (t.trim()) out.push('<p>' + t + '</p>');
      para = [];
    }
    while (i < lines.length) {
      const line = lines[i];
      if (/^\s*```/.test(line)) {
        flushPara();
        const code = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) { code.push(lines[i]); i++; }
        i++;
        out.push('<p>' + E.esc(code.join(' ').replace(/\s+/g, ' ').trim()) + '</p>');
        continue;
      }
      if (!line.trim()) { flushPara(); i++; continue; }
      let m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
      if (m) {
        flushPara();
        const lvl = Math.min(3, m[1].length);
        out.push('<h' + lvl + '>' + mdInline(E.esc(m[2].trim())) + '</h' + lvl + '>');
        i++;
        continue;
      }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flushPara(); out.push('<hr/>'); i++; continue; }
      if (/^\s*>/.test(line)) {
        flushPara();
        const q = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
        out.push('<blockquote><p>' + mdInline(E.esc(q.join(' ').trim())) + '</p></blockquote>');
        continue;
      }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
        flushPara();
        const ordered = /^\s*\d+[.)]\s+/.test(line);
        const items = [];
        while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
          let it = lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, '');
          i++;
          while (i < lines.length && lines[i].trim() && !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) && !/^#{1,6}\s/.test(lines[i])) { it += ' ' + lines[i].trim(); i++; }
          items.push('<li>' + mdInline(E.esc(it.trim())) + '</li>');
        }
        out.push((ordered ? '<ol>' : '<ul>') + items.join('') + (ordered ? '</ol>' : '</ul>'));
        continue;
      }
      para.push(line.trim());
      i++;
    }
    flushPara();
    return out.join('\n');
  }
  function parseMD(buf, peek, fileName) {
    const text = decodeTextBytes(buf);
    if (!text.trim()) throw new Error('El archivo Markdown está vacío.');
    const base = String(fileName || '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
    let html = mdToHtml(text);
    html = tidyBlocks(html);
    if (!E.htmlToText(html)) throw new Error('El documento no tiene texto legible.');
    return {
      format: 'md',
      meta: { title: '', author: '', authors: [], publisher: '', year: '', pages: 0, isbn: '', language: '', synopsis: '', genre: '' },
      coverBlob: null,
      content: peek ? null : { type: 'reflow', chapters: splitByHeadings(html, base || 'Documento') }
    };
  }
  /* RTF: interpretador mínimo (párrafos, negrita, cursiva, títulos, escapes \'hh y \uN) */
  const CP1252_HI = '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';
  function cp1252Byte(b) { return b >= 0x80 && b <= 0x9f ? CP1252_HI.charAt(b - 0x80) : String.fromCharCode(b); }
  const RTF_SKIP = /^(fonttbl|colortbl|stylesheet|info|pict|header|headerl|headerr|headerf|footer|footerl|footerr|footerf|footnote|annotation|listtable|listoverridetable|revtbl|rsidtbl|generator|xmlnstbl|themedata|colorschememapping|latentstyles|datastore|object|fldinst|filetbl|revtbl|pgdsctbl|operator|author|company|title|subject|keywords|comment|doccomm|atnid|atnauthor|atnref|atntime|atnicn|listpicture|listname|listlevel|listid|listoverride|pn|pntext|shp|shpinst|sp|sn|sv|themedata|colorSchMapping|panose|fchars|lfolevel)$/i;
  function parseRTF(buf) {
    const s = latin1(buf, 0, buf.byteLength);
    if (s.indexOf('{\\rtf') !== 0) throw new Error('No parece un archivo RTF.');
    const paras = [];
    let runs = [], cur = '';
    let st = { b: false, i: false, ul: false, skip: false, uc: 1, outline: -1 };
    const stack = [];
    let i = 0, n = s.length, pendingSkipChars = 0, fallbackChars = 0;
    function flushRun() {
      if (cur) { runs.push({ t: cur, b: st.b, i: st.i, u: st.ul }); cur = ''; }
    }
    function endPara() {
      flushRun();
      const text = runs.map(function (r) { return r.t; }).join('').replace(/\s+/g, ' ').trim();
      const allBold = runs.length > 0 && runs.filter(function (r) { return r.t.trim(); }).every(function (r) { return r.b; });
      paras.push({ text: text, runs: runs.slice(), bold: allBold, outline: st.outline });
      runs = [];
    }
    function pushChar(ch) {
      if (st.skip) return;
      if (pendingSkipChars > 0) { pendingSkipChars--; return; }
      cur += ch;
    }
    while (i < n) {
      const c = s[i];
      if (c === '{') {
        flushRun();
        stack.push(Object.assign({}, st));
        i++;
        // \* : destino desconocido que hay que ignorar
        if (s[i] === '\\' && s[i + 1] === '*') { st.skip = true; i += 2; }
        continue;
      }
      if (c === '}') {
        flushRun();
        if (stack.length) st = stack.pop();
        i++;
        continue;
      }
      if (c === '\\') {
        const nx = s[i + 1];
        if (nx === '\\' || nx === '{' || nx === '}') { pushChar(nx); i += 2; continue; }
        if (nx === '~') { pushChar('\u00a0'); i += 2; continue; }
        if (nx === '_' || nx === '-') { i += 2; continue; }
        if (nx === '*') { st.skip = true; i += 2; continue; }
        if (nx === '\'') {
          const h = parseInt(s.substr(i + 2, 2), 16);
          if (!isNaN(h)) pushChar(cp1252Byte(h));
          i += 4;
          continue;
        }
        if (nx === '\n' || nx === '\r') { endPara(); i += 2; continue; }
        // palabra de control
        let j = i + 1;
        while (j < n && /[a-zA-Z]/.test(s[j])) j++;
        const word = s.slice(i + 1, j);
        let k = j;
        if (s[k] === '-') k++;
        while (k < n && /[0-9]/.test(s[k])) k++;
        const arg = k > j ? parseInt(s.slice(j, k), 10) : null;
        if (s[k] === ' ') k++;
        i = k;
        if (RTF_SKIP.test(word)) { st.skip = true; continue; }
        switch (word) {
          case 'par': case 'sect': case 'page': case 'row': endPara(); break;
          case 'line': flushRun(); cur += ' '; break;
          case 'tab': pushChar(' '); break;
          case 'b': flushRun(); st.b = arg !== 0; break;
          case 'i': flushRun(); st.i = arg !== 0; break;
          case 'ul': flushRun(); st.ul = arg !== 0; break;
          case 'ulnone': flushRun(); st.ul = false; break;
          case 'plain': flushRun(); st.b = false; st.i = false; st.ul = false; st.outline = -1; break;
          case 'pard': flushRun(); st.outline = -1; break;
          case 'outlinelevel': st.outline = arg == null ? -1 : arg; break;
          case 'uc': st.uc = arg == null ? 1 : arg; break;
          case 'u': {
            let code = arg == null ? 0 : arg;
            if (code < 0) code += 65536;
            pushChar(String.fromCharCode(code));
            pendingSkipChars = st.uc;
            break;
          }
          case 'emdash': pushChar('\u2014'); break;
          case 'endash': pushChar('\u2013'); break;
          case 'lquote': pushChar('\u2018'); break;
          case 'rquote': pushChar('\u2019'); break;
          case 'ldblquote': pushChar('\u201c'); break;
          case 'rdblquote': pushChar('\u201d'); break;
          case 'bullet': pushChar('\u2022'); break;
          case 'bin': if (arg) i += arg; break;
          default: break;
        }
        continue;
      }
      if (c === '\r' || c === '\n') { i++; continue; }
      pushChar(c);
      i++;
    }
    endPara();
    return paras.filter(function (p) { return p.text || p.runs.length; });
  }
  function parseRTFBook(buf, peek, fileName) {
    const raw = latin1(buf, 0, Math.min(buf.byteLength, 20000));
    let title = '', author = '';
    const mt = raw.match(/\\title\s+((?:[^\\{}]|\\'[0-9a-fA-F]{2}|\\[a-z]+-?\d* ?)*)/);
    if (mt) title = mt[1].replace(/\\'([0-9a-fA-F]{2})/g, function (_, h) { return cp1252Byte(parseInt(h, 16)); }).replace(/\\[a-z]+-?\d* ?/g, '').replace(/[{}]/g, '').trim();
    const ma = raw.match(/\\author\s+((?:[^\\{}]|\\'[0-9a-fA-F]{2}|\\[a-z]+-?\d* ?)*)/);
    if (ma) author = ma[1].replace(/\\'([0-9a-fA-F]{2})/g, function (_, h) { return cp1252Byte(parseInt(h, 16)); }).replace(/\\[a-z]+-?\d* ?/g, '').replace(/[{}]/g, '').trim();
    const base = String(fileName || '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
    const meta = { title: title || '', author: author || '', authors: author ? [author] : [], publisher: '', year: '', pages: 0, isbn: '', language: '', synopsis: '', genre: '' };
    if (peek) return { format: 'rtf', meta: meta, coverBlob: null, content: null };
    const paras = parseRTF(buf);
    if (!paras.length) throw new Error('No se encontró texto en este RTF.');
    const out = paras.map(function (p) {
      if (!p.text) return '';
      const isHead = (p.outline >= 0 && p.outline <= 2 && p.text.length <= 120) || (p.bold && p.text.length <= 70 && !/[.!?;:]$/.test(p.text) && p.runs.length <= 2);
      if (isHead) return '<h2>' + E.esc(p.text) + '</h2>';
      let h = '';
      p.runs.forEach(function (r) {
        let t = E.esc(r.t);
        if (!t.trim() && !/[^\s]/.test(t)) { h += t; return; }
        if (r.u) t = '<u>' + t + '</u>';
        if (r.i) t = '<em>' + t + '</em>';
        if (r.b) t = '<strong>' + t + '</strong>';
        h += t;
      });
      h = h.replace(/\s+/g, ' ').trim();
      return h ? '<p>' + h + '</p>' : '';
    }).join('');
    const html = tidyBlocks(out);
    if (!E.htmlToText(html)) throw new Error('No se encontró texto en este RTF.');
    return { format: 'rtf', meta: meta, coverBlob: null, content: { type: 'reflow', chapters: splitByHeadings(html, meta.title || base || 'Documento') } };
  }

  /* ---------- AZW3 (Kindle): parte MOBI clásica y KF8 sencillo ---------- */
  async function parseAZW3(buf, peek, fileName) {
    if (buf.byteLength < 100) throw new Error('Archivo AZW3 no válido.');
    const dv = new DataView(buf);
    if (latin1(buf, 60, 8).indexOf('BOOK') !== 0 && latin1(buf, 60, 8).indexOf('TEXt') !== 0) throw new Error('No parece un archivo AZW3/MOBI.');
    const nrec = dv.getUint16(76);
    function recOff(i) { return dv.getUint32(78 + i * 8); }
    const rec0 = buf.slice(recOff(0), recOff(1));
    const d0 = new DataView(rec0);
    const encryption = d0.getUint16(12);
    if (encryption !== 0) throw new Error('Este AZW3 tiene DRM y no se puede abrir. Solo se leen libros sin protección.');
    let version = 0, hlen = 0;
    if (rec0.byteLength > 40 && latin1(rec0, 16, 4) === 'MOBI') {
      hlen = d0.getUint32(20);
      version = d0.getUint32(36);
    }
    // 1) AZW3 con parte MOBI clásica (archivos duales): se lee como un MOBI normal
    if (version && version < 8) {
      const r = await parseMOBI(buf, peek);
      r.format = 'azw3';
      return r;
    }
    if (peek) {
      // metadatos mínimos: se leen del EXTH si está
      let title = '', author = '';
      try {
        if (rec0.byteLength > 16 + hlen && latin1(rec0, 16 + hlen, 4) === 'EXTH') {
          const exthLen = d0.getUint32(16 + hlen + 4), count = d0.getUint32(16 + hlen + 8);
          let p = 16 + hlen + 12; const end = Math.min(rec0.byteLength, 16 + hlen + (exthLen || 12));
          for (let i = 0; i < count && p + 8 <= end; i++) {
            const type = d0.getUint32(p), len = d0.getUint32(p + 4);
            if (len < 8 || p + len > end) break;
            const val = new Uint8Array(rec0.slice(p + 8, p + len));
            if (type === 100) author = decodeBytes(val.buffer, 65001).replace(/\0/g, '').trim();
            if (type === 503) title = decodeBytes(val.buffer, 65001).replace(/\0/g, '').trim();
            p += len;
          }
        }
      } catch (e) { /* sin metadatos */ }
      return { format: 'azw3', meta: { title: title, author: author, authors: author ? [author] : [], publisher: '', year: '', pages: 0, isbn: '', language: '', synopsis: '', genre: '' }, coverBlob: null, content: null };
    }
    // 2) AZW3 solo KF8 (sin parte MOBI clásica): el texto va partido en esqueleto y fragmentos que se
    //    recomponen con reglas internas del formato. No se intenta adivinar: se rechaza con un mensaje claro.
    throw new Error('Este AZW3 es solo KF8 (sin la parte MOBI clásica) y no se puede reconstruir con garantías. Conviértelo a EPUB para leerlo.');
  }

  /* ---------- entrada principal ---------- */
  E.Parsers = {
    parse: async function (buf, fileName) {
      const ext = (fileName.split('.').pop() || '').toLowerCase();
      E.currentFileName = fileName;
      switch (ext) {
        case 'epub': return await parseEPUB(buf);
        case 'pdf': return await parsePDF(buf);
        case 'cbz': return await parseCBZ(buf);
        case 'cbr': return await parseCBR(buf);
        case 'docx': return await parseDOCX(buf);
        case 'doc': return parseDOC(buf);
        case 'mobi': return await parseMOBI(buf);
        case 'fb2': return await parseFB2(buf);
        case 'txt': return parseTXT(buf, false, fileName);
        case 'md': case 'markdown': return parseMD(buf, false, fileName);
        case 'rtf': return parseRTFBook(buf, false, fileName);
        case 'azw3': return await parseAZW3(buf, false, fileName);
        default: throw new Error('Formato no compatible (.' + ext + '). Se admiten EPUB, PDF, CBZ/CBR, DOC/DOCX, MOBI, AZW3, FB2, TXT, MD y RTF.');
      }
    },
    /* Lectura ligera para la importación perezosa: sólo metadatos y portada.
       El texto (content) no se extrae; se hará al abrir el libro. */
    peek: async function (buf, fileName) {
      const ext = (fileName.split('.').pop() || '').toLowerCase();
      E.currentFileName = fileName;
      let r;
      switch (ext) {
        case 'epub': r = await parseEPUB(buf, true); break;
        case 'pdf': r = await parsePDF(buf); break;
        case 'cbz': r = await parseCBZ(buf); break;
        case 'cbr': r = await parseCBR(buf); break;
        case 'docx': r = await parseDOCX(buf, true); break;
        case 'doc': r = parseDOC(buf, true); break;
        case 'mobi': r = await parseMOBI(buf, true); break;
        case 'fb2': r = await parseFB2(buf, true); break;
        case 'txt': r = parseTXT(buf, true, fileName); break;
        case 'md': case 'markdown': r = parseMD(buf, true, fileName); break;
        case 'rtf': r = parseRTFBook(buf, true, fileName); break;
        case 'azw3': r = await parseAZW3(buf, true, fileName); break;
        default: throw new Error('Formato no compatible (.' + ext + '). Se admiten EPUB, PDF, CBZ/CBR, DOC/DOCX, MOBI, AZW3, FB2, TXT, MD y RTF.');
      }
      // en los formatos de texto el contenido no se guarda al indexar
      if (r && r.content && r.content.type === 'reflow') r.content = null;
      return r;
    },
    openPdfDoc: openPdfDoc,
    parseEPUB: parseEPUB,
    addDropcap: addDropcap,
    splitByHeadings: splitByHeadings
  };
})();
