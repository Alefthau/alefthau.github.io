/* Estante · biblioteca de ejemplo (los libros de los diseños), como EPUB reales */
(function () {
  'use strict';
  const E = window.Estante;

  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  const DEMO = [
    {
      id: 'faro', file: 'El faro de invierno.epub', title: 'El faro de invierno', author: 'Mara Villalba', publisher: 'Editorial Bruma', year: '2024', genre: 'Novela',
      synopsis: 'En un cabo azotado por el viento, Inés aprende de su abuelo, el último farero, que la luz no es para los barcos: es para quien mira desde tierra.',
      rating: 4, status: 'leyendo', progressChapter: 6,
      note: 'Lenta y luminosa. La relación del farero con Inés me ha recordado a las tardes de invierno en casa de mi abuela. Quiero volver a leer el final.',
      chapters: [
        { title: 'La torre y la marea', paras: [
          'El cabo se terminaba en un puñado de rocas y, sobre ellas, la torre blanca que llevaba cien años mirando al mar. Inés subió los ciento cuarenta escalones como quien sube los peldaños de su propia casa: sin mirar, contando.',
          'Desde arriba, el agua era un paño gris que se movía despacio. Aquel diciembre el viento había cambiado de humor y traía olores de tierra mojada, como si el mar se hubiera ido a pasear por los prados.',
          '—Va a nevar —dijo el abuelo, sin levantar la vista de la lámpara—. Los faros lo saben antes que los hombres.',
          'Inés no le creyó. Tenía quince años y creía que las cosas sólo pasaban cuando ella las veía pasar.'
        ] },
        { title: 'El cuaderno del abuelo', paras: [
          'El cuaderno tenía la cubierta de hule verde y un olor a tabaco viejo que se quedaba en los dedos. El abuelo escribía en él cada noche, después de encender la luz, con una letra menuda que parecía hecha de hormigas ordenadas.',
          'Inés lo había hojeado a escondidas muchas veces. No había historias: había fechas, horas, direcciones de viento y frases sueltas que no parecían de nadie.',
          '—¿Qué escribes? —le preguntó una vez.',
          '—Lo que veo. Un farero que escribe lo que siente acaba inventando.'
        ] },
        { title: 'Diciembre en el cabo', paras: [
          'El pueblo quedaba a media hora de cuesta, siete casas y una tienda que también hacía de estafeta. En diciembre, los caminos se cerraban y el cabo se convertía en una isla con la torre por campanario.',
          'La madre de Inés le mandaba cartas cada quince días. Decían siempre lo mismo: que estudiara, que no se enfriara, que no molestara al abuelo. Inés las leía junto a la ventana, oyendo cómo el viento empujaba los cristales, y las guardaba en la caja de las galletas.',
          'Esa tarde, la caja se había llenado. Tuvo que poner las cartas nuevas debajo del cuaderno verde, donde el abuelo no las viera.'
        ] },
        { title: 'La llave de hierro', paras: [
          'La llave de la torre pesaba más de lo que parecía. Era de hierro negro, con un aro grande y dos dientes gastados, y sólo abría la puerta baja, la que daba al cuarto de la maquinaria.',
          '—Cuando yo no esté, será tuya —dijo el abuelo, y se la puso en la palma de la mano como quien entrega una brasa.',
          'Inés cerró los dedos alrededor del metal frío. No dijo nada. Fuera, la marea subía por las rocas con un ruido de sábanas que se arrastran.'
        ] },
        { title: 'Cartas sin remite', paras: [
          'En el buzón apareció una carta que no era de su madre. El sobre estaba escrito a máquina y no llevaba remitente, sólo el nombre del abuelo y la dirección del faro: «Cabo de San Esteban, torre. El último».',
          'El abuelo la leyó dos veces, muy despacio, y luego la dobló por la mitad con cuidado de no romper el pliegue.',
          '—¿Quién escribe? —preguntó Inés.',
          '—Alguien que hace mucho tiempo miraba desde tierra.'
        ] },
        { title: 'La tormenta de San Esteban', paras: [
          'La tormenta llegó con la noche, sin avisar, como llegan las cosas que llevan días preparándose. El viento arrancó la veleta y la dejó caer en el patio, y la lluvia golpeó la torre con un ruido de puños cerrados.',
          'Inés subió con el abuelo a la sala de la lámpara. El viejo farero no apartó los ojos del mar en ningún momento. A las once, cuando el temporal estaba en lo más alto, la luz parpadeó una vez, dos, tres, y se apagó.'
        ] },
        { title: 'La luz de poniente', paras: [
          'Hay faros que alumbran el mar y otros que sólo sirven para que uno recuerde dónde dejó las cosas. El abuelo lo decía siempre, con la pipa apagada entre los dientes. Inés lo escuchó durante toda su infancia sin entenderlo del todo.',
          '—¿Y si esta noche no enciendo la luz? —preguntó—. El mar está vacío.',
          'El viejo farero no levantó la vista del cuaderno. Pasó la página con parsimonia y escribió una sola frase: [i]«El faro no es para los barcos, niña. Es para quien mira desde tierra»[/i].',
          'Fuera, diciembre mordía los cristales. Inés guardó la frase en el bolsillo, junto a la llave de la torre, y pensó que quizá ésa era la primera cosa que aprendía de verdad.'
        ] },
        { title: 'Lo que mira desde tierra', paras: [
          'El abuelo no se movió. En la oscuridad de la sala, su voz sonó tranquila, como si hablara de la compra.',
          '—Pon la mano en el cristal, niña. ¿Notas? El faro no es la bombilla. El faro es esto: alguien que no se ha ido.',
          'Inés obedeció. El cristal estaba frío y temblaba ligeramente con el viento. Abajo, el mar era un animal enorme que respiraba.',
          '—Mañana arreglaremos el mecanismo —dijo ella.',
          '—Mañana —contestó el abuelo—. Esta noche basta con que la luz no se apague del todo.',
          'Y aunque la lámpara seguía a oscuras, a Inés le pareció que el cabo entero brillaba un poco.'
        ] },
        { title: 'La última guardia', paras: [
          'El temporal amainó al amanecer. El abuelo se quedó dormido en la silla, con el cuaderno abierto sobre las rodillas, y a Inés no le pareció bien despertarlo.',
          'Bajó los ciento cuarenta escalones despacio, sintiendo la llave en el bolsillo. El patio estaba lleno de ramas y de agua, y en el buzón había otra carta sin remite, empapada.',
          'No la abrió. La puso a secar en el alféizar, junto a la caja de las galletas, y subió a preparar café. Cuando el abuelo se despertó, la luz de poniente entraba por la ventana y él sonreía sin abrir los ojos.'
        ] },
        { title: 'Amanecer', paras: [
          'El mecánico llegó a mediodía con una caja de herramientas y una sonrisa de domingo. Tardó dos horas en cambiar una pieza de bronce y lo explicó todo dos veces, por si acaso.',
          'Cuando la lámpara volvió a encenderse, el abuelo anotó la hora en el cuaderno verde. Luego le tendió la pluma a Inés.',
          '—Escribe tú —dijo—. Hoy la guardia ha sido tuya.',
          'Inés escribió despacio, con letra de hormigas ordenadas: «Sábado. Amanecer. La luz vuelve. El mar está vacío y no importa».'
        ] }
      ]
    },
    {
      id: 'sal', file: 'La sal de los mapas.epub', title: 'La sal de los mapas', author: 'Inés Cordero', publisher: 'Libros del Norte', year: '2023', genre: 'Novela',
      synopsis: 'Tomás dibuja costas que nunca ha visto hasta que un mapa antiguo le obliga a comprobar si existe el Mar de la Sal.',
      rating: 4, status: 'leyendo', progressChapter: 1,
      chapters: [
        { title: 'El cartógrafo', paras: [
          'Durante años, Tomás dibujó costas que nunca había visto. Lo hacía con la paciencia de quien copia una música: primero el contorno, después las sombras, por último los nombres.',
          'En el taller de su padre había un mapa antiguo colgado entre dos clavos. Nadie sabía de qué mar era. Las letras decían «Mar de la Sal», y en la esquina alguien había escrito a lápiz: «Aquí empieza el viaje».',
          'Tomás tenía nueve años la primera vez que lo miró de cerca. Tenía cuarenta cuando decidió averiguar si aquel mar existía.'
        ] },
        { title: 'La travesía', paras: [
          'El barco salió al amanecer con tres tripulantes y un mapa. El capitán era un hombre de pocas palabras y de mucha paciencia, que fumaba en pipa cuando el viento lo permitía.',
          '—Los mapas no mienten —dijo—. Lo que mienten son las distancias.',
          'Navegaron diez días sin ver tierra. Al undécimo, el agua se volvió espesa y blanca, como si alguien hubiera disuelto sal en el horizonte. Tomás sacó el mapa, buscó la esquina, y leyó en voz alta: «Aquí empieza el viaje».'
        ] }
      ]
    },
    {
      id: 'cartas', file: 'Cartas a una desconocida.epub', title: 'Cartas a una desconocida', author: 'Julián Andrade', publisher: 'Editorial Bruma', year: '2022', genre: 'Novela',
      synopsis: 'Un hombre escribe cada tarde a una desconocida desde una mesa junto a la ventana. Ella, sin nombre, contesta.',
      rating: 5, status: 'leido',
      chapters: [
        { title: 'La primera carta', paras: [
          'Querida desconocida: le escribo desde una mesa junto a la ventana, en una ciudad que no es la mía. No sé su nombre ni cómo llegará esta carta a sus manos, pero imagino que la leerá una tarde de lluvia, con una taza entre los dedos.',
          'Le contaré lo que veo: un hombre que riega geranios a las siete, una niña que canta mientras salta a la comba, un gato que ha hecho suya la silla de la esquina. Cosas pequeñas. Dicen que las cartas se escriben para no olvidar.'
        ] },
        { title: 'La segunda carta', paras: [
          'Querida desconocida: hoy he encontrado su carta en el buzón. Dice que la lluvia también llega a su ventana y que le gustan los geranios. Me ha hecho sonreír en mitad de la calle, como un tonto.',
          'Le contaré otra cosa: mi abuelo guardaba las cartas en una caja de galletas y decía que nunca hay que contestarlas todas. «La que se queda sin respuesta es la que se recuerda». No le haga caso. Contésteme.'
        ] }
      ]
    },
    {
      id: 'taller', file: 'El taller de las horas.epub', title: 'El taller de las horas', author: 'Tomás Relancio', publisher: 'Papel de Lino', year: '2025', genre: 'Novela',
      synopsis: 'En la calle de los plateros hay un taller que arregla relojes y, según dicen, también tardes.',
      rating: 4, status: 'proximo',
      chapters: [
        { title: 'Relojes', paras: [
          'En la calle de los plateros había un taller que arreglaba relojes y, según decían, también tardes. El dueño se llamaba Abel y tenía las manos manchadas de aceite fino.',
          '—¿Se puede arreglar un reloj que va lento? —preguntó una mujer, dejando sobre el mostrador un reloj de bolsillo.',
          'Abel lo abrió, miró los engranajes como quien mira un paisaje, y dijo: «Se puede arreglar lo que va lento. Lo que no se arregla es lo que se ha parado». La mujer lo miró un rato y luego le pidió que se quedara con él.'
        ] },
        { title: 'Las horas perdidas', paras: [
          'El taller tenía un cajón lleno de horas sueltas. Abel las guardaba en sobres pequeños, con la fecha escrita a lápiz: «martes, 11:20», «jueves, 6:05». No las devolvía a nadie. Decía que cada una había llegado sola y que solas debían quedarse.',
          'Una noche de invierno, alguien llamó a la puerta. Era la mujer del reloj de bolsillo.',
          '—He venido a buscar mi tarde —dijo—. La del martes a las once y veinte. La necesito.'
        ] }
      ]
    },
    {
      id: 'casa', file: 'La casa junto al muelle.epub', title: 'La casa junto al muelle', author: 'Clara Benet', publisher: 'Libros del Norte', year: '2024', genre: 'Novela',
      synopsis: 'Una casa que todos creen vacía enciende sus luces cada noche, a la misma hora, al final del muelle.',
      rating: 4, status: 'porleer',
      chapters: [
        { title: 'El muelle', paras: [
          'La casa se alzaba al final del muelle, con las ventanas encendidas antes de que anocheciera. Habían dicho que estaba vacía desde hacía años, pero todas las noches, a la misma hora, alguien encendía las luces de abajo.',
          'Los pescadores no hablaban de ella. Si les preguntabas, se encogían de hombros y miraban el agua.',
          'Una noche de octubre, Marta decidió acercarse. Llevó una linterna y una barra de pan, por si acaso. La puerta estaba entornada y olía a sal y a leña.'
        ] },
        { title: 'La ventana', paras: [
          'Dentro no había nadie. Sólo una mesa puesta para dos, dos tazas humeantes y un farol encendido en mitad del mantel.',
          'En la pared colgaba un cuadro con una mujer de espaldas mirando el mar. Debajo, en una letra pequeña, alguien había escrito: «Espero que vuelvas pronto. La casa sigue en pie».',
          'Marta dejó el pan sobre la mesa, apagó el farol y salió. Al día siguiente, las luces de la casa volvieron a encenderse a la misma hora.'
        ] }
      ]
    },
    {
      id: 'cuaderno', file: 'Cuaderno de lluvia.epub', title: 'Cuaderno de lluvia', author: 'Elvira Sanz', publisher: 'Papel de Lino', year: '2025', genre: 'Diario',
      synopsis: 'Un cuaderno de cubierta verde y esquinas dobladas en el que se anota lo que no se quiere olvidar.',
      rating: 5, status: 'leyendo', progressChapter: 1,
      chapters: [
        { title: 'Llueve', paras: [
          'Llueve desde el martes. No es una lluvia de película, sino una lluvia mansa que se queda en los tejados y hace que la ciudad huela a tierra mojada.',
          'He decidido escribir cada día algo que no quiero olvidar. Puede ser una frase oída en el autobús, el color exacto de una fachada, el nombre de la panadera. Cosas que nadie guarda.',
          'Hoy: una niña con botas amarillas ha pisado todos los charcos de la acera, uno por uno, como si cobrara por hacerlo.'
        ] },
        { title: 'Los cuadrados de la ventana', paras: [
          'El cuaderno tiene la cubierta verde y las esquinas ya dobladas. En la página doce dibujé la ventana del cuarto: nueve cuadrados, y en el cuarto, la lluvia.',
          'Mi abuela decía que la lluvia limpia las ciudades y ensucia los recuerdos. No sé si tendrá razón. Lo que sé es que desde que escribo, las tardes pasan de otra manera: más despacio, más mías.'
        ] }
      ]
    },
    {
      id: 'domingos', file: 'Los domingos de agosto.epub', title: 'Los domingos de agosto', author: 'Mateo Ledesma', publisher: 'Editorial Bruma', year: '2021', genre: 'Novela',
      synopsis: 'Agosto era el mes de los domingos largos, de las casas cerradas a las cuatro y de la ropa tendida que olía a campo.',
      rating: 3, status: 'leido',
      chapters: [
        { title: 'Agosto', paras: [
          'Agosto era el mes de los domingos largos, de las casas cerradas a las cuatro y de la ropa tendida que olía a campo. En el pueblo no pasaba nada, y eso era exactamente lo que pasaba.',
          'Mi hermano y yo nos levantábamos antes que el sol para ir a la acequia. Volvíamos con los pies fríos y la cabeza llena de planes que nunca hacíamos.',
          'La abuela nos esperaba con chocolate y nos decía que los domingos de agosto son como los melocotones: hay que comerlos antes de que se estropeen.'
        ] },
        { title: 'El último domingo', paras: [
          'El último domingo de agosto llegó sin avisar. La casa amaneció más silenciosa, la ropa tendida olía a otoño y la acequia corría con menos agua.',
          'Mi hermano hizo la maleta sin decir nada. Yo lo miraba desde la ventana y pensaba que los veranos deberían tener prórroga.',
          'La abuela nos dio un melocotón a cada uno y nos acompañó hasta el autobús. «El año que viene», dijo. Y por un momento, el pueblo entero pareció esperar con nosotros.'
        ] }
      ]
    }
  ];

  function esc(s) { return E.esc(s); }

  function chapterXhtml(ch, i) {
    const kicker = ch.kicker ? '<p class="kicker">' + esc(ch.kicker) + '</p>' : '';
    return '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="es" lang="es"><head><meta charset="utf-8"/><title>' + esc(ch.title) + '</title></head><body><section>' + kicker + '<h1>' + esc(ch.title) + '</h1>' + ch.paras.map(function (p) { return '<p>' + esc(p).replace(/\[i\](.*?)\[\/i\]/g, '<em>$1</em>') + '</p>'; }).join('') + '</section></body></html>';
  }

  async function buildEpub(d) {
    const zip = new JSZip();
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    zip.file('META-INF/container.xml', '<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
    const coverSvg = await (await fetch('covers/' + d.id + '.svg')).text();
    zip.file('OEBPS/cover.svg', coverSvg);
    const chapters = d.chapters.map(function (ch, i) {
      const c = { kicker: 'Capítulo ' + ROMAN[i], title: ch.title, paras: ch.paras };
      zip.file('OEBPS/ch' + (i + 1) + '.xhtml', chapterXhtml(c, i));
      return c;
    });
    const navItems = chapters.map(function (c, i) { return '<li><a href="ch' + (i + 1) + '.xhtml">Capítulo ' + ROMAN[i] + '</a></li>'; }).join('');
    zip.file('OEBPS/nav.xhtml', '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="es" lang="es"><head><meta charset="utf-8"/><title>Índice</title></head><body><nav epub:type="toc" id="toc"><h1>Índice</h1><ol>' + navItems + '</ol></nav></body></html>');
    const manifest = chapters.map(function (c, i) { return '<item id="ch' + (i + 1) + '" href="ch' + (i + 1) + '.xhtml" media-type="application/xhtml+xml"/>'; }).join('') +
      '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="cover" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/>';
    const spine = chapters.map(function (c, i) { return '<itemref idref="ch' + (i + 1) + '"/>'; }).join('');
    zip.file('OEBPS/content.opf', '<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="es"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:uuid:estante-' + d.id + '</dc:identifier><dc:title>' + esc(d.title) + '</dc:title><dc:creator>' + esc(d.author) + '</dc:creator><dc:publisher>' + esc(d.publisher) + '</dc:publisher><dc:date>' + d.year + '-01-01</dc:date><dc:language>es</dc:language><dc:subject>' + esc(d.genre) + '</dc:subject><dc:description>' + esc(d.synopsis) + '</dc:description><meta property="dcterms:modified">2026-12-25T10:00:00Z</meta><meta name="cover" content="cover"/></metadata><manifest>' + manifest + '</manifest><spine>' + spine + '</spine></package>');
    return await zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
  }

  E.Seed = {
    run: async function () {
      const done = await E.DB.kvGet('seeded', false);
      if (done) return false;
      const base = Date.now() - 1000 * 60 * 60 * 24 * 30;
      const order = ['faro', 'domingos', 'cuaderno', 'casa', 'taller', 'cartas', 'sal'];
      for (let i = 0; i < DEMO.length; i++) {
        const d = DEMO[i];
        try {
          const blob = await buildEpub(d);
          const file = new File([blob], d.file, { type: 'application/epub+zip' });
          const res = await E.importBookFile(file, { silent: true });
          if (res && res.book) {
            const b = res.book;
            b.status = d.status;
            b.rating = d.rating;
            b.genre = d.genre;
            b.synopsis = '';
            b.note = d.note || '';
            b.addedAt = base + order.indexOf(d.id) * 86400000;
            b.updatedAt = b.addedAt;
            if (d.progressChapter) {
              let before = 0, total = 0;
              d.chapters.forEach(function (c, ci) {
                const w = c.paras.join(' ').split(/\s+/).length;
                if (ci < d.progressChapter) before += w;
                total += w;
              });
              const pct = Math.round(before / total * 100);
              const est = Math.max(4, Math.ceil(total / 170));
              const ts = d.id === 'faro' ? Date.now() - 60000 : b.addedAt;
              b.progress = { percent: pct, page: Math.max(1, Math.round(pct / 100 * est)), total: est, chapter: d.progressChapter, chapterTitle: d.chapters[d.progressChapter].title, chapterNum: d.progressChapter + 1, loc: { chapter: d.progressChapter, page: 0 }, updatedAt: ts };
              b.lastReadAt = ts;
            }
            if (d.status === 'leyendo' && !b.progress) {
              b.progress = { percent: 3, page: 1, total: 12, loc: { chapter: 0, page: 0 }, chapterTitle: d.chapters[0].title, chapterNum: 1, updatedAt: b.addedAt };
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
      await E.DB.kvSet('seeded', true);
      return true;
    }
  };
})();
