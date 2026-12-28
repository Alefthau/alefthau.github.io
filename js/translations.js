/* Estante · Traducción completa de libros (v2.0): cola por bloques, pausa/cancelar/reanudar y EPUB traducido */
(function () {
  'use strict';
  const E = window.Estante;
  const jobs = {};          // id de traducción → trabajo en curso
  let listener = null;      // panel abierto que quiere refrescarse
  let panelOpen = null;

  function err(code, message) { const e = new Error(message); e.code = code; return e; }
  function save(tr) { tr.updatedAt = Date.now(); return E.saveTranslation(tr).then(function () { notify(); }); }
  function notify() { if (listener) { try { listener(); } catch (e) { /* nada */ } } }

  /* ---------- bloques traducibles de un libro ---------- */
  const KEEP_TAGS = { I: 'i', EM: 'i', B: 'b', STRONG: 'b', A: 'a' };
  function inlineOf(node) {
    let out = '';
    Array.prototype.slice.call(node.childNodes).forEach(function (n) {
      if (n.nodeType === 3) { out += E.esc(n.nodeValue.replace(/\s+/g, ' ')); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === 'BR') { out += ' '; return; }
      if (tag === 'IMG' || tag === 'SCRIPT' || tag === 'STYLE') return;
      const k = KEEP_TAGS[tag];
      if (k === 'i' || k === 'b') { const inner = inlineOf(n); if (inner.trim()) out += '<' + k + '>' + inner + '</' + k + '>'; else out += inner; return; }
      if (k === 'a') {
        const href = n.getAttribute('href') || '';
        const inner = inlineOf(n);
        if (/^https?:\/\//i.test(href) && inner.trim()) { out += '<a href="' + E.esc(href) + '">' + inner + '</a>'; return; }
        out += inner; return;
      }
      // span, sup, sub y demás: se conserva el texto
      if (tag === 'SUP' || tag === 'SUB') { const inner = inlineOf(n); out += inner; return; }
      out += inlineOf(n);
    });
    return out;
  }
  function textOfMarkup(s) {
    const d = document.createElement('div'); d.innerHTML = s || '';
    return (d.textContent || '').replace(/\s+/g, ' ').trim();
  }
  E.Translations = {
    blocksOf: function (content, bookTitle) {
      const blocks = [];
      const chapters = (content && content.chapters) || [];
      if (bookTitle) blocks.push({ id: 'booktitle', ch: -1, tag: 'title', src: String(bookTitle).trim(), title: true });
      const WRAP = { DIV: 1, SECTION: 1, ARTICLE: 1, MAIN: 1, BODY: 1, FIGURE: 1, HEADER: 1, FOOTER: 1, ASIDE: 1 };
      function flat(el, out) {
        Array.prototype.slice.call(el.children).forEach(function (ch) {
          if (WRAP[ch.tagName]) flat(ch, out); else out.push(ch);
        });
        return out;
      }
      chapters.forEach(function (c, ci) {
        blocks.push({ id: 't' + ci, ch: ci, tag: 'h1', src: String(c.title || ('Capítulo ' + (ci + 1))).trim(), title: true });
        const d = document.createElement('div');
        d.innerHTML = c.html || '';
        flat(d, []).forEach(function (el, bi) {
          const tag = el.tagName;
          let kind = 'p';
          if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') kind = 'h2';
          else if (tag === 'BLOCKQUOTE') kind = 'blockquote';
          else if (tag === 'LI') kind = 'li';
          else if (tag === 'FIGCAPTION') kind = 'p';
          else if (tag === 'UL' || tag === 'OL') {
            Array.prototype.slice.call(el.children).forEach(function (li, li_i) {
              const src = inlineOf(li).trim();
              if (!src) return;
              blocks.push({ id: 'b' + ci + '_' + bi + '_' + li_i, ch: ci, tag: 'li', src: src });
            });
            return;
          }
          const src = inlineOf(el).trim();
          if (!src || !textOfMarkup(src)) return;
          blocks.push({ id: 'b' + ci + '_' + bi, ch: ci, tag: kind, src: src });
        });
      });
      return blocks;
    },
    chunksOf: function (blocks, maxChars) {
      maxChars = Math.max(400, maxChars || 2400);
      const chunks = [];
      let cur = null;
      blocks.forEach(function (b, i) {
        const len = b.src.length + 12;
        if (!cur || (cur.ids.length && cur.chars + len > maxChars)) { cur = { ids: [], chars: 0, first: i }; chunks.push(cur); }
        cur.ids.push(b.id); cur.chars += len;
      });
      return chunks;
    },
    plan: function (book, cfg) {
      const content = (E.BookFile && E.BookFile.contentOf(book)) || book.content;
      if (!content || !content.chapters) throw err('nocontent', 'El libro no tiene texto que traducir (solo se traducen libros de texto: EPUB, MOBI, FB2, TXT…).');
      const blocks = this.blocksOf(content, book.title);
      const chunks = this.chunksOf(blocks, cfg.block);
      let chars = 0; blocks.forEach(function (b) { chars += b.src.length; });
      const tokensIn = Math.round(chars / 3.5) + chunks.length * 220;
      const tokensOut = Math.round(chars / 3.2);
      const info = (E.OpenRouter && E.OpenRouter.modelInfo(cfg.model)) || null;
      let cost = null, free = false;
      if (info) {
        free = info.free;
        if (!info.free) cost = tokensIn * info.prompt + tokensOut * info.completion;
      }
      const minutes = Math.max(1, Math.round(chunks.length * 4 / 60));
      return { blocks: blocks, chunks: chunks, chars: chars, tokensIn: tokensIn, tokensOut: tokensOut, cost: cost, free: free, minutes: minutes };
    },

    stateOf: function (bookId) { return (E.S.translations || []).find(function (t) { return t.bookId === bookId; }) || null; },
    running: function (id) { const j = jobs[id]; return !!(j && j.running); },
    isRunning: function (id) { const j = jobs[id]; return !!(j && j.running && !j.paused && !j.cancelled); },

    /* ---------- iniciar / reanudar ---------- */
    start: function (bookId, opts) {
      opts = opts || {};
      const book = E.getBook(bookId);
      if (!book) return Promise.reject(err('nobook', 'Ese libro ya no está en tu estantería.'));
      const cfg = E.OpenRouter.config();
      const plan = this.plan(book, cfg);
      if (!plan.blocks.length) return Promise.reject(err('empty', 'El libro no tiene texto que traducir.'));
      let tr = this.stateOf(bookId);
      if (tr && !opts.fresh && tr.status === 'done' && tr.resultBookId && E.getBook(tr.resultBookId)) return Promise.resolve(tr);
      if (!tr || opts.fresh) {
        tr = {
          id: (tr && tr.id) || E.uid(), bookId: bookId, createdAt: Date.now(), updatedAt: Date.now(),
          model: cfg.model, target: cfg.target, style: cfg.style,
          status: 'pending', totalBlocks: plan.blocks.length, doneBlocks: 0, totalChunks: plan.chunks.length, doneChunks: 0,
          segments: {}, errors: {}, usage: { prompt: 0, completion: 0 }, resultBookId: (tr && tr.resultBookId) || null, lastError: ''
        };
      } else {
        tr.model = cfg.model || tr.model; tr.target = cfg.target; tr.style = cfg.style; tr.lastError = '';
      }
      E.S.translations = E.S.translations || [];
      const i0 = E.S.translations.findIndex(function (t) { return t.id === tr.id; });
      if (i0 >= 0) E.S.translations[i0] = tr; else E.S.translations.push(tr);   // en memoria ya: el panel de progreso la busca al abrirse
      E.saveTranslation(tr).catch(function () {});
      this._run(tr, book, plan).catch(function (e) { tr.status = 'error'; tr.lastError = (e && e.message) || 'Error'; save(tr); });
      return Promise.resolve(tr);
    },
    resume: function (id) {
      const tr = (E.S.translations || []).find(function (t) { return t.id === id; });
      if (!tr) return Promise.resolve(null);
      return this.start(tr.bookId, {});
    },
    pause: function (id) {
      const j = jobs[id];
      if (j) { j.paused = true; j.manual = true; }
      const tr = (E.S.translations || []).find(function (t) { return t.id === id; });
      if (tr && tr.status === 'running') { tr.status = 'paused'; save(tr); }
    },
    cancel: function (id) {
      const j = jobs[id];
      if (j) { j.cancelled = true; j.paused = false; }
      const tr = (E.S.translations || []).find(function (t) { return t.id === id; });
      if (tr) { tr.status = 'cancelled'; save(tr); }
      notify();
    },
    retryFailed: async function (id) {
      const tr = (E.S.translations || []).find(function (t) { return t.id === id; });
      if (!tr) return null;
      if (tr.status === 'done' && tr.resultBookId) {
        // se rehace el EPUB traducido: se quita el anterior para no dejar dos copias
        const old = E.getBook(tr.resultBookId);
        if (old) { try { await E.deleteBook(old.id); } catch (e) { /* nada */ } }
        tr.resultBookId = null;
        tr.status = 'paused';
      }
      tr.errors = {};
      tr.doneChunks = 0;
      return this.start(tr.bookId, {});
    },
    /* Al abrir la app: una traducción que se quedó «en marcha» pasa a pausada y se puede reanudar. */
    resumePending: function () {
      (E.S.translations || []).forEach(function (t) {
        if (t.status === 'running' || t.status === 'pending') { t.status = 'paused'; t.lastError = t.lastError || ''; E.saveTranslation(t).catch(function () {}); }
      });
    },
    _sleep: function (ms, job) {
      return new Promise(function (resolve) {
        const t0 = Date.now();
        const iv = setInterval(function () {
          if (job.cancelled || job.paused || Date.now() - t0 >= ms) { clearInterval(iv); resolve(); }
        }, 150);
      });
    },
    _sanitize: function (s) {
      let out = String(s || '');
      out = out.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      out = out.replace(/&lt;(\/?)(i|b)&gt;/gi, '<$1$2>');
      out = out.replace(/&lt;br\s*\/?&gt;/gi, ' ');
      out = out.replace(/&lt;a\s+href=(?:"([^"]*)"|'([^']*)')&gt;/gi, function (m, a, b) {
        const href = a || b || '';
        return /^https?:\/\//i.test(href) ? '<a href="' + href.replace(/"/g, '&quot;') + '">' : '';
      });
      out = out.replace(/&lt;\/a&gt;/gi, '</a>');
      // cualquier otra etiqueta que se haya colado se queda como texto escapado
      return out.trim();
    },
    _messages: function (chunk, blocks, prevText, nextText, cfg) {
      const lang = E.OpenRouter.langName(cfg.target);
      const style = E.OpenRouter.styleName(cfg.style);
      const sys = 'Eres un traductor literario profesional. Traduce al ' + lang + ' los párrafos del mensaje del usuario. Cada párrafo empieza por un marcador [[n]]. Estilo: ' + style + '.\n' +
        'Reglas:\n' +
        '1. Devuelve cada párrafo traducido precedido por el mismo marcador [[n]], en el mismo orden, separados por un salto de línea.\n' +
        '2. No añadas comentarios, títulos, numeración ni texto que no sea la traducción.\n' +
        '3. Conserva intactas las etiquetas <i>, </i>, <b>, </b>, <a href="..."> y </a>. No cambies las direcciones de los enlaces.\n' +
        '4. Si un párrafo ya está en ' + lang + ', devuélvelo tal cual.\n' +
        (cfg.glossary && cfg.glossary.trim() ? 'Glosario (respeta estas correspondencias):\n' + cfg.glossary.trim() + '\n' : '');
      let user = '';
      if (prevText) user += 'Contexto anterior (NO se traduce, solo sirve de ayuda):\n' + prevText + '\n\n';
      user += blocks.map(function (b) { return '[[' + b.idx + ']] ' + b.src; }).join('\n');
      if (nextText) user += '\n\nContexto siguiente (NO se traduce, solo sirve de ayuda):\n' + nextText;
      return [{ role: 'system', content: sys }, { role: 'user', content: user }];
    },
    _callChunk: async function (chunk, blocks, cfg, tr) {
      const items = chunk.ids.map(function (id, k) { const b = blocks.byId[id]; return { idx: id, src: b.src, k: k }; });
      // contexto: lo último antes del bloque y lo primero después
      let prevText = '', nextText = '';
      const firstPos = chunk.first, lastPos = chunk.first + chunk.ids.length - 1;
      if (cfg.ctxPrev > 0 && firstPos > 0) {
        let p = firstPos - 1, t = '';
        while (p >= 0 && t.length < cfg.ctxPrev) { t = blocks.list[p].src + ' ' + t; p--; }
        prevText = t.slice(-cfg.ctxPrev);
      }
      if (cfg.ctxNext > 0 && lastPos < blocks.list.length - 1) {
        let p = lastPos + 1, t = '';
        while (p < blocks.list.length && t.length < cfg.ctxNext) { t += ' ' + blocks.list[p].src; p++; }
        nextText = t.slice(0, cfg.ctxNext);
      }
      const messages = this._messages(chunk, items, prevText, nextText, cfg);
      const res = await E.OpenRouter.chat(messages, { model: tr.model, temperature: 0.15 });
      const text = res.text;
      const re = /\[\[([^\]]+)\]\]\s*/g;
      const marks = [];
      let m;
      while ((m = re.exec(text))) marks.push({ id: m[1].trim(), idx: m.index, end: re.lastIndex });
      const got = {};
      marks.forEach(function (mk, k) {
        const end = k + 1 < marks.length ? marks[k + 1].idx : text.length;
        got[mk.id] = text.slice(mk.end, end).trim();
      });
      const out = {};
      const missing = [];
      chunk.ids.forEach(function (id) {
        if (got[id] && got[id].length) out[id] = this._sanitize(got[id]); else missing.push(id);
      }, this);
      if (missing.length) throw err('parse', 'La respuesta del modelo no se pudo separar por párrafos (' + missing.length + ' sin traducir).');
      return { seg: out, usage: res.usage || null };
    },
    _run: async function (tr, book, plan) {
      const job = jobs[tr.id] = { paused: false, cancelled: false, running: true, waiting: false, manual: false };
      const cfg = E.OpenRouter.config();
      const list = plan.blocks, byId = {};
      list.forEach(function (b, i) { b.pos = i; byId[b.id] = b; });
      const chunks = plan.chunks.map(function (c) { return { ids: c.ids, chars: c.chars, first: c.first }; });
      tr.totalBlocks = list.length; tr.totalChunks = chunks.length;
      tr.status = 'running'; tr.lastError = '';
      await save(tr);
      let idx = 0;
      try {
        for (idx = 0; idx < chunks.length; idx++) {
          if (job.cancelled || job.paused) break;
          const chunk = chunks[idx];
          const pending = chunk.ids.filter(function (id) { return !tr.segments[id]; });
          if (!pending.length) { tr.doneChunks = Math.max(tr.doneChunks || 0, idx + 1); continue; }
          let attempt = 0, ok = false, lastErr = null;
          while (attempt <= cfg.retries) {
            if (job.cancelled || job.paused) break;
            try {
              const r = await this._callChunk(chunk, { list: list, byId: byId }, cfg, tr);
              Object.keys(r.seg).forEach(function (id) { tr.segments[id] = r.seg[id]; });
              if (r.usage) { tr.usage.prompt += r.usage.prompt_tokens || 0; tr.usage.completion += r.usage.completion_tokens || 0; }
              delete tr.errors[idx];
              ok = true; break;
            } catch (e) {
              lastErr = e || err('x', 'Error');
              if (e && (e.code === '402' || e.code === '401' || e.code === 'no_key' || e.code === 'no_model' || e.code === 'model' || e.code === 'crypto')) {
                job.paused = true; tr.lastError = e.message; break;
              }
              if (e && e.code === '429') {
                const wait = Math.min(60, Math.max(e.retryAfter || 0, 4 * (attempt + 1)));
                job.waiting = true; tr.waitUntil = Date.now() + wait * 1000; notify();
                await this._sleep(wait * 1000, job);
                job.waiting = false; tr.waitUntil = 0;
                attempt++; continue;
              }
              attempt++;
              if (attempt <= cfg.retries) await this._sleep(Math.min(4000, 700 * attempt), job);
            }
          }
          if (job.cancelled || job.paused) break;
          if (!ok && lastErr) tr.errors[idx] = lastErr.message || 'Error';
          tr.doneBlocks = list.filter(function (b) { return !!tr.segments[b.id]; }).length;
          tr.doneChunks = idx + 1;
          await save(tr);
        }
      } catch (e) {
        tr.lastError = (e && e.message) || 'Error inesperado';
      }
      job.running = false;
      if (job.cancelled) { tr.status = 'cancelled'; await save(tr); return; }
      if (job.paused) { tr.status = 'paused'; if (!tr.lastError && job.manual) tr.lastError = ''; await save(tr); return; }
      tr.doneBlocks = list.filter(function (b) { return !!tr.segments[b.id]; }).length;
      const failed = Object.keys(tr.errors || {}).length;
      if (failed && tr.doneBlocks === 0) { tr.status = 'error'; tr.lastError = tr.errors[Object.keys(tr.errors)[0]] || 'No se pudo traducir ningún bloque.'; await save(tr); return; }
      tr.status = 'building'; tr.doneChunks = chunks.length; await save(tr);
      try {
        const nb = await this.buildEpub(tr, book, list);
        tr.resultBookId = nb.id; tr.status = 'done'; tr.lastError = failed ? ('Se han quedado ' + failed + ' ' + E.plural(failed, 'bloque', 'bloques') + ' sin traducir; el libro se ha creado con el texto original en esos párrafos.') : '';
        await save(tr);
        if (E.toast) E.toast('«' + nb.title + '» traducido y añadido a tu estantería', { action: 'Ver', ms: 6000, onAction: function () { E.Router.go('ficha', { id: nb.id }); } });
      } catch (e) {
        tr.status = 'error'; tr.lastError = 'No se pudo crear el EPUB traducido: ' + ((e && e.message) || 'error');
        await save(tr);
      }
    },

    /* ---------- EPUB traducido ---------- */
    _wrapBlock: function (tag, html) {
      if (tag === 'h2') return '<h2>' + html + '</h2>';
      if (tag === 'blockquote') return '<blockquote><p>' + html + '</p></blockquote>';
      if (tag === 'li') return '<li>' + html + '</li>';
      return '<p>' + html + '</p>';
    },
    buildEpub: async function (tr, book, blocks) {
      const self = this;
      if (!window.JSZip) throw new Error('No se pudo cargar el generador de EPUB.');
      const content = (E.BookFile && E.BookFile.contentOf(book)) || book.content || {};
      const chapters = content.chapters || [];
      const target = tr.target || 'es';
      const langName = E.OpenRouter.langName(target);
      const transTitle = (tr.segments['booktitle'] && textOfMarkup(tr.segments['booktitle'])) || (book.title + ' (' + langName + ')');
      const zip = new JSZip();
      zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
      zip.folder('META-INF').file('container.xml',
        '<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
      const oebps = zip.folder('OEBPS');
      oebps.file('style.css', 'body{font-family:serif;line-height:1.55;margin:5%}h1{font-size:1.5em;margin:1.2em 0 .8em}h2{font-size:1.15em;margin:1.1em 0 .6em}p{margin:0 0 .75em;text-align:justify;text-indent:1.2em}blockquote{margin:.8em 1.4em;font-style:italic}ul{margin:.6em 0 .8em 1.3em}');
      const files = [], titles = [];
      let anyErr = 0;
      chapters.forEach(function (c, ci) {
        const t = (tr.segments['t' + ci] && textOfMarkup(tr.segments['t' + ci])) || c.title || ('Capítulo ' + (ci + 1));
        titles.push(t);
        let body = '';
        let inList = false;
        blocks.forEach(function (b) {
          if (b.ch !== ci || b.tag === 'h1') return;
          let html = tr.segments[b.id];
          if (html == null) { html = E.esc(b.src).replace(/&lt;i&gt;/g, '<i>').replace(/&lt;\/i&gt;/g, '</i>').replace(/&lt;b&gt;/g, '<b>').replace(/&lt;\/b&gt;/g, '</b>'); anyErr++; }
          if (b.tag === 'li') {
            if (!inList) { body += '<ul>'; inList = true; }
            body += self._wrapBlock('li', html);
            return;
          }
          if (inList) { body += '</ul>'; inList = false; }
          body += self._wrapBlock(b.tag, html);
        }, self);
        if (inList) body += '</ul>';
        const fn = 'ch' + String(ci + 1).padStart(3, '0') + '.xhtml';
        files.push({ fn: fn, id: 'c' + (ci + 1), title: t });
        oebps.file(fn, '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="' + target + '" lang="' + target + '"><head><meta charset="utf-8"/><title>' + E.esc(t) + '</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body><section class="chapter"><h1>' + E.esc(t) + '</h1>' + body + '</section></body></html>');
      });
      // navegación (EPUB3) e índice NCX (compatibilidad)
      oebps.file('nav.xhtml', '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="' + target + '" lang="' + target + '"><head><meta charset="utf-8"/><title>Índice</title></head><body><nav epub:type="toc" id="toc"><h1>Índice</h1><ol>' +
        files.map(function (f) { return '<li><a href="' + f.fn + '">' + E.esc(f.title) + '</a></li>'; }).join('') + '</ol></nav></body></html>');
      const uid = 'urn:uuid:' + tr.id + '-' + (book.id || 'libro');
      const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
      oebps.file('toc.ncx', '<?xml version="1.0" encoding="utf-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="' + E.esc(uid) + '"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head><docTitle><text>' + E.esc(transTitle) + '</text></docTitle><navMap>' +
        files.map(function (f, i) { return '<navPoint id="np' + (i + 1) + '" playOrder="' + (i + 1) + '"><navLabel><text>' + E.esc(f.title) + '</text></navLabel><content src="' + f.fn + '"/></navPoint>'; }).join('') + '</navMap></ncx>');
      oebps.file('content.opf', '<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="' + target + '" prefix="rendition: http://www.idpf.org/vocab/rendition/#">' +
        '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">' +
        '<dc:identifier id="uid">' + E.esc(uid) + '</dc:identifier>' +
        '<dc:title>' + E.esc(transTitle) + '</dc:title>' +
        '<dc:language>' + target + '</dc:language>' +
        (book.author ? '<dc:creator>' + E.esc(book.author) + '</dc:creator>' : '') +
        '<dc:source>' + E.esc(book.title || '') + '</dc:source>' +
        '<dc:description>' + E.esc('Traducción automática al ' + langName + ' de «' + (book.title || '') + '»' + (book.author ? ', de ' + book.author : '') + '. Generada con Estante y OpenRouter (' + (tr.model || '') + ').') + '</dc:description>' +
        '<meta property="dcterms:modified">' + modified + '</meta>' +
        '</metadata><manifest>' +
        '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' +
        '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>' +
        '<item id="css" href="style.css" media-type="text/css"/>' +
        files.map(function (f) { return '<item id="' + f.id + '" href="' + f.fn + '" media-type="application/xhtml+xml"/>'; }).join('') +
        '</manifest><spine toc="ncx">' +
        files.map(function (f) { return '<itemref idref="' + f.id + '"/>'; }).join('') +
        '</spine></package>');
      const u8 = await zip.generateAsync({ type: 'uint8array', mimeType: 'application/epub+zip' });
      const fname = (String(book.title || 'Libro').replace(/[\\/:*?"<>|]/g, '').slice(0, 60) || 'Libro') + ' (' + langName + ').epub';
      let file;
      try { file = new File([u8], fname, { type: 'application/epub+zip' }); }
      catch (e) { file = new Blob([u8], { type: 'application/epub+zip' }); file.name = fname; }
      const r = await E.importBookFile(file, {});
      if (r.status !== 'ok' && r.status !== 'linked' && r.status !== 'dup') throw new Error(r.error || 'No se pudo añadir el EPUB traducido.');
      const nb = r.book;
      nb.originalBookId = book.id;
      nb.language = target;
      nb.title = transTitle;
      nb.translatedWith = tr.model || '';
      if (!nb.coverBlob && book.coverBlob) { nb.coverBlob = book.coverBlob; nb._coverUrl = ''; }
      if (!nb.author && book.author) nb.author = book.author;
      nb.tags = Array.isArray(book.tags) ? book.tags.slice() : [];
      if (book.genre && !nb.genre) nb.genre = book.genre;
      if (book.synopsis && !nb.synopsis) nb.synopsis = book.synopsis;
      await E.putBook(nb);
      return nb;
    },
    /* Panel de progreso de la traducción de un libro: barra, pausa, reanudar, cancelar, reintentar y errores. */
    openPanel: function (bookId) {
      const book = E.getBook(bookId);
      const tr0 = this.stateOf(bookId);
      if (!book || !tr0) return null;
      const self = this;
      const sh = E.openSheet('<div class="sheet-head"><h2 class="serif">Traducción</h2><button class="close" data-close aria-label="Cerrar">' + E.ic('x') + '</button></div><div id="trPanel"></div><div class="sheet-foot tr-foot" id="trFoot"></div>', { cls: 'tr-panel', onClose: function () { listener = null; panelOpen = null; } });
      if (!sh) return null;
      panelOpen = bookId;
      const box = sh.el.querySelector('#trPanel'), foot = sh.el.querySelector('#trFoot');
      function render() {
        const tr = self.stateOf(bookId);
        if (!tr || !box.isConnected) return;
        const job = jobs[tr.id] || {};
        const pct = tr.totalChunks ? Math.round(tr.doneChunks / tr.totalChunks * 100) : 0;
        const st = tr.status;
        let stTxt = 'En pausa';
        if (st === 'running') stTxt = job.waiting ? 'Esperando al servicio (límite de peticiones)…' : 'Traduciendo…';
        else if (st === 'building') stTxt = 'Montando el EPUB traducido…';
        else if (st === 'done') stTxt = 'Traducción terminada';
        else if (st === 'cancelled') stTxt = 'Traducción cancelada';
        else if (st === 'error') stTxt = 'En pausa por un error';
        else if (st === 'paused') stTxt = 'En pausa';
        const errs = Object.keys(tr.errors || {}).map(function (k) { return { k: k, e: tr.errors[k] }; });
        const failed = (tr.totalChunks || 0) - (tr.doneChunks || 0);
        const usage = tr.usage || {};
        box.innerHTML =
          '<div class="tr-book"><b class="serif">' + E.esc(book.title || 'Libro') + '</b><small>' + E.esc(E.OpenRouter.langName(tr.target)) + ' · ' + E.esc(tr.model || '') + '</small></div>' +
          '<div class="trbar"><span style="width:' + pct + '%"></span></div>' +
          '<div class="tr-stat"><span>' + pct + ' %</span><span>' + (tr.doneBlocks || 0) + ' de ' + (tr.totalBlocks || 0) + ' párrafos</span></div>' +
          '<p class="tr-status' + (st === 'error' || errs.length ? ' bad' : '') + '">' + E.esc(stTxt) + '</p>' +
          (tr.lastError ? '<p class="tr-last">' + E.esc(tr.lastError) + '</p>' : '') +
          (job.waiting && tr.waitUntil ? '<p class="tr-last">Nueva prueba en unos ' + Math.max(1, Math.ceil((tr.waitUntil - Date.now()) / 1000)) + ' s.</p>' : '') +
          '<div class="tr-meta"><span>' + (tr.doneChunks || 0) + '/' + (tr.totalChunks || 0) + ' bloques</span>' + ((usage.prompt || usage.completion) ? '<span>' + ((usage.prompt || 0) + (usage.completion || 0)) + ' tokens</span>' : '') + '</div>' +
          (errs.length ? '<div class="tr-errs"><small>Errores por bloque (' + errs.length + ')</small>' + errs.slice(0, 8).map(function (x) { return '<p><b>Bloque ' + (parseInt(x.k, 10) + 1) + ':</b> ' + E.esc(x.e && x.e.message ? x.e.message : String(x.e)) + '</p>'; }).join('') + (errs.length > 8 ? '<p>… y ' + (errs.length - 8) + ' más</p>' : '') + '</div>' : '') +
          (st === 'done' && failed > 0 ? '<p class="tr-last">Quedaron ' + failed + ' bloques sin traducir; se han dejado en el idioma original.</p>' : '') +
          '<p class="tr-hint">Puedes cerrar la app: la traducción se guarda bloque a bloque y continúa donde se quedó.</p>';
        const running = !!(job.running && !job.paused && !job.cancelled);
        let btns = '';
        if (running) btns += '<button class="btn-ghost" data-tr="pause">' + E.ic('pause') + ' Pausar</button>';
        else if (st !== 'done' && st !== 'cancelled') btns += '<button class="btn-primary" data-tr="resume">' + E.ic('play') + ' Reanudar</button>';
        if (errs.length && !running && st !== 'done') btns += '<button class="btn-ghost" data-tr="retry">' + E.ic('refresh') + ' Reintentar fallidos</button>';
        if (tr.resultBookId && E.getBook(tr.resultBookId)) btns += '<button class="btn-ghost" data-tr="open">' + E.ic('bookopen') + ' Abrir el libro traducido</button>';
        if (running || st === 'paused' || st === 'error') btns += '<button class="btn-ghost danger" data-tr="cancel">' + E.ic('x') + ' Cancelar</button>';
        foot.innerHTML = btns || '<button class="btn-ghost" data-close>Cerrar</button>';
        foot.querySelectorAll('[data-tr]').forEach(function (b) {
          b.addEventListener('click', function () {
            const a = b.dataset.tr;
            if (a === 'pause') self.pause(tr.id);
            else if (a === 'resume') self.resume(tr.id);
            else if (a === 'retry') self.retryFailed(tr.id);
            else if (a === 'cancel') self.cancel(tr.id);
            else if (a === 'open') { sh.close(); E.openReader(tr.resultBookId); }
            render();
          });
        });
      }
      listener = render;
      render();
      return sh;
    }
  };
})();
