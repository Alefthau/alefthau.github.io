/* Estante · biblioteca de ejemplo: siete novelas completas, como EPUB reales (v1.5)
   El texto de cada novela vive en js/demo/<id>.js (window.EstanteDemo[id]); aquí está
   la ficha de cada una y se construye el EPUB (portada, prólogo, capítulos, índice y sinopsis). */
(function () {
  'use strict';
  const E = window.Estante;

  /* 1 = muestras cortas (hasta 1.4); 2 = novelas completas con prólogo (1.5) */
  const DEMO_VERSION = 2;

  /* números romanos (hasta 99) para los capítulos */
  function roman(n) {
    const t = [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let s = '', x = Math.max(1, Math.floor(n) || 1);
    for (let i = 0; i < t.length; i++) { while (x >= t[i][0]) { s += t[i][1]; x -= t[i][0]; } }
    return s;
  }

  const DEMO = [
    {
      id: 'faro', file: 'El faro de invierno.epub', title: 'El faro de invierno', author: 'Mara Villalba', publisher: 'Editorial Bruma', year: '2024', genre: 'Novela',
      synopsis: 'En un cabo azotado por el viento, Inés aprende de su abuelo, el último farero, que la luz no es para los barcos: es para quien mira desde tierra.',
      rating: 4, status: 'leyendo', progressChapter: 6, progressTitle: 'La luz de poniente',
      note: 'Lenta y luminosa. La relación del farero con Inés me ha recordado a las tardes de invierno en casa de mi abuela. Quiero volver a leer el final.'
    },
    {
      id: 'sal', file: 'La sal de los mapas.epub', title: 'La sal de los mapas', author: 'Inés Cordero', publisher: 'Libros del Norte', year: '2023', genre: 'Novela',
      synopsis: 'Tomás dibuja costas que nunca ha visto hasta que un mapa antiguo le obliga a comprobar si existe el Mar de la Sal.',
      rating: 4, status: 'leyendo', progressChapter: 1, progressTitle: 'La travesía'
    },
    {
      id: 'cartas', file: 'Cartas a una desconocida.epub', title: 'Cartas a una desconocida', author: 'Julián Andrade', publisher: 'Editorial Bruma', year: '2022', genre: 'Novela',
      synopsis: 'Un hombre escribe cada tarde a una desconocida desde una mesa junto a la ventana. Ella, sin nombre, contesta.',
      rating: 5, status: 'leido'
    },
    {
      id: 'taller', file: 'El taller de las horas.epub', title: 'El taller de las horas', author: 'Tomás Relancio', publisher: 'Papel de Lino', year: '2025', genre: 'Novela',
      synopsis: 'En la calle de los plateros hay un taller que arregla relojes y, según dicen, también tardes.',
      rating: 4, status: 'proximo'
    },
    {
      id: 'casa', file: 'La casa junto al muelle.epub', title: 'La casa junto al muelle', author: 'Clara Benet', publisher: 'Libros del Norte', year: '2024', genre: 'Novela',
      synopsis: 'Una casa que todos creen vacía enciende sus luces cada noche, a la misma hora, al final del muelle.',
      rating: 4, status: 'porleer'
    },
    {
      id: 'cuaderno', file: 'Cuaderno de lluvia.epub', title: 'Cuaderno de lluvia', author: 'Elvira Sanz', publisher: 'Papel de Lino', year: '2025', genre: 'Diario',
      synopsis: 'Un cuaderno de cubierta verde y esquinas dobladas en el que se anota lo que no se quiere olvidar.',
      rating: 5, status: 'leyendo', progressChapter: 1, progressTitle: 'Los cuadrados de la ventana'
    },
    {
      id: 'domingos', file: 'Los domingos de agosto.epub', title: 'Los domingos de agosto', author: 'Mateo Ledesma', publisher: 'Editorial Bruma', year: '2021', genre: 'Novela',
      synopsis: 'Agosto era el mes de los domingos largos, de las casas cerradas a las cuatro y de la ropa tendida que olía a campo.',
      rating: 3, status: 'leido'
    }
  ];

  function esc(s) { return E.esc(s); }
  function pause(ms) { return new Promise(function (r) { setTimeout(r, ms || 0); }); }
  function setBoot(msg) {
    try {
      const el = document.querySelector('#boot .boot-sub');
      if (el) el.textContent = msg;
    } catch (e) { /* nada */ }
  }

  /* texto de la novela (js/demo/<id>.js) → entradas del EPUB: prólogo primero, luego los capítulos */
  function entriesOf(d) {
    const all = window.EstanteDemo || {};
    const s = all[d.id];
    if (!s || !s.chapters || !s.chapters.length) return null;
    const list = [];
    if (s.prologo && s.prologo.length) list.push({ href: 'prologo.xhtml', kicker: 'Prólogo', title: 'Prólogo', paras: s.prologo });
    s.chapters.forEach(function (ch, i) {
      list.push({ href: 'ch' + (i + 1) + '.xhtml', kicker: 'Capítulo ' + roman(i + 1), title: ch.title, paras: ch.paras });
    });
    return list;
  }

  function chapterXhtml(ch) {
    const kicker = ch.kicker ? '<p class="kicker">' + esc(ch.kicker) + '</p>' : '';
    return '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="es" lang="es"><head><meta charset="utf-8"/><title>' + esc(ch.title) + '</title></head><body><section>' + kicker + '<h1>' + esc(ch.title) + '</h1>' + ch.paras.map(function (p) { return '<p>' + esc(p).replace(/\[i\](.*?)\[\/i\]/g, '<em>$1</em>') + '</p>'; }).join('') + '</section></body></html>';
  }

  async function buildEpub(d, list) {
    const zip = new JSZip();
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    zip.file('META-INF/container.xml', '<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
    const coverSvg = await (await fetch('covers/' + d.id + '.svg')).text();
    zip.file('OEBPS/cover.svg', coverSvg);
    list.forEach(function (c) { zip.file('OEBPS/' + c.href, chapterXhtml(c)); });
    const navItems = list.map(function (c) { return '<li><a href="' + c.href + '">' + esc(c.kicker) + '</a></li>'; }).join('');
    zip.file('OEBPS/nav.xhtml', '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="es" lang="es"><head><meta charset="utf-8"/><title>Índice</title></head><body><nav epub:type="toc" id="toc"><h1>Índice</h1><ol>' + navItems + '</ol></nav></body></html>');
    const manifest = list.map(function (c) { return '<item id="' + c.href.replace('.xhtml', '') + '" href="' + c.href + '" media-type="application/xhtml+xml"/>'; }).join('') +
      '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="cover" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/>';
    const spine = list.map(function (c) { return '<itemref idref="' + c.href.replace('.xhtml', '') + '"/>'; }).join('');
    zip.file('OEBPS/content.opf', '<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="es"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:uuid:estante-' + d.id + '</dc:identifier><dc:title>' + esc(d.title) + '</dc:title><dc:creator>' + esc(d.author) + '</dc:creator><dc:publisher>' + esc(d.publisher) + '</dc:publisher><dc:date>' + d.year + '-01-01</dc:date><dc:language>es</dc:language><dc:subject>' + esc(d.genre) + '</dc:subject><dc:description>' + esc(d.synopsis) + '</dc:description><meta property="dcterms:modified">2026-12-25T10:00:00Z</meta><meta name="cover" content="cover"/></metadata><manifest>' + manifest + '</manifest><spine>' + spine + '</spine></package>');
    return await zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
  }

  /* construye el EPUB de la novela y lo lee como lo leería la app */
  async function prepare(d) {
    const list = entriesOf(d);
    if (!list) return null;
    const blob = await buildEpub(d, list);
    const file = new File([blob], d.file, { type: 'application/epub+zip' });
    let res;
    try { res = await E.Parsers.parse(await file.arrayBuffer(), file.name); } catch (e) { console.warn('demo epub', d.id, e); return null; }
    if (!res || !res.content || !res.content.chapters || !res.content.chapters.length) return null;
    /* el prólogo es la primera entrada, con su antetítulo «Prólogo» */
    if (res.content.chapters[0].title === 'Prólogo') res.content.chapters[0].kicker = 'Prólogo';
    return { file: file, res: res };
  }

  /* ---------- progreso ---------- */
  function chapterWords(c) {
    return Math.max(1, E.wordCount(E.htmlToText(c.html || '')) + E.wordCount(c.title || '') + E.wordCount(c.kicker || ''));
  }
  function offsetOf(chs) { return chs && chs.length && chs[0].title === 'Prólogo' ? 1 : 0; }
  /* la novela completa inserta capítulos nuevos entre los de la muestra: el capítulo en el que
     alguien estaba se busca por su título y, si no aparece, se desplaza por el prólogo */
  function indexOfTitle(chs, title, from) {
    const t = String(title || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!t) return -1;
    for (let i = Math.max(0, from || 0); i < chs.length; i++) {
      if (String(chs[i].title || '').replace(/\s+/g, ' ').trim().toLowerCase() === t) return i;
    }
    return -1;
  }
  function chapterIndexFor(chs, d) {
    const off = offsetOf(chs);
    const byTitle = indexOfTitle(chs, d.progressTitle, off);
    if (byTitle >= 0) return byTitle;
    return Math.min(chs.length - 1, (d.progressChapter || 0) + off);
  }
  function progressAt(chs, idx, frac) {
    idx = E.clamp(idx, 0, Math.max(0, chs.length - 1));
    frac = E.clamp(frac || 0, 0, 1);
    let before = 0, total = 0;
    for (let i = 0; i < chs.length; i++) { const w = chapterWords(chs[i]); if (i < idx) before += w; total += w; }
    const pct = Math.round(E.clamp((before + chapterWords(chs[idx]) * frac) / Math.max(1, total), 0, 1) * 100);
    /* ~132 palabras por página: lo medido en pantalla de móvil (390×844) con el tamaño por defecto (20 px) */
    const est = Math.max(4, Math.ceil(total / 132));
    return { percent: pct, page: Math.max(1, Math.round(pct / 100 * est)), total: est, chapter: idx, chapterTitle: chs[idx].title, chapterNum: idx + 1, loc: { chapter: idx, frac: frac } };
  }

  /* ---------- migración de las muestras cortas (1.3/1.4) a las novelas completas ---------- */
  async function migrate() {
    let changed = false;
    for (let i = 0; i < DEMO.length; i++) {
      const d = DEMO[i];
      const b = E.S.books.filter(function (x) { return x.fileName === d.file; })[0];
      if (!b || !b.content || b.content.type !== 'reflow' || !b.content.chapters || !b.content.chapters.length) continue;
      try {
        const pr = await prepare(d);
        if (!pr) continue;
        const chs = pr.res.content.chapters;
        const off = offsetOf(chs);
        /* dónde estaba leyendo (el índice antiguo no contaba con el prólogo) */
        let oldCh = null, frac = 0, oldTitle = '';
        if (b.progress && typeof b.progress.chapter === 'number') {
          oldCh = E.clamp(b.progress.chapter, 0, Math.max(0, b.content.chapters.length - 1));
          frac = (b.progress.loc && typeof b.progress.loc.frac === 'number') ? b.progress.loc.frac : 0;
          oldTitle = b.progress.chapterTitle || (b.content.chapters[oldCh] && b.content.chapters[oldCh].title) || '';
        }
        b.fileBlob = pr.file;
        b.fileSize = pr.file.size;
        b.format = pr.res.format || 'epub';
        b.content = pr.res.content;
        if (pr.res.coverBlob) { b.coverBlob = pr.res.coverBlob; b._coverUrl = ''; }
        b.title = d.title; b.author = d.author; b.authors = [d.author];
        b.publisher = d.publisher; b.year = d.year; b.genre = d.genre; b.language = 'es';
        b.synopsis = d.synopsis;
        b.meta = Object.assign({}, b.meta || {}, { pages: 0 });
        b.missing = false;
        if (E.BookFile) E.BookFile.forget(b.id);
        if (oldCh !== null) {
          let idx = indexOfTitle(chs, oldTitle, off);
          if (idx < 0) idx = Math.min(chs.length - 1, oldCh + off);
          b.progress = Object.assign(progressAt(chs, idx, frac), { updatedAt: (b.progress && b.progress.updatedAt) || Date.now() });
        }
        if (b.bookmark && typeof b.bookmark.chapter === 'number') {
          let bi = indexOfTitle(chs, b.bookmark.label, off);
          if (bi < 0) bi = Math.min(chs.length - 1, b.bookmark.chapter + off);
          b.bookmark.chapter = bi;
          b.bookmark.label = chs[bi] ? chs[bi].title : (b.bookmark.label || '');
        }
        await E.putBook(b);
        changed = true;
      } catch (e) { console.warn('migrar demo', d.id, e); }
    }
    return changed;
  }

  E.Seed = {
    version: DEMO_VERSION,
    run: async function () {
      const done = await E.DB.kvGet('seeded', false);
      if (done) {
        /* instalación existente: ¿tiene todavía las muestras cortas? */
        const v = await E.DB.kvGet('demoVersion', 1);
        if (v >= DEMO_VERSION) return false;
        setBoot('Actualizando los libros de ejemplo…');
        await pause(20);
        const changed = await migrate();
        await E.DB.kvSet('demoVersion', DEMO_VERSION);
        return changed;
      }
      const base = Date.now() - 1000 * 60 * 60 * 24 * 30;
      const order = ['faro', 'domingos', 'cuaderno', 'casa', 'taller', 'cartas', 'sal'];
      for (let i = 0; i < DEMO.length; i++) {
        const d = DEMO[i];
        setBoot('Preparando tu estantería… ' + (i + 1) + ' de ' + DEMO.length);
        await pause(16);
        try {
          const pr = await prepare(d);
          if (!pr) { console.warn('demo sin texto', d.id); continue; }
          const res = await E.importBookFile(pr.file, { silent: true, parsed: pr.res });
          if (res && res.book) {
            const b = res.book;
            b.status = d.status;
            b.rating = d.rating;
            b.genre = d.genre;
            b.synopsis = d.synopsis;
            b.note = d.note || '';
            b.addedAt = base + order.indexOf(d.id) * 86400000;
            b.updatedAt = b.addedAt;
            const chs = b.content.chapters;
            if (d.progressChapter) {
              const idx = chapterIndexFor(chs, d);
              const ts = d.id === 'faro' ? Date.now() - 60000 : b.addedAt;
              b.progress = Object.assign(progressAt(chs, idx, 0), { updatedAt: ts });
              b.lastReadAt = ts;
            }
            if (d.status === 'leyendo' && !b.progress) {
              b.progress = { percent: 3, page: 1, total: Math.max(12, Math.ceil(chapterWords(chs[0]) * chs.length / 132 * 0.03)), chapter: 0, chapterTitle: chs[0].title, chapterNum: 1, loc: { chapter: 0, frac: 0 }, updatedAt: b.addedAt };
              b.lastReadAt = b.addedAt;
            }
            await E.putBook(b);
          }
        } catch (e) { console.warn('demo', d.id, e); }
      }
      /* Diario y notas de ejemplo (los del diseño) */
      try {
        if (!E.S.journal.length) {
          const IC = '<svg class="ic"><use href="#i-check"/></svg>';
          const h = [
            '<p>Este año he pedido pocas cosas: un cuaderno nuevo, <strong>tiempo para leer</strong> y que la casa de mamá huela a leña como antes.</p>',
            '<p class="h"><strong>Lo que quiero terminar esta semana</strong></p>',
            '<ul class="bul"><li>Terminar <em>El faro de invierno</em> antes de Nochevieja.</li><li>Escribir a la editorial por la traducción de <em>Cartas a una desconocida</em>.</li><li>Devolver los libros de la biblioteca.</li></ul>',
            '<blockquote>«Un lector vive mil vidas antes de morir. Quien no lee, sólo vive una», escribió el viejo farero.</blockquote>',
            '<p class="h"><strong>Para la maleta</strong></p>',
            '<ul class="chk"><li class="done"><span class="box">' + IC + '</span><span class="lbl">El faro de invierno</span></li><li class="done"><span class="box">' + IC + '</span><span class="lbl">Cuaderno de lluvia</span></li><li><span class="box">' + IC + '</span><span class="lbl">Cargador del lector</span></li></ul>',
            '<p class="h"><strong>¿Qué leo al volver?</strong></p>',
            '<ul class="rad"><li><span class="dot"><i></i></span><span class="lbl">La sal de los mapas</span></li><li class="sel"><span class="dot"><i></i></span><span class="lbl">El taller de las horas</span></li><li><span class="dot"><i></i></span><span class="lbl">Los domingos de agosto</span></li></ul>',
            '<div class="tabline"><span>Páginas leídas este mes</span><span class="gap"></span><span class="num">412</span></div>'
          ].join('');
          const t0 = new Date(2026, 11, 25, 23, 40).getTime();
          await E.saveJournal({ id: 'j-nochebuena', title: 'Nochebuena entre libros', html: h, date: '2026-12-25', time: '23:40', createdAt: t0, updatedAt: t0 });
          const t1 = new Date(2026, 11, 21, 22, 15).getTime();
          await E.saveJournal({ id: 'j-dominical', title: 'Domingo de lluvia y manta', html: '<p>Ha llovido todo el día. He leído tres capítulos seguidos sin mirar el móvil y he dormido la siesta más larga del año.</p><p class="h"><strong>Lo que me llevo de hoy</strong></p><ul class="bul"><li>Leer despacio también es leer.</li><li>El té con miel arregla casi cualquier tarde.</li></ul>', date: '2026-12-21', time: '22:15', createdAt: t1, updatedAt: t1 });
        }
        if (!E.S.notes.length) {
          const t2 = new Date(2026, 11, 20, 19, 5).getTime();
          await E.saveNote({ id: 'n-citas', title: 'Citas para no olvidar', html: '<blockquote>«Un faro no es una luz: es una promesa.»</blockquote><p>Mara Villalba, <em>El faro de invierno</em></p><blockquote>«Leer es viajar sin mover los pies.»</blockquote><p>Apuntada en la última página de <em>Cartas a una desconocida</em>.</p>', createdAt: t2, updatedAt: t2 });
          const t3 = new Date(2026, 11, 18, 12, 30).getTime();
          await E.saveNote({ id: 'n-lista', title: 'Para pedir a la biblioteca', html: '<ul class="chk"><li class="done"><span class="box"><svg class="ic"><use href="#i-check"/></svg></span><span class="lbl">El taller de las horas</span></li><li><span class="box"><svg class="ic"><use href="#i-check"/></svg></span><span class="lbl">Cuaderno de lluvia</span></li><li><span class="box"><svg class="ic"><use href="#i-check"/></svg></span><span class="lbl">La casa junto al muelle</span></li></ul><div class="tabline"><span>Presupuesto del mes</span><span class="gap"></span><span class="num">25 €</span></div>', createdAt: t3, updatedAt: t3 });
        }
      } catch (e) { console.warn('seed diario', e); }
      await E.DB.kvSet('demoVersion', DEMO_VERSION);
      await E.DB.kvSet('seeded', true);
      return true;
    }
  };
})();
