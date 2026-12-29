/* The Quran's screens: the surahs, the reader and its options. The text, the tafsir and the sound come from quran.js;
   which word stands where on the printed page, its fonts and its ornaments from mushaf.js.
   The reader is a window on the real page: every line holds the same words as in the printed Madani mushaf.
   Plain ES5 and plain CSS: it runs on 2015 TVs. */
(function () {
  var V = App.views;

  function placeName(p) { return T(p === 'makkah' ? 'Makki' : 'Madani'); }
  function num(n) { return I18N.rtl ? Quran.arNum(n) : String(n); }
  /* "7 verses"; Arabic counts take آيات from 3 to 10 and آية otherwise */
  function verseCount(n) { return I18N.rtl ? Quran.arNum(n) + (n >= 3 && n <= 10 ? ' آيات' : ' آية') : T('{0} verses', n); }
  function suraLabel(c) { return I18N.rtl ? 'سورة ' + c.ar : c.en; }
  function verseLabel(m) { return suraLabel(Mushaf.surah(m.ch)) + ' · ' + T('Verse {0}', num(m.n)); }
  function mouse() { return Platform.name === 'pc' || Platform.name === 'browser'; }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function px(n) { return Math.round(n * 100) / 100 + 'px'; }
  // the first thing recited in a surah: its basmala (0) or its first verse
  function opening(ch) { return Mushaf.surah(ch).basmala ? 0 : 1; }
  function asRead(v) { return { ch: v.ch, n: v.n === 1 ? opening(v.ch) : v.n }; }

  /* the calligraphy the surahs' names are printed in (one drawing per surah); false where it cannot be had */
  var calligraphy = false;
  function namesReady(ms) {
    if (calligraphy) return Promise.resolve(true);
    return Promise.race([
      Quran.nameFont().then(function () { calligraphy = true; return true; }, function () { return false; }),
      new Promise(function (res) { setTimeout(function () { res(calligraphy); }, ms); })
    ]);
  }
  function nameCode(ch) { return 'surah' + ('00' + ch).slice(-3); }

  /* ================= the list of surahs ================= */
  function suraTile(c) {
    var el = h('div', { class: 'sura', data: { key: 'sura:' + c.id } }, [
      h('div', { class: 'no', text: '\uFD3F' + Quran.arNum(c.id) + '\uFD3E', 'aria-label': String(c.id) }),
      h('div', { class: 'tx' }, [
        h('div', { class: calligraphy ? 'ar cal' : 'ar', text: calligraphy ? nameCode(c.id) : c.ar, 'aria-label': c.ar }),
        h('div', { class: 'en' }, [
          I18N.rtl ? null : h('b', { text: c.en }),
          h('span', { text: verseCount(c.verses) + ' · ' + placeName(c.place) })
        ])
      ])
    ]);
    return Focus.make(el, function () { App.remember('sura:' + c.id); App.go('quranRead', { ch: c.id }); });
  }
  App.suraTile = function (c) { return suraTile(c); };      // (Search shows surahs too)
  function button(cls, icon, text, act, auto) {
    var b = Focus.make(h('div', { class: 'btn' + cls, 'data-autofocus': auto ? '1' : null }), act);
    if (icon) b.innerHTML = icon;
    b.appendChild(h('span', { text: text }));
    return b;
  }

  V.quran = {
    title: '', nav: 'quran',
    render: function (main) {
      var self = this, wrap = h('div', { class: 'scroll-y quran-list' });
      main.appendChild(h('div', { class: 'quran-bg' }));
      main.appendChild(wrap);
      if (!calligraphy) wrap.appendChild(loader('Loading the Quran…'));
      // (the list itself is in the app; only the names' calligraphy is fetched, and not waited for long)
      return namesReady(1800).then(function (had) {
        if (App.views.quran && !wrap.isConnected) return;
        var p = Quran.prefs(), last = p.last && Mushaf.surah(p.last.ch), top = h('div', { class: 'btn-row', 'data-zone': 'qtop' });
        wrap.innerHTML = '';
        if (last) top.appendChild(button(' primary', ICON.play, T('Continue: {0}, verse {1}', suraLabel(last), num(p.last.ayah)), function () { App.go('quranRead', { ch: last.id, ayah: p.last.ayah }); }, true));
        top.appendChild(button('', '', T('Go to…'), function () { goTo(null, function (v) { App.go('quranRead', { ch: v.ch, ayah: v.n }); }); }, !last));
        if (p.marks.length) top.appendChild(button('', '', T('Bookmarks'), function () { bookmarkMenu(function (v) { App.go('quranRead', { ch: v.ch, ayah: v.n }); }); }));
        top.appendChild(button('', '', T('Reciter: {0}', Quran.reciterName(Quran.reciter())), function () { pickReciter().then(function (r) { if (r) App.refresh(); }); }));
        wrap.appendChild(h('div', { class: 'quran-banner' }, [
          // the title in the King Fahd mushaf's calligraphy (its text font, in its own spelling)
          h('div', { class: 'qb-title', text: 'ٱلۡقُرۡءَانُ ٱلۡكَرِيمُ', 'aria-label': 'القرآن الكريم' }),
          h('div', { class: 'qb-sub', text: T('Listen and read along: the verse and the word being recited light up as you listen.') }),
          top
        ]));
        var grid = h('div', { class: 'grid sura-grid', 'data-zone': 'grid' });
        Mushaf.surahs().forEach(function (c) { grid.appendChild(suraTile(c)); });
        // back on the first row of surahs: show the page from the very top again (title and buttons)
        Array.prototype.forEach.call(grid.children, function (tile) {
          tile._onFocus = function () { if (tile.offsetTop === grid.firstChild.offsetTop) wrap.scrollTop = 0; };
        });
        wrap.appendChild(grid);
        // the calligraphy came late: the names change over in place (the tiles keep their size)
        if (!had) namesReady(20000).then(function (ok) {
          if (!ok || !grid.isConnected) return;
          Array.prototype.forEach.call(grid.querySelectorAll('.ar'), function (el, i) { el.className = 'ar cal'; el.textContent = nameCode(i + 1); });
        });
        App.setHints([{ key: 'OK', label: 'Listen & read' }]);
        self._ready = true;
      });
    }
  };

  function pickReciter() {
    return Quran.allReciters().then(function (list) {
      var now = String(Quran.reciter().id), p = Quran.prefs();
      // with tajweed or tafsir on, only the reciters the page can follow through the whole Quran
      if (p.tajweed || p.tafsir) list = list.filter(Quran.follows);
      return App.menu(T('Choose a reciter'), list.map(function (r) {
        var ar = /[\u0600-\u06FF]/.test(r.ar || '');
        return { label: I18N.rtl ? (ar ? r.ar : r.en) : (r.en || r.ar) + (ar ? '  ·  ' + r.ar : ''), value: r.source === 'qf' ? 'Quran.com' : '', id: r.id, checked: String(r.id) === now };
      }), { cls: 'reciter-menu', search: true, searchPlaceholder: 'Search reciters', emptyText: 'No reciters found' });
    }).then(function (item) { if (item) Quran.setPref('reciter', item.id); return item; });
  }

  /* ================= going somewhere: surah, verse, page, juz, bookmark ================= */
  /* a number typed on the remote's digits or on the pad; tell(n) says what is there */
  function askNumber(title, max, tell, first) {
    return new Promise(function (res) {
      var typed = first ? String(first) : '';
      App.modal(function (box, m) {
        box.appendChild(h('h2', { text: title, dir: 'auto' }));
        var show = h('div', { class: 'num-show' }), desc = h('div', { class: 'num-desc', dir: 'auto' }), pad = h('div', { class: 'pin-pad', 'data-zone': 'pad' }), done;
        function upd() {
          show.textContent = typed ? num(typed) : '–';
          show.classList.toggle('empty', !typed);
          desc.textContent = typed ? tell(+typed) : T('1 to {0}', num(max));
          if (done) done.classList.toggle('disabled', !typed);
        }
        m.add = function (d) {
          var next = String(+(typed + d));
          if (+next > max) next = +d <= max ? d : typed || '0';      // past the end: a new number begins
          typed = next === '0' ? '' : next;
          upd();
        };
        m.del = function () { typed = typed.slice(0, -1); upd(); if (!typed && Focus.current === done) Focus.set(pad.firstChild); };
        m.ready = function () { if (typed && Focus.current !== done) Focus.set(done); };
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].forEach(function (d, i) {
          var b = Focus.make(h('div', { class: 'btn' + (d === '✓' ? ' primary' : ''), text: /\d/.test(d) ? num(d) : d, 'data-autofocus': i === 0 ? '1' : null }), function () {
            if (d === '⌫') m.del(); else if (d === '✓') { if (typed) m.close(+typed); } else m.add(d);
          });
          if (d === '✓') done = b;
          pad.appendChild(b);
        });
        box.appendChild(show); box.appendChild(desc); box.appendChild(pad);
        upd();
      }, {
        cls: 'num-modal',
        onKey: function (e, m) {
          var c = e.keyCode, d = c >= 48 && c <= 57 ? c - 48 : c >= 96 && c <= 105 ? c - 96 : -1;
          if (d >= 0) { m.add(String(d)); m.ready(); return true; }      // typed on the remote: OK then goes there
          if (c === K.BKSP) { m.del(); return true; }
          return false;
        },
        onClose: function (r) { res(r || null); }
      });
      if (first) setTimeout(function () { var ok = document.querySelector('.num-modal .btn.primary'); if (ok) Focus.set(ok); }, 0);
    });
  }
  function pageLabel(p) { var v = Mushaf.pageStart(p); return suraLabel(Mushaf.surah(v.ch)) + ' · ' + T('Juz {0}', num(Mushaf.juzOf(v.id))); }
  function surahMenu(now) {
    return App.menu(T('Surah'), Mushaf.surahs().map(function (c) {
      return { label: I18N.rtl ? num(c.id) + '. ' + c.ar : c.id + '. ' + c.en + '  ·  ' + c.ar, value: verseCount(c.verses), id: c.id, checked: c.id === now };
    }), { search: true, searchPlaceholder: 'Search', emptyText: 'Nothing found' });
  }
  function bookmarkMenu(open) {
    var marks = Quran.prefs().marks;
    if (!marks.length) { App.toast('No bookmarks yet. Bookmark a verse in the reader\'s options.', 4200); return; }
    App.menu(T('Bookmarks'), marks.map(function (m) {
      return { label: verseLabel(m), value: T('Page {0}', num(Mushaf.pageOfWord(Mushaf.wordId(m.ch, m.n, 1)))), v: m };
    })).then(function (it) { if (it) open({ ch: it.v.ch, n: it.v.n }); });
  }
  /* at: { ch, n } where the reader is now, or null (from the list) */
  function goTo(at, open) {
    var items = [{ label: 'Surah', a: 'surah' }], marks = Quran.prefs().marks;
    if (at) items.push({ label: 'Verse', value: suraLabel(Mushaf.surah(at.ch)), a: 'verse' });
    items.push({ label: 'Page', value: at ? num(Mushaf.pageOfWord(Mushaf.wordId(at.ch, at.n, 1))) : '', a: 'page' }, { label: 'Juz', value: at ? num(Mushaf.juzOf(Mushaf.verseId(at.ch, at.n))) : '', a: 'juz' });
    if (marks.length) items.push({ label: 'Bookmarks', value: num(marks.length), a: 'marks' });
    App.menu(T('Go to…'), items).then(function (it) {
      if (!it) return;
      if (it.a === 'surah') surahMenu(at && at.ch).then(function (s) {
        if (!s) return;
        if (at) { open({ ch: s.id, n: opening(s.id) }); return; }
        open({ ch: s.id, n: undefined });
      });
      if (it.a === 'verse') askVerse(at.ch, open);
      if (it.a === 'page') askNumber(T('Page'), Mushaf.PAGES, pageLabel).then(function (p) { if (p) open(asRead(Mushaf.pageStart(p))); });
      if (it.a === 'juz') {
        var t = Mushaf.tables(), now = at ? Mushaf.juzOf(Mushaf.verseId(at.ch, at.n)) : 0, list = [];
        for (var j = 1; j <= 30; j++) {
          var v = Mushaf.verseAt(t.rub[(j - 1) * 8]);
          list.push({ label: I18N.rtl ? 'الجزء ' + JUZ[j - 1] : T('Juz {0}', j), value: verseLabel(v), v: v, checked: j === now });
        }
        App.menu(T('Juz'), list).then(function (x) { if (x) open(asRead(x.v)); });
      }
      if (it.a === 'marks') bookmarkMenu(open);
    });
  }
  function askVerse(ch, open, first) {
    var c = Mushaf.surah(ch);
    askNumber(suraLabel(c) + ' · ' + T('Verse'), c.verses, function (n) { return T('Page {0}', num(Mushaf.pageOfWord(Mushaf.wordId(ch, n, 1)))); }, first)
      .then(function (n) { if (n) open({ ch: ch, n: n }); });
  }

  /* ================= words and lists the reader prints ================= */
  var JUZ = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر',
    'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون', 'الحادي والعشرون',
    'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون',
    'التاسع والعشرون', 'الثلاثون'];
  /* the colour guides: the printed page's colours are inside its font; the text font's are the app's own (css) */
  var GUIDE_PAGE = [
    ['#A5A5A5', 'حرف لا يُنطق', 'Not pronounced'], ['#CE9E00', 'مدّ حركتان', 'Lengthening, 2 counts'],
    ['#FF7B00', 'مدّ جائز 2 أو 4 أو 6 حركات', 'Permissible lengthening, 2, 4 or 6'], ['#F40000', 'مدّ واجب 4 أو 5 حركات', 'Obligatory lengthening, 4 or 5'],
    ['#B50000', 'مدّ لازم 6 حركات', 'Necessary lengthening, 6'], ['#09B000', 'غُنّة وإخفاء', 'Ghunnah and ikhfa'],
    ['#2FADFF', 'قلقلة', 'Qalqalah'], ['#3F48E6', 'تفخيم', 'Heavy letters (tafkhim)']
  ];
  var GUIDE_TEXT = [
    ['#AAAAAA', 'حرف لا يُنطق (همزة وصل، لام شمسية)', 'Not pronounced'], ['#537FFF', 'مدّ طبيعي حركتان', 'Normal lengthening, 2 counts'],
    ['#4050FF', 'مدّ جائز 2 أو 4 أو 6 حركات', 'Permissible lengthening, 2, 4 or 6'], ['#2144C1', 'مدّ واجب 4 أو 5 حركات', 'Obligatory lengthening, 4 or 5'],
    ['#000EBC', 'مدّ لازم 6 حركات', 'Necessary lengthening, 6'], ['#DD0008', 'قلقلة', 'Qalqalah'],
    ['#9400A8', 'إخفاء', 'Ikhfa'], ['#D500B7', 'إخفاء شفوي', 'Ikhfa shafawi'], ['#26BFFD', 'إقلاب', 'Iqlab'],
    ['#169200', 'إدغام', 'Idgham'], ['#FF7E1E', 'غُنّة', 'Ghunnah']
  ];
  // the guide speaks Arabic when the app or the tafsir does
  function guideArabic() { return I18N.rtl || Quran.tafsirChoice().lang === 'arabic'; }

  /* a long text in a window a remote can read: it is cut into blocks, ▲ ▼ step through them (the window follows),
     a finger or a wheel scrolls it. Recitation pauses while it is open. */
  function readingWindow(title, sub, load) {
    var wasPlaying = !Quran.paused();
    if (wasPlaying) Quran.pause();
    App.modal(function (box, m) {
      box.classList.add('q-read');
      box.appendChild(h('h2', { text: title, dir: 'auto' }));
      if (sub) box.appendChild(h('div', { class: 'q-read-sub', text: sub, dir: 'auto' }));
      var body = h('div', { class: 'q-read-body', 'data-zone': 'qread' }, [h('div', { class: 'q-read-wait', text: T('Loading…') })]);
      box.appendChild(body);
      var close = Focus.make(h('div', { class: 'btn primary', text: T('Close'), 'data-autofocus': '1' }), function () { m.close(); });
      box.appendChild(h('div', { class: 'btn-row' }, [close]));
      load().then(function (parts) {
        if (!body.isConnected) return;
        body.innerHTML = '';
        (parts && parts.length ? parts : [{ text: T('Nothing to show for this verse.') }]).forEach(function (p) {
          var el = h('div', { class: 'q-read-par' + (p.cls ? ' ' + p.cls : ''), dir: 'auto' }, p.node ? [p.node] : null);
          if (!p.node) el.textContent = p.text;
          body.appendChild(Focus.make(el, function () {}));
        });
        var first = body.querySelector('.focusable');
        if (first && Focus.current === close) Focus.set(first);
      }, function () {
        if (body.isConnected) { body.innerHTML = ''; body.appendChild(h('div', { class: 'q-read-wait', text: T('Could not load it. Check the internet connection.') })); }
      });
    }, { onClose: function () { if (wasPlaying && Quran.paused()) Quran.resume(); } });
  }
  // long paragraphs in blocks of a few lines, so each press of ▼ moves a comfortable step
  function blocks(text) {
    var out = [];
    String(text || '').split(/\n+/).forEach(function (par) {
      par = par.trim();
      while (par.length > 420) {
        var cut = par.lastIndexOf(' ', 380); if (cut < 200) cut = 380;
        out.push({ text: par.slice(0, cut) });
        par = par.slice(cut).trim();
      }
      if (par) out.push({ text: par });
    });
    return out;
  }
  function versesOf(item, n) { return item && item.to > item.from ? item.from + '–' + item.to : String(n); }
  function showTafsir(v) {
    var n = Math.max(1, v.n), choice = Quran.tafsirChoice();
    readingWindow(choice.name || T('Tafsir'), verseLabel({ ch: v.ch, n: n }), function () {
      return Quran.tafsirText(choice.id, v.ch + ':' + n).then(function (item) { return item ? blocks(Quran.tafsirToPlainText(item.text)) : []; });
    });
  }
  function showGuide(printed) {
    var ar = guideArabic();
    readingWindow(ar ? 'دليل ألوان التجويد' : T('Tajweed colour guide'), '', function () {
      return Promise.resolve((printed ? GUIDE_PAGE : GUIDE_TEXT).map(function (r) {
        return { cls: 'q-guide', node: h('span', {}, [h('i', { style: { backgroundColor: r[0] } }), h('span', { text: ar ? r[1] : r[2] })]) };
      }));
    });
  }
  function showAbout(ch) {
    readingWindow(T('About this surah'), suraLabel(Mushaf.surah(ch)), function () {
      return Quran.chapterInfo(ch).then(function (ci) {
        if (!ci || !ci.text) return [];
        var parts = blocks(Quran.tafsirToPlainText(ci.text));
        if (ci.source) parts.push({ text: ci.source, cls: 'q-source' });
        return parts;
      });
    });
  }

  /* ================= the reader ================= */
  V.quranRead = {
    title: '', nav: 'quran',
    render: function (main, params) {
      document.getElementById('app-root').classList.add('immersive');
      this.reader = reader(main, params);
    },
    leave: function () {
      document.getElementById('app-root').classList.remove('immersive');
      if (this.reader) this.reader.close();
      this.reader = null;
    },
    onKey: function (e) { return this.reader ? this.reader.key(e) : false; }
  };

  var EM = 15.86;           // the width of a full printed line, in the font's own size
  var FULL = 14.5;          // a line at least this wide runs from edge to edge; a shorter one is centred
  var TEXT = 0.96;          // the text font's size beside the page fonts' (at most: see textSize)
  var MOVE = 460;           // a slide or a page turn, in ms (and a little)
  var SYNC_STEPS = [0, 150, 300, 450, 600, 800];
  function syncLabel(ms) { return ms <= 0 ? T('No delay') : ms < 300 ? T('Slightly later') : ms === 300 ? T('Normal (TV)') : ms <= 450 ? T('Later') : T('Much later'); }
  var VIEWS = [['pages', 'Two pages, as printed'], ['large', 'Large: half a page'], ['largest', 'Largest: five lines']];
  var REPEATS = [['', 'Off'], ['x2', ''], ['x3', ''], ['x5', ''], ['x10', ''], ['verse', 'The verse, until I stop it'], ['page', 'The page'], ['surah', 'The surah']];
  function repeatLabel(r) {
    if (/^x/.test(r)) return r === 'x2' ? T('Each verse twice') : T('Each verse {0} times', num(r.slice(1)));
    return T((REPEATS.filter(function (x) { return x[0] === r; })[0] || REPEATS[0])[1]);
  }

  function box(cls, x, y, w, hgt) {
    var el = h('div', { class: cls });
    el.style.left = px(x); el.style.top = px(y); el.style.width = px(w); el.style.height = px(hgt);
    return el;
  }

  function reader(main, params) {
    var P = Quran.prefs(), closed = false, timers = {};
    var root = h('div', { class: 'mu', dir: 'ltr', 'data-autofocus': '1' });
    var stage = null, before = null, sideEl = null, waitEl = h('div', { class: 'mu-wait' }), bar;
    Focus.make(root);
    // where the recitation is: surah, verse (0: the basmala before verse 1), the lit word (its number in the Quran)
    var first = params.ayah > 0 ? params.ayah : opening(params.ch);
    var at = { ch: params.ch, n: first, w: 0 };
    // what the screen shows: the page (of two facing pages the right one) and its first line
    var view = { p: 0, top: 0 };
    var g = null, sheets = [], layers = {}, clock = 0, showing = 0, failed = {}, stuck = null;
    var coming = false;     // a page is on its way (being fetched or drawn)
    var snd = { want: P.autoPlay !== false, state: 'loading', job: 0 }, timing = null, hold = null, rep = 0, sleep = null;
    var free = false;       // the page was moved by hand: it stays there until the voice reaches it (or Follow is pressed)
    var pointed = null;     // the verse under a long press or a right click: Options are about that one

    function later(name, ms, fn) { clearTimeout(timers[name]); timers[name] = setTimeout(function () { if (!closed) fn(); }, ms); }
    function cancel(name) { clearTimeout(timers[name]); timers[name] = 0; }
    function set(k, v) { P = Quran.setPref(k, v); }

    /* ---------- the page's measures ----------
       Everything is counted from the size of the screen (u: a 1080th of its height), so it fits TVs, phones and
       windows alike: how many printed lines are shown, the letters' size, the frame, and the room beside it. */
    function measure() {
      var W = root.offsetWidth, H = root.offsetHeight, u = H / 1080, whole = P.view === 'pages', big = P.view === 'largest';
      var guide = !!(P.tajweed && P.legend !== false), side = !big && (P.tafsir || (guide && !whole));
      var o = { W: W, H: H, u: u, whole: whole, n: whole ? 15 : big ? 5 : 8, m: 12 * u, b: (whole ? 42 : 52) * u, padX: (whole ? 17 : 26) * u, padY: (whole ? 9 : 12) * u };
      o.kind = Quran.textOnly() ? 'text' : !P.tajweed ? 'v2' : Quran.colourPages() ? 'v4' : 'text';
      o.guide = guide && side; o.tafsir = !!(P.tafsir && side);
      o.inset = Mushaf.frameInset(o.b, u);
      o.two = whole && !side;
      o.h = H - 2 * o.m; o.y = o.m;
      var gap = (whole ? 12 : 26) * u, least = side && !whole ? Math.max(520 * u, Platform.phone ? 400 : 0) : 0;
      var room = whole ? (W - 2 * o.m - gap) / 2 : W - 2 * o.m - (side ? least + gap : 0), edge = 2 * (o.inset + o.padX);
      for (;;) {
        o.pitch = (o.h - 2 * (o.inset + o.padY)) / o.n;
        o.F = Math.min(o.pitch / (whole ? 1.46 : big ? 1.6 : 1.5), (room - edge) / EM);
        if (o.pitch / o.F <= 1.95 || o.n >= 15) break;      // a narrow screen: more lines instead of wide gaps between them
        o.n++;
      }
      o.tw = o.F * EM; o.w = o.tw + edge;
      var sw = !side ? 0 : whole ? o.w : clamp(W - 2 * o.m - gap - o.w, least, 760 * u), all = o.w * (o.two ? 2 : 1) + (o.two ? gap : 0) + (side ? sw + gap : 0);
      var x = (W - all) / 2;
      o.side = side ? { x: x, w: sw } : null;
      // the right-hand page first
      o.spots = o.two ? [x + o.w + gap, x] : [side ? x + sw + gap : x];
      o.margin = Math.min(x, W - x - all);                   // free room left and right of the whole group
      return o;
    }
    /* a new stage for the pages (at the start, and when an option or the window changes them). The old one stays in
       sight above it until the first page of the new one is there. */
    function layout() {
      g = measure();
      if (before) drop(before);
      before = stage; layers = {}; showing++; coming = false;
      stage = h('div', { class: 'mu-stage' }); sideEl = h('div', { class: 'mu-sides' });
      var frame = Mushaf.frame(g.w, g.h, g.b, g.u);
      sheets = g.spots.map(function (x, i) { return sheet(x, frame, i); });
      sheets.forEach(function (s) { stage.appendChild(s.el); });
      stage.appendChild(sideEl);
      root.insertBefore(stage, root.firstChild);
      side(); makeBar();
    }
    function drop(el) { if (el && el.parentNode) el.parentNode.removeChild(el); }
    function plate(w, hgt, x, y) {
      var el = box('mu-plate', x, y, w, hgt), tx = h('b');
      el.style.fontSize = px(hgt * 0.5); el.style.lineHeight = px(hgt);
      el.appendChild(Mushaf.picture(Mushaf.plate(w, hgt, g.u), '')); el.appendChild(tx);
      return { el: el, set: function (t) { if (tx.textContent !== t) tx.textContent = t; } };
    }
    /* one framed page: the frame, its name plates, and the opening the printed lines are seen through */
    function sheet(x, frame, i) {
      var s = { el: box('mu-sheet', x, g.y, g.w, g.h), layer: null, i: i }, ph = g.b + 13 * g.u, pw = ph * 4.9, y = 6 * g.u + (g.b - ph) / 2, off = g.b + 34 * g.u;
      s.el.appendChild(Mushaf.picture(frame, 'mu-frame'));
      s.clip = box('mu-clip', g.inset - 6 * g.u, g.inset - 6 * g.u, g.w - 2 * g.inset + 12 * g.u, g.h - 2 * g.inset + 12 * g.u);
      s.marks = h('div', { class: 'mu-marks' });
      s.surah = plate(pw, ph, g.w - off - pw, y); s.juz = plate(pw, ph, off, y);
      s.foot = plate(ph * 2.3, ph, (g.w - ph * 2.3) / 2, g.h - y - ph); s.foot.el.classList.add('no');
      [s.clip, s.surah.el, s.juz.el, s.foot.el, s.marks].forEach(function (el) { s.el.appendChild(el); });
      return s;
    }

    /* ---------- a printed page, drawn once and kept ----------
       A layer holds the lines of one page. Three sheets of glass: the bands behind the verse, the text (never touched
       again once drawn: changing one word would make a TV draw all of them again), and the word being recited. */
    // (the tajweed pages have the lines of their own print)
    function print(p) { return g.kind === 'v4' && !failed[p] ? 'v4' : ''; }
    function rowsOf(p) {
      var pg = Mushaf.page(p, print(p)), rows = pg.rows.slice();
      if (!g.whole) {
        // a title printed on the last line of a page opens the next one instead, where its surah is
        if (rows[rows.length - 1].k === 'title') rows.pop();
        if (pg.titleBefore) rows.unshift({ k: 'title', ch: pg.titleBefore });
      }
      return rows;
    }
    function rowIn(p, w) { return Mushaf.rowOfWord(w, print(p)) + (!g.whole && Mushaf.page(p, print(p)).titleBefore ? 1 : 0); }
    function hafsFont() {
      var f = document.fonts;
      if (!f || !f.load) return Promise.resolve();
      return Promise.race([f.load('60px "Mushaf Hafs"', 'بسم'), new Promise(function (r) { setTimeout(r, 6000); })]).then(null, function () {});
    }
    function needs(p) {
      var d = { p: p, kind: failed[p] ? 'text' : g.kind, rows: rowsOf(p), by: {} }, jobs = [Mushaf.widths()];
      var has = function (k) { return d.rows.some(function (r) { return r.k === k; }); };
      if (d.kind !== 'text') {
        jobs.push(Mushaf.font(d.kind, p).then(function (f) { d.font = f; }));
        if (has('basmala')) jobs.push(Mushaf.font(d.kind, 1).then(function (f) { d.font1 = f; }));
      } else {
        d.font = d.font1 = '"Mushaf Hafs"';
        jobs.push(hafsFont());
        d.rows.forEach(function (r) {
          if (r.k === 'words') r.words.forEach(function (w) { d.by[w.ch] = d.by[w.ch] || {}; });
        });
        Object.keys(d.by).forEach(function (ch) {
          jobs.push(Quran.hafsTokens(ch).then(function (t) { d.by[ch].tokens = t; }));
          if (P.tajweed) jobs.push(Quran.tajweedTexts(ch).then(function (t) { d.by[ch].rules = t; }, function () {}));   // (without them the page is in one colour)
        });
      }
      if (d.kind === 'v4') jobs.push(hafsFont());
      if (has('title') && !Quran.textOnly()) jobs.push(namesReady(2500));
      return Promise.all(jobs).then(function () { return d; });
    }
    function getLayer(p) {
      var L = layers[p];
      if (!L) {
        L = layers[p] = { p: p, ok: false };
        L.job = needs(p).then(null, function (e) {
          // the page's font cannot be had: this page in the text font, which is in the app
          if (failed[p] || g.kind === 'text') throw e;
          failed[p] = true;
          return needs(p);
        }).then(function (d) { if (layers[p] === L) { build(L, d); L.ok = true; } return L; }, function (e) { if (layers[p] === L) delete layers[p]; delete failed[p]; throw e; });
      }
      L.used = ++clock;
      return L;
    }
    var pen = null;
    function widthOf(font, s) {
      if (!pen) pen = document.createElement('canvas').getContext('2d');
      pen.font = '100px ' + font;
      return pen.measureText(s).width / 100;
    }
    function build(L, d) {
      var R = d.rows.length, k = g.whole && R < 15 ? 1.3 : 1;     // the two opening pages are set larger
      L.d = d; L.rows = d.rows; L.R = R; L.kind = d.kind; L.pos = {}; L.byRow = []; L.lines = []; L.top = 0; L.bandKey = ''; L.lit = -1;
      L.pitch = g.pitch * (k > 1 ? 1.45 : 1); L.F = g.F * k;
      // a page with few lines: the surah's title at the top, its text in the middle of what is left
      var free0 = g.n * g.pitch - R * L.pitch;
      L.head = free0 > 0 && d.rows[0].k === 'title'; L.y0 = Math.max(0, free0 / 2);
      L.plain = !(P.tajweed && (d.kind === 'v4' || d.kind === 'text'));     // one colour: the recited word is lit in red
      L.size = d.kind === 'text' ? textSize(L) : 1;
      L.el = h('div', { class: 'mu-page away' + (L.plain ? '' : ' tajweed') + (d.kind === 'text' ? '' : ' glyphs') });
      L.hl = h('div', { class: 'mu-hl' }); L.tx = h('div', { class: 'mu-tx' }); L.on = h('div', { class: 'mu-on' });
      L.el.style.left = px(g.padX + 6 * g.u); L.el.style.top = px(g.padY + 6 * g.u); L.el.style.width = px(g.tw);
      d.rows.forEach(function (row, r) {
        var ln = h('div', { class: 'ln' });
        ln.style.top = px(yOf(L, r)); ln.style.height = ln.style.lineHeight = px(L.pitch);
        L.tx.appendChild(ln); L.lines.push(ln);
      });
      [L.hl, L.tx, L.on].forEach(function (el) { L.el.appendChild(el); });
      // in its place from the start, unseen: moving it there later would make a TV lay it out twice
      sheets[g.two && L.p % 2 === 0 ? 1 : 0].clip.appendChild(L.el);
    }
    function yOf(L, r) { return L.head && !r ? 0 : L.y0 + r * L.pitch; }        // where a line of the page begins
    function line(L, r) {
      var d = L.d, row = d.rows[r], ln = L.lines[r], scale = function (p) { return d.kind === 'text' ? L.size : d.kind === 'v4' ? Mushaf.scaleOf(p) : 1; };
      L.byRow[r] = [];
      if (row.k === 'title') ln.appendChild(title(row.ch, L));
      else if (row.k === 'basmala') words(L, r, ln, basmala(d), d.font1, scale(1));
      else words(L, r, ln, L.lists ? L.lists[r] : row.words.map(function (w) { return glyph(w, d); }), d.font, scale(d.p), row);
    }
    /* The text font is not the print's: its lines come out longer or shorter. A page keeps one size of letters, the
       largest at which its fullest line still fits. */
    var LEAST = 0.17;         // the least room between two words of the text font
    function textSize(L) {
      var best = TEXT;
      L.lists = L.rows.map(function (row) {
        if (row.k !== 'words') return null;
        var list = row.words.map(function (w) { return glyph(w, L.d); }), z = sums(list, L.d.font, true);
        best = Math.min(best, g.tw / L.F / (z.sum + LEAST * (z.n - 1)));
        return list;
      });
      return best;
    }
    // how wide the words of a line are (each in em), and how many there are
    function sums(list, font, text) {
      var z = { sum: 0, n: 0 };
      list.forEach(function (o) {
        o.t = (o.lead ? o.lead + ' ' : '') + o.s;
        // (page fonts: glyph by glyph, see .glyphs in the css)
        o.em = o.em || (!o.t ? 0 : text ? widthOf(font, o.t) : o.t.split('').reduce(function (a, c) { return a + widthOf(font, c); }, 0));
        z.sum += o.em; if (o.em) z.n++;
      });
      return z;
    }
    /* The lines a to b of a page, drawn one after the other with a breath between them: every word is a drawing of
       hundreds of points, a TV needs many ms for each line, and the voice, the light and the remote go on meanwhile.
       (job: the showing it is drawn for; when the viewer has turned on since, the rest waits until it is wanted) */
    function draw(L, a, b, job, slowly) {
      return new Promise(function (res) {
        var some = false;
        (function next() {
          if (closed || layers[L.p] !== L || job !== showing) return;
          var r = Math.max(0, a), end = Math.min(b, L.R - 1);
          while (r <= end && L.byRow[r]) r++;
          if (r > end) {
            if (some && shown().indexOf(L) >= 0) { L.bandKey = ''; L.lit = -1; paint(); }
            res(L); return;
          }
          some = true; line(L, r);
          if (L.lines[r].offsetWidth) setTimeout(next, slowly ? 30 : 0);       // (reading the width lays the line out now)
          else setTimeout(next, 0);
        })();
      });
    }
    // one word as it is drawn: s its glyphs or letters, parts its coloured pieces (tajweed in the text font)
    function glyph(w, d) {
      var o = { w: w.w, s: w.s, cls: w.end ? ' e' : w.allah ? ' a' : '', em: d.kind === 'v2' && !w.cut ? Mushaf.widthOf(w.w) : 0 };
      // (the colour font's own verse marks are magenta and green: the text font's are drawn there, in the frame's red)
      if (d.kind === 'v4' && w.end) o.mark = Quran.arNum(w.n);
      if (d.kind !== 'text') return o;
      var c = d.by[w.ch] || {}, key = w.ch + ':' + w.n;
      if (w.end) { o.s = Quran.arNum(w.n); return o; }
      o.s = (w.cut !== 2 && ((c.tokens || {})[key] || [])[w.p - 1]) || '';
      if (c.rules && c.rules[key] && o.s) {
        c.cut = c.cut || {};
        if (!c.cut[key]) c.cut[key] = Quran.tajweedWords(c.rules[key], true) || [];
        o.parts = Quran.hafsColoured(o.s, c.cut[key][w.p - 1] || []);
      }
      if (w.p === 1 && Mushaf.tables().rubAt[w.w]) { o.lead = '\u06DE'; }        // where a quarter of a hizb begins
      return o;
    }
    function basmala(d) {
      if (d.kind === 'text') return Quran.BASMALA_HAFS.split(' ').map(function (s, i) { return { s: s, cls: i === 1 ? ' a' : '' }; });
      return Mushaf.page(1).rows[1].words.slice(0, 4).map(function (w) { return { s: w.s, cls: w.allah ? ' a' : '', em: d.kind === 'v2' ? Mushaf.widthOf(w.w) : 0 }; });
    }
    /* the words of a line, each put in its place: a full line runs from edge to edge as in print, a short one (the last
       of some surahs, the opening pages, a basmala) is centred. scale: this font's size beside the one-colour print's. */
    function words(L, r, ln, list, font, scale, row) {
      var text = L.kind === 'text', size = L.F * scale, z = sums(list, font, text), sum = z.sum, gap = 0, printed = 0;
      if (row) row.words.forEach(function (w) { printed += Mushaf.widthOf(w.w); });
      var least = text ? LEAST : 0, W = g.tw / size, need = sum + least * (z.n - 1);
      var full = row && (printed ? printed >= FULL : text ? L.R > 8 && need > W * 0.78 : sum * scale >= FULL);
      if (need > W) { size *= W / need; W = need; }          // a crowded line is set a little smaller: words never touch
      gap = full ? (W - sum) / Math.max(1, z.n - 1) : least * (z.n > 1 ? 1 : 0);
      var x = full ? 0 : (W - sum - gap * (z.n - 1)) / 2;
      ln.style.fontFamily = font; ln.style.fontSize = px(size);
      list.forEach(function (o) {
        var el = h('span', { class: 'w' + o.cls });
        el.style.right = px(x * size);
        if (o.parts) {
          if (o.lead) el.appendChild(document.createTextNode(o.lead + ' '));
          o.parts.forEach(function (part) { el.appendChild(part.c ? h('span', { class: 'tajweed-rule ' + part.c, text: part.t }) : document.createTextNode(part.t)); });
        } else el.textContent = o.t;
        if (o.mark) {
          el.textContent = o.mark; el.className += ' m'; el.style.width = px(o.em * size);
          el.style.fontSize = px(size * Math.min(1, o.em * 0.94 / widthOf('"Mushaf Hafs"', o.mark)));
        }
        ln.appendChild(el);
        var q = { r: r, x: x * size, wd: o.em * size, s: o.t, f: size, fam: font, w: o.w };
        if (o.w != null && !L.pos[o.w]) L.pos[o.w] = q;
        L.byRow[r].push(q);
        x += o.em + (o.em ? gap : 0);
      });
    }
    /* the surah's title: name plate, its place in the mushaf and its verses in the two medallions */
    function title(ch, L) {
      var c = Mushaf.surah(ch), hgt = Math.min(L.pitch * 0.9, 112 * g.u * (g.whole ? 1 : 1.25)), u = hgt / 104, q = Mushaf.bannerParts(g.tw, hgt);
      // (on a whole page the medallions are small: their numbers alone, larger)
      var el = box('mu-title' + (hgt < 80 * g.u ? ' tiny' : ''), 0, (L.pitch - hgt) / 2, g.tw, hgt), cal = calligraphy && !Quran.textOnly();
      el.style.fontSize = px(hgt);
      el.appendChild(Mushaf.picture(Mushaf.banner(g.tw, hgt, u), ''));
      [['ترتيبها', c.id, true], ['آياتها', c.verses, false]].forEach(function (f) {
        var m = box('mu-medal', 0, (hgt - q.d) / 2, q.d, q.d);
        m.style.left = 'auto'; m.style[f[2] ? 'right' : 'left'] = px(q.medal - q.d / 2);
        m.appendChild(h('small', { text: f[0] })); m.appendChild(h('b', { class: f[1] > 99 ? 'n3' : '', text: Quran.arNum(f[1]) }));
        el.appendChild(m);
      });
      var name = box('mu-name', q.plate, 0, g.tw - 2 * q.plate, hgt), tx = h('span', { class: cal ? 'cal' : 'txt', text: cal ? nameCode(ch) : 'سورة ' + c.ar });
      name.appendChild(tx);
      if (!cal && !Quran.textOnly()) namesReady(30000).then(function (ok) { if (ok && !closed) { tx.className = 'cal'; tx.textContent = nameCode(ch); } });
      name.appendChild(h('small', { text: c.place === 'makkah' ? 'مكية' : 'مدنية' }));
      el.appendChild(name);
      return el;
    }

    /* ---------- showing a place ---------- */
    function pagesAt(p) { return g.two ? (p % 2 ? [p, p + 1] : [p - 1, p]) : [p]; }
    function shown() { return sheets.map(function (s) { return s.layer; }).filter(Boolean); }
    function onScreen(p) { return pagesAt(view.p).indexOf(p) >= 0; }
    // only the lines in view are drawn: a TV with too many different glyphs on the screen starts to draw them wrong
    function mask(L, a, b) {
      L.lines.forEach(function (ln, r) {
        var on = L.R <= g.n || (r >= a && r <= b);
        if (ln._on !== on) { ln._on = on; ln.style.visibility = on ? '' : 'hidden'; }
      });
    }
    function shift(L, x) { L.el.style.transform = 'translate(' + px(x) + ',' + px(L.R <= g.n ? 0 : -L.top * L.pitch) + ')'; }
    function lastTop(p) { return Math.max(0, rowsOf(p).length - g.n); }
    function open(p, top) {
      // (which way it turns: seen from the page on the screen, not from one still being fetched)
      var list = pagesAt(p), now = view.p && sheets[0].layer ? sheets[0].layer.p : 0, dir = !now || list[0] === now ? 0 : list[0] > now ? 1 : -1, job;
      top = clamp(top, 0, lastTop(p));
      if (coming && view.p === list[0] && view.top === top) return;       // it is on its way already
      job = ++showing; view.p = list[0]; view.top = top; stuck = null; cancel('open');
      var a = g.two ? 0 : view.top, b = a + (g.two ? 15 : g.n) - 1;
      var there = list.every(function (q) { var L = layers[q]; if (!L || !L.ok) return false; for (var r = a; r <= Math.min(b, L.R - 1); r++) if (!L.byRow[r]) return false; return true; });
      var show = function () {
        coming = false; cancel('wait'); wait(false);
        list.forEach(function (q, i) { put(sheets[i], getLayer(q), dir); });
        drop(before); before = null; plates(); paint(); settle();
      };
      if (there) { show(); return; }
      var start = function () {
        Promise.all(list.map(function (q) { return getLayer(q).job.then(function (L) { return draw(L, a, b, job); }); })).then(function () {
          if (!closed && job === showing) show();
        }, function () {
          if (closed || job !== showing) return;
          coming = false; cancel('wait'); stuck = { p: p, top: top };
          wait(true, T('Could not load the Quran. Check the internet connection.'));
        });
      };
      // a held button: the pages flown over are neither fetched nor drawn, only the one it stops on
      if (coming) { later('open', 150, start); return; }
      coming = true; later('wait', 260, function () { if (coming) wait(true); });
      start();
    }
    /* a page turns the way a printed one does: the next page comes in from the left */
    function put(s, L, dir) {
      var old = s.layer, far = g.w * 0.16;
      if (old === L) { slide(L); return; }
      L.top = view.top; s.layer = L;
      mask(L, L.top, L.top + g.n - 1);
      L.el.classList.add('still'); L.el.classList.remove('away');
      shift(L, -dir * far); L.el.style.opacity = dir ? 0 : 1;
      if (old) {
        if (dir) { shift(old, dir * far); old.el.style.opacity = 0; }
        var gone = function () { if (s.layer !== old) old.el.classList.add('away'); };
        if (dir) setTimeout(gone, MOVE); else gone();
      }
      if (L.el.offsetWidth) L.el.classList.remove('still');          // (reading the width starts the move from here)
      if (dir) { shift(L, 0); L.el.style.opacity = 1; }
    }
    function slide(L) {
      var from = L.top, to = view.top;
      if (L.R <= g.n || from === to) return;
      mask(L, Math.min(from, to), Math.max(from, to) + g.n - 1);
      L.top = to; L.el.classList.remove('still'); shift(L, 0);
      drawMarks(true);
      later('mask', MOVE, function () { if (sheets[0].layer === L) mask(L, L.top, L.top + g.n - 1); });
    }
    // the screen has come to rest: its margin marks, the rest of the page's lines, and the next page made ready
    function settle() {
      later('marks', MOVE, function () { drawMarks(false); });
      later('ahead', MOVE + 200, function () {
        var mine = showing, next = pagesAt(view.p)[0] + (g.two ? 2 : 1), pages = pagesAt(view.p).concat(next <= Mushaf.PAGES ? pagesAt(next) : []), i = 0;
        (function more() {
          if (closed || mine !== showing || i >= pages.length) return;
          var L = getLayer(pages[i++]);
          L.job.then(function () { return draw(L, 0, L.R - 1, mine, true); }).then(more, function () {});
        })();
        Object.keys(layers).map(function (p) { return layers[p]; }).filter(function (L) { return L.ok && pages.indexOf(L.p) < 0; })
          .sort(function (a, b) { return b.used - a.used; }).slice(2).forEach(function (L) { delete layers[L.p]; drop(L.el); });
        Mushaf.trimFonts(10);
      });
    }
    function wait(on, msg) {
      waitEl.innerHTML = ''; waitEl.classList.toggle('on', !!on); waitEl.classList.toggle('bad', !!msg);
      root.classList.toggle('waiting', !!on);                        // (the page still on the screen steps back behind it)
      if (!on) return;
      var s = g.spots, x0 = Math.min.apply(null, s);
      waitEl.style.left = px(x0); waitEl.style.width = px(g.w + Math.max.apply(null, s) - x0);
      if (msg) {
        waitEl.appendChild(h('div', { class: 'sorry' }, [h('p', { text: msg, dir: 'auto' }),
          h('div', { class: 'mu-retry', dir: 'auto', text: Platform.touch ? T('Tap to try again') : T('Press OK to try again') })]));
      } else waitEl.appendChild(loader('Loading the page…'));
    }

    /* ---------- names on the plates, marks in the margin ---------- */
    function plates() {
      sheets.forEach(function (s) {
        var L = s.layer; if (!L) return;
        var w0 = null, v;
        L.rows.some(function (r) { if (r.k === 'words') { w0 = r.words[0]; return true; } return false; });
        v = Mushaf.pageOfWord(Mushaf.wordId(at.ch, Math.max(1, at.n), 1)) === L.p ? { ch: at.ch, id: Mushaf.verseId(at.ch, at.n) } : w0;
        s.surah.set('سورة ' + Mushaf.surah(v.ch).ar);
        s.juz.set('الجزء ' + JUZ[Mushaf.juzOf(v.id) - 1]);
        s.foot.set(Quran.arNum(L.p));
      });
    }
    /* where a juz, a hizb or a quarter begins, a place to prostrate, and the reader's bookmarks: beside their line, in
       the margin where there is one, else on the frame's band */
    function drawMarks(clear) {
      sheets.forEach(function (s) {
        var L = s.layer; s.marks.innerHTML = '';
        if (clear || !L) return;
        var t = Mushaf.tables(), wide = g.margin >= 126 * g.u, right = L.p % 2 === 1;
        var d = wide ? 104 * g.u : g.b + 17 * g.u, out = wide ? -(d + 12 * g.u) : 6 * g.u + (g.b - d) / 2;
        L.rows.forEach(function (row, r) {
          if (row.k !== 'words' || (L.R > g.n && (r < L.top || r > L.top + g.n - 1))) return;
          var y = g.inset + g.padY + yOf(L, r) + (0.5 - (L.R > g.n ? L.top : 0)) * L.pitch;
          row.words.forEach(function (w) {
            var q = t.rubAt[w.w], sajda = w.end && t.sajda[w.id];
            if (q || sajda) {
              var a, b, hz = Math.floor((q - 1) / 4) + 1;
              if (!q) { a = 'سجدة'; b = '۩'; }
              else if (q % 8 === 1) { a = 'الجزء'; b = Quran.arNum((q - 1) / 8 + 1); }
              else if (q % 4 === 1) { a = 'الحزب'; b = Quran.arNum(hz); }
              else { a = ['ربع', 'نصف', 'ثلاثة أرباع'][(q - 1) % 4 - 1]; b = Quran.arNum(hz); }
              var el = box('mu-mark' + (b === '۩' ? ' sj' : a.length > 6 ? ' lg' : ''), 0, y - d / 2, d, d);
              el.style.left = 'auto'; el.style[right ? 'right' : 'left'] = px(out); el.style.fontSize = px(d);
              el.appendChild(Mushaf.picture(Mushaf.medal(d, g.u), ''));
              el.appendChild(h('small', { text: a })); el.appendChild(h('b', { text: b }));
              s.marks.appendChild(el);
            }
            if (w.p === 1 && marked(w)) {
              var rw = 26 * g.u, rh = 46 * g.u, rb = box('mu-ribbon', 0, y - rh / 2, rw, rh);
              rb.style.left = 'auto'; rb.style[right ? 'left' : 'right'] = px(6 * g.u + (g.b - rw) / 2);
              rb.innerHTML = '<svg viewBox="0 0 26 46" width="100%" height="100%"><path d="M1.5 1.5h23v42L13 34 1.5 43.5z" fill="#a8251d" stroke="#fffaf0" stroke-width="2.5"/></svg>';
              s.marks.appendChild(rb);
            }
          });
        });
      });
    }
    function marked(v) { return P.marks.some(function (m) { return m.ch === v.ch && m.n === v.n; }); }

    /* ---------- the light on the verse and the word ---------- */
    function band(L, r, x, wd, cls, over) {
      var hgt = Math.min(L.pitch * 0.92, L.F * 1.46), el = h('div', { class: cls });
      el.style.right = px(x - over); el.style.width = px(wd + 2 * over);
      el.style.top = px(yOf(L, r) + (L.pitch - hgt) / 2); el.style.height = px(hgt);
      return el;
    }
    function paint() {
      var key = at.ch + ':' + at.n;
      shown().forEach(function (L) {
        if (L.bandKey === key) return;
        L.bandKey = key; L.hl.innerHTML = '';
        L.rows.forEach(function (row, r) {
          if (!L.byRow[r]) return;                               // (a line still to be drawn)
          var x0 = Infinity, x1 = -1, over = 5 * g.u;
          if (row.k === 'words' && at.n > 0) row.words.forEach(function (w, i) {
            if (w.ch !== at.ch || w.n !== at.n) return;
            var q = L.byRow[r][i]; x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x + q.wd);
          });
          if (row.k === 'basmala' && at.n === 0 && row.ch === at.ch) {
            var b = L.byRow[r], z = b[b.length - 1]; x0 = b[0].x; x1 = z.x + z.wd; over = 14 * g.u;
          }
          if (x1 > 0) L.hl.appendChild(band(L, r, x0, x1 - x0, 'mu-band', over));
        });
      });
      light(at.w);
    }
    function light(w) {
      at.w = w || 0;
      shown().forEach(function (L) {
        var q = w ? L.pos[w] : null, o = L.on;
        if (L.lit === (q ? w : 0)) return;
        L.lit = q ? w : 0;
        if (!q) { o.style.display = 'none'; return; }
        o.style.display = 'block';
        if (L.plain) {
          // the word again, in red, exactly over itself
          o.textContent = q.s; o.style.fontFamily = q.fam; o.style.fontSize = px(q.f); o.style.lineHeight = o.style.height = px(L.pitch);
          o.style.transform = 'translate(' + px(-q.x) + ',' + px(yOf(L, q.r)) + ')';
        } else {
          var hgt = Math.min(L.pitch * 0.92, L.F * 1.46);
          o.style.width = px(q.wd + 4 * g.u); o.style.height = px(hgt);
          o.style.transform = 'translate(' + px(-q.x + 2 * g.u) + ',' + px(yOf(L, q.r) + (L.pitch - hgt) / 2) + ')';
        }
      });
    }

    /* ---------- keeping the recited place on the screen ---------- */
    // where a verse stands: its page, its line, and for a surah's opening the line of its title
    function place(ch, n, w) {
      var id = w || Mushaf.wordId(ch, Math.max(1, n), 1), p = Mushaf.pageOfWord(id), o = { p: p, r: rowIn(p, id), head: -1 };
      if (n <= 1 && !w) {
        rowsOf(p).forEach(function (row, r) { if (row.ch === ch && row.k !== 'words' && o.head < 0) o.head = r; });
        if (n === 0 && o.head >= 0) o.r = o.head;
      }
      return o;
    }
    function follow(ch, n, w, jump) {
      var o = place(ch, n, w), R = rowsOf(o.p).length, end = Math.max(0, R - g.n);
      if (free && !jump) {
        if (!onScreen(o.p) || (R > g.n && (o.r < view.top || o.r > view.top + g.n - 1))) return;     // still elsewhere
        setFree(false);
      }
      var start = o.head >= 0 ? Math.min(o.head, end) : o.r + 2 < g.n ? 0 : Math.min(o.r - 1, end);
      if (!onScreen(o.p) || !sheets[0].layer) { open(o.p, start); return; }
      if (R <= g.n) { if (view.top) open(o.p, 0); return; }
      if (o.head >= 0 && (jump || o.r > view.top + g.n - 2)) { if (view.top !== start) open(o.p, start); return; }
      if (o.r < view.top) open(o.p, Math.max(0, Math.min(o.r - 1, end)));
      else if (o.r > view.top + g.n - 1) open(o.p, Math.min(o.r - 1, end));
    }
    function setFree(on) { if (free === on) return; free = on; root.classList.toggle('free', on); }

    /* ---------- the recitation ---------- */
    function setState(s) {
      snd.state = s;
      root.classList.toggle('loading', s === 'loading');
      drawPlay();
      if (s === 'playing') { snd.want = true; showBar(4000); }
      if (s === 'paused' || s === 'error') { snd.want = false; showBar(0); }
    }
    var listener = {
      time: onTime, ended: onEnd,
      state: function (s) {
        if (closed) return;
        setState(s);
        if (s === 'error') App.toast('Could not play this recitation. Press OK to try again.', 5000);
      }
    };
    /* fetch the recitation of the surah being read and start it at the verse (and word) the reader is at */
    function load(word) {
      var my = ++snd.job, ch = at.ch, rec = Quran.reciter();
      timing = null; cancel('load'); cancel('next'); Quran.stop(); setState('loading');
      Quran.recitation(rec.id, ch).then(function (d) {
        if (closed || my !== snd.job) return;
        var list = d.verses, by = {};                          // in the order of the recording; a verse read twice begins at its first time
        list.forEach(function (v) { if (!by[v.n]) by[v.n] = v; });
        if (!list.length) App.toast(T('{0}: this surah has no verse timings, so the page does not follow the voice.', Quran.reciterName(rec)), 7000);
        timing = { ch: ch, url: d.url, list: list, by: by, i: 0, words: list.some(function (v) { return v.words.length > 1; }) };
        var ms = momentOf(at.n, word);
        hold = { at: ms, until: Date.now() + 15000 };
        // (about how long it is: up to the end of its last verse)
        Quran.play(d.url, ms, listener, !snd.want, list.reduce(function (z, v) { return Math.max(z, v.to || 0); }, 0));
        if (!snd.want) setState('paused');
      }, function (e) {
        if (closed || my !== snd.job) return;
        setState('error');
        App.toast(e && e.http === 404 ? T('{0} has not recorded this surah.', Quran.reciterName(rec)) : 'Could not play this recitation. Press OK to try again.', 5000);
      });
    }
    // the moment a verse (or a word of it) begins in the recording
    function momentOf(n, word) {
      var v = timing.by[n];
      if (n >= 1 && !v) for (var k = n - 1; k > 0; k--) if (timing.by[k]) return timing.by[k].to;     // (a verse without a time of its own: after the one before it)
      if (n < 1 || !v) return 0;
      if (word) {
        var p = word - Mushaf.wordId(at.ch, n, 1) + 1, hit = v.words.filter(function (x) { return x.p === p; })[0];
        if (hit) return hit.from;
      }
      return v.from;
    }
    function onTime(ms) {
      if (closed || !timing) return;
      progress(ms);
      if (hold) {
        // the clock is set back a little for the TV's sound delay: a verse just chosen stays lit until it gets there
        if (ms < hold.at && Date.now() < hold.until) return;
        hold = null;
      }
      var list = timing.list, i = timing.i;
      if (i >= list.length || list[i].from > ms) i = 0;
      while (i + 1 < list.length && list[i + 1].from <= ms) i++;
      timing.i = i;
      var v = list[i], n = !v ? at.n : ms < v.from ? Math.min(opening(at.ch), 1) : v.n;
      if (n !== at.n) {
        if (n === at.n + 1 && again(at.n)) return;
        moved(at.ch, n);
      }
      if (n < 1 || !v) return;
      var w = null;
      for (var k = 0; k < v.words.length; k++) if (ms >= v.words[k].from && ms < v.words[k].to) { w = v.words[k]; break; }
      if (w) {
        var id = Mushaf.wordId(at.ch, n, w.p);
        if (id !== at.w) { light(id); follow(at.ch, n, id); }
      } else if (!v.words.length) {
        // no word timings: the page still follows, by how far into the verse the voice is
        if (at.w) light(0);
        var a = Mushaf.wordId(at.ch, n, 1), z = Mushaf.wordId(at.ch, n, 999), part = (ms - v.from) / Math.max(1, v.to - v.from);
        follow(at.ch, n, a + Math.floor(clamp(part, 0, 0.98) * (z - a)));
      }
    }
    // the reader is at another verse now (recited or chosen)
    function moved(ch, n, jump) {
      at.ch = ch; at.n = n; at.w = 0;
      if (P.last == null || P.last.ch !== ch || P.last.ayah !== Math.max(1, n)) set('last', { ch: ch, ayah: Math.max(1, n) });
      params.ch = ch; params.ayah = n;                       // (a redraw of the screen comes back here)
      paint(); follow(ch, n, 0, jump); plates(); drawWhere(); tafsir();
    }
    /* a verse has ended: is something to be repeated? */
    function again(n) {
      var r = P.repeat, id = Mushaf.verseId(at.ch, Math.max(1, n));
      if (!r || n < 1) return false;
      if (r === 'verse' || r.charAt(0) === 'x') {
        if (r !== 'verse' && ++rep >= Number(r.slice(1))) { rep = 0; return false; }
        back(at.ch, n); return true;
      }
      var to = null, t = Mushaf.tables();
      if (r === 'page') {
        var p = Mushaf.pageOfWord(t.at[id] + t.words[id]);              // the page the verse ends on: was it its last?
        if (id + 1 < t.at.length && Mushaf.pageOfWord(t.at[id + 1]) === p) return false;
        to = asRead(Mushaf.pageStart(p));
      } else if (n >= Mushaf.surah(at.ch).verses) to = { ch: at.ch, n: opening(at.ch) };
      if (!to) return false;
      back(to.ch, to.n); return true;
    }
    function back(ch, n) {
      var same = timing && timing.ch === ch;
      moved(ch, n, true);
      if (!same) { snd.want = true; load(); return; }
      var ms = momentOf(n);
      hold = { at: ms, until: Date.now() + 8000 };
      Quran.seek(ms, true);
      if (Quran.paused()) Quran.resume();
    }
    function onEnd() {
      if (closed) return;
      light(0);
      if (sleep && sleep.end) { sleep = null; setState('paused'); App.toast('Sleep timer: playback stopped'); return; }
      if (again(at.n)) return;
      // (a page being repeated goes on over the surahs that share it)
      if ((P.autoNext || P.repeat === 'page') && at.ch < 114) {
        setState('loading');
        later('next', 900, function () { snd.want = true; moved(at.ch + 1, opening(at.ch + 1)); load(); });
      } else setState('paused');
    }
    /* the reader chose a place: the page shows it at once, the sound follows when the presses stop */
    function go(ch, n, word) {
      rep = 0; setFree(false); cancel('next');
      moved(ch, n, true);
      if (word) { light(word); follow(ch, n, word); }
      sound(word);
    }
    function sound(word) {
      if (timing && timing.ch === at.ch) {
        if (!timing.list.length) return;             // no timings here: where the voice is, nobody knows; it goes on
        var ms = momentOf(at.n, word);
        hold = { at: ms, until: Date.now() + 8000 };
        Quran.seek(ms); progress(ms);
        return;
      }
      // another surah: its own recording (a moment later, so turning several pages fetches only the last one)
      ++snd.job; timing = null; Quran.stop(); setState('loading');
      later('load', 350, function () { load(word); });
    }
    function step(d) {
      var c = Mushaf.surah(at.ch), n = at.n + d;
      if (n > c.verses) { if (at.ch < 114) go(at.ch + 1, opening(at.ch + 1)); return; }
      if (n < opening(at.ch)) { if (at.ch > 1) go(at.ch - 1, Mushaf.surah(at.ch - 1).verses); else go(1, 1); return; }
      go(at.ch, n);
    }
    function turnSurah(d) { var ch = clamp(at.ch + d, 1, 114); if (ch !== at.ch) go(ch, opening(ch)); }
    /* the next (or previous) screen of the page; the recitation goes on from the first verse that begins there, or,
       inside a verse longer than the screen, from the word at its top */
    function turn(d) {
      var pages = pagesAt(view.p), p, top, lines, last = lastTop(view.p);
      if (stuck) return;
      if (!g.whole && (d > 0 ? view.top < last : view.top > 0)) { p = view.p; top = clamp(view.top + d * (g.n - 1), 0, last); }
      else {
        p = d > 0 ? pages[pages.length - 1] + 1 : pages[0] - (g.two ? 2 : 1);
        if (p < 1 || p > Mushaf.PAGES) return;
        top = d > 0 ? 0 : lastTop(p);
      }
      var from = view.p === p ? view.top : -1;
      lines = [];
      pagesAt(p).forEach(function (q) {
        rowsOf(q).forEach(function (row, r) {
          if (row.k !== 'words' || (!g.two && (r < top || r > top + g.n - 1))) return;
          // (the line kept from the screen before is not new)
          var seen = from >= 0 && r >= from && r <= from + g.n - 1;
          lines.push({ words: row.words, seen: seen });
        });
      });
      var pick = null, word = 0;
      lines.some(function (l) { return !l.seen && l.words.some(function (w) { if (w.p === 1) pick = w; return !!pick; }); });
      if (!pick) {
        var l0 = lines.filter(function (l) { return !l.seen; })[0] || lines[0];
        pick = l0.words[0]; word = pick.end ? 0 : pick.w;
      }
      rep = 0; setFree(false); cancel('next');
      open(p, top);
      var v = word ? { ch: pick.ch, n: pick.n } : asRead(pick);
      at.ch = v.ch; at.n = v.n; at.w = 0; set('last', { ch: v.ch, ayah: Math.max(1, v.n) }); params.ch = v.ch; params.ayah = v.n;
      paint(); plates(); drawWhere(); tafsir();
      sound(word);
    }
    function toggle() {
      if (stuck) { var s = stuck; stuck = null; view.p = 0; open(s.p, s.top); if (!timing) { snd.want = true; load(); } return; }
      if (timing) { if (snd.state === 'loading' && snd.want) snd.want = false; Quran.toggle(); return; }
      if (snd.state === 'loading') { snd.want = !snd.want; drawPlay(); showBar(4000); return; }
      snd.want = true; load();
    }

    /* ---------- the bar ---------- */
    var B = {};
    function makeBar() {
      if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
      var u = g.u, hand = Platform.touch, tall = hand ? Math.max(74 * u, 92) : 72 * u;
      var x0 = Math.min.apply(null, g.spots), x1 = Math.max.apply(null, g.spots) + g.w;
      var w = hand ? g.W - 24 : Math.min(1560 * u, x1 - x0 - 40 * u);
      bar = box('mu-bar', hand ? 12 : (x0 + x1 - w) / 2, g.H - tall - (hand ? 8 : 4 * u), w, tall);
      bar.appendChild(Mushaf.picture(Mushaf.bar(w, tall, tall / 100), ''));
      bar.setAttribute('dir', I18N.rtl ? 'rtl' : 'ltr');
      bar.style.fontSize = px(hand ? Math.max(24 * u, 22) : 24 * u);
      B = { where: h('div', { class: 'wh' }), who: h('div', { class: 'who' }), fill: h('i'), time: h('div', { class: 'tm' }), tight: !hand && w < 1150 * u };
      B.play = press('play', ICON.play, 'Play', toggle);
      bar.appendChild(B.play);
      if (hand || mouse()) {
        bar.insertBefore(press('pv', BACKWARD, 'Previous verse', function () { step(-1); }), B.play);
        bar.appendChild(press('nx', FORWARD, 'Next verse', function () { step(1); }));
      }
      bar.appendChild(h('div', { class: 'meta' }, [B.where, B.who]));
      bar.appendChild(h('div', { class: 'pr' }, [B.fill]));
      bar.appendChild(B.time);
      if (hand || mouse()) {
        bar.appendChild(press('fo', AIM, 'Back to the recitation', function () { setFree(false); follow(at.ch, at.n, at.w, true); }));
        bar.appendChild(press('op', DOTS, 'Options', function () { options(); }));
        if (hand) bar.appendChild(press('cl', CLOSE, 'Close', function () { App.back(); }));
      } else {
        var keys = h('div', { class: 'ks' });
        [['◀ ▶', 'Page'], ['▲ ▼', 'Verse'], [Platform.menuKey, 'Options']].forEach(function (k) {
          keys.appendChild(h('div', { class: 'k' }, [h('b', { text: T(k[0]) }), h('span', { text: T(k[1]) })]));
        });
        // (beside the tafsir the bar is narrower: the hint that matters most stays)
        if (B.tight) { keys.removeChild(keys.firstChild); keys.removeChild(keys.firstChild); }
        bar.appendChild(keys);
      }
      root.appendChild(bar);
      drawPlay(); drawWhere(); progress(0);
    }
    function press(cls, icon, label, act) {
      var b = h('div', { class: 'mu-btn ' + cls, title: mouse() ? T(label) : null, 'aria-label': T(label) });
      b.innerHTML = icon;
      return Focus.make(b, function () { act(); showBar(4000); });
    }
    function drawPlay() {
      if (!B.play) return;
      var on = snd.state === 'playing' || (snd.state === 'loading' && snd.want);
      if (B.on !== on) { B.on = on; B.play.innerHTML = on ? ICON.pause : ICON.play; }
    }
    function drawWhere() {
      if (!B.where) return;
      var c = Mushaf.surah(at.ch), id = Mushaf.verseId(at.ch, at.n);
      B.where.textContent = suraLabel(c) + ' · ' + (at.n ? T('Verse {0} of {1}', num(at.n), num(c.verses)) : T('Basmala'));
      B.who.textContent = (B.tight ? '' : Quran.reciterName(Quran.reciter()) + ' · ') + T('Page {0} · Juz {1}', num(Mushaf.pageOfWord(Mushaf.tables().at[id])), num(Mushaf.juzOf(id)));
    }
    function progress(ms) {
      var d = Quran.duration(), s = fmtTime(ms) + (d ? ' / ' + fmtTime(d) : '');
      if (B.at === s) return;
      B.at = s; B.time.textContent = s;
      B.fill.style.transform = 'scaleX(' + (d ? Math.min(1, ms / d).toFixed(4) : 0) + ')';
    }
    // (ms: how long it stays while reciting; paused, it stays)
    function showBar(ms) {
      if (!bar) return;
      bar.classList.remove('off'); cancel('bar');
      later('bar', ms || 4000, function () { if (snd.state === 'playing' && !free) bar.classList.add('off'); });
    }

    /* ---------- beside the page: the tafsir and the colour guide, each in a small frame of its own ---------- */
    var side1 = null;
    function frameBox(y, hgt, name) {
      var u = g.u, b = 30 * u, x = g.side.x, w = g.side.w, el = box('mu-side', x, y, w, hgt), inset = Mushaf.frameInset(b, u);
      el.appendChild(Mushaf.picture(Mushaf.frame(w, hgt, b, u), 'mu-frame'));
      var ph = 62 * u, pw = Math.min(w - 2 * b - 40 * u, Math.max(330 * u, 150 * u + name.length * 17 * u)), pl = plate(pw, ph, (w - pw) / 2, 6 * u + (b - ph) / 2);
      pl.set(name); el.appendChild(pl.el); pl.el.classList.add('hd');
      pl.el.style.fontSize = px(Math.min(28 * u, (pw - 90 * u) / Math.max(1, name.length) * 2.05));
      return { el: el, in0: inset, w: w, h: hgt, b: b };
    }
    function side() {
      sideEl.innerHTML = ''; side1 = null;
      if (!g.side) return;
      var u = g.u, y = g.y, left = g.h, guide = null;
      if (g.guide) {
        var ar = guideArabic(), list = g.kind === 'v4' ? GUIDE_PAGE : GUIDE_TEXT, step1 = (g.tafsir ? (list.length > 9 ? 32 : 40) : 62) * u;
        var hgt = Math.min(g.h, 2 * Mushaf.frameInset(30 * u, u) + 34 * u + list.length * step1 + 8 * u);
        guide = frameBox(g.tafsir ? g.y + g.h - hgt : g.y + (g.h - hgt) / 2, hgt, ar ? 'دليل ألوان التجويد' : T('Tajweed colours'));
        var rows = h('div', { class: 'mu-guide', dir: ar ? 'rtl' : 'ltr' });
        rows.style.left = rows.style.right = px(guide.in0 + 16 * u); rows.style.top = px(guide.in0 + 32 * u); rows.style.fontSize = px(step1 * (g.tafsir ? 0.58 : 0.42));
        list.forEach(function (r) {
          var row = h('div', { class: 'gr' }, [h('i', { style: { backgroundColor: r[0] } }), h('span', { text: ar ? r[1] : r[2] })]);
          row.style.height = row.style.lineHeight = px(step1); rows.appendChild(row);
        });
        guide.el.appendChild(rows); sideEl.appendChild(guide.el);
        left = g.h - hgt - 16 * u;
      }
      if (!g.tafsir) return;
      var c = Quran.tafsirChoice(), o = frameBox(y, left, c.name || c.title);
      o.verse = h('div', { class: 'vs' }, [h('span')]); o.clip = h('div', { class: 'cl' }); o.text = h('div', { class: 'tx', dir: c.rtl ? 'rtl' : 'ltr' }); o.foot = h('div', { class: 'ft' });
      var pad = o.in0 + 18 * u;
      o.verse.style.left = o.verse.style.right = o.clip.style.left = o.clip.style.right = px(pad);
      o.verse.style.top = px(o.in0 + 26 * u); o.verse.style.fontSize = px(24 * u); o.verse.style.lineHeight = px(36 * u);
      o.top = o.in0 + 72 * u; o.clip.style.top = px(o.top); o.room = left - o.top - o.in0 - 40 * u;
      o.foot.style.bottom = px(o.in0 + 4 * u); o.foot.style.fontSize = px(20 * u); o.foot.style.lineHeight = px(32 * u);
      o.clip.appendChild(o.text);
      [o.verse, o.clip, o.foot].forEach(function (el) { o.el.appendChild(el); });
      o.key = ''; o.page = 0; o.pages = 1;
      side1 = o; sideEl.appendChild(o.el);
      tafsir();
    }
    /* the tafsir of the verse being read. Moving quickly through verses fetches only the one it stops at. */
    function tafsir() {
      var o = side1; if (!o) return;
      var c = Quran.tafsirChoice(), n = Math.max(1, at.n), ch = at.ch, key = c.id + ':' + ch + ':' + n;
      if (o.want === key) return;
      o.want = key;
      if (o.got && o.got.id === c.id && o.got.ch === ch && n >= o.got.from && n <= o.got.to) return;     // the same text explains this verse too
      var say = function (verses, text, dim) {
        o.verse.firstChild.textContent = c.verse + (c.lang === 'arabic' ? Quran.arNum(verses) : verses);
        o.text.innerHTML = ''; o.el.classList.toggle('dim', !!dim);
        String(text).split(/\n+/).forEach(function (par) { if (par.trim()) o.text.appendChild(h('p', { text: par.trim(), dir: dim ? 'auto' : null })); });
        fitTafsir();
      };
      later('tafsirwait', 300, function () { if (o.want === key) { o.got = null; say(n, c.lang === 'arabic' ? 'جارٍ التحميل…' : T('Loading…'), true); } });
      later('tafsir', 140, function () {
        Quran.tafsirText(c.id, ch + ':' + n).then(function (item) {
          if (closed || side1 !== o || o.want !== key) return;
          cancel('tafsirwait');
          o.got = item ? { id: c.id, ch: ch, from: item.from, to: item.to } : null;
          say(versesOf(item, n), item ? Quran.tafsirToPlainText(item.text) : c.none, !item);
          // the next verse's, so it is there when the voice gets to it
          if (n < Mushaf.surah(ch).verses && (!item || n + 1 > item.to)) later('tafsirnext', 700, function () { Quran.tafsirText(c.id, ch + ':' + (n + 1)).then(null, function () {}); });
        }, function () {
          if (closed || side1 !== o || o.want !== key) return;
          cancel('tafsirwait'); o.want = ''; o.got = null;
          say(n, c.lang === 'arabic' ? 'تعذّر تحميل التفسير. تحقق من الاتصال بالإنترنت.' : T('Could not load it. Check the internet connection.'), true);
        });
      });
    }
    // the letters are as large as the text allows; a longer text is cut into pages of whole lines (CH ▲▼, a finger, the wheel)
    function fitTafsir() {
      var o = side1, u = g.u, base = Math.max(28 * u, Platform.phone ? 25 : 0), sizes = [base * 1.24, base * 1.12, base], i, line = 0;
      for (i = 0; i < sizes.length; i++) {
        line = Math.round(sizes[i] * 1.86);
        o.text.style.fontSize = px(sizes[i]); o.text.style.lineHeight = line + 'px';
        if (o.text.offsetHeight <= o.room) break;
      }
      o.line = line; o.per = Math.max(1, Math.floor(o.room / line));
      var lines = Math.round(o.text.offsetHeight / line);
      o.pages = lines <= o.per ? 1 : Math.ceil((lines - 1) / Math.max(1, o.per - 1));       // each page repeats the last line of the one before
      o.clip.style.height = px(o.per * line);
      o.clip.scrollTop = 0; o.page = 0; tafsirTo(0);
    }
    function tafsirTo(k) {
      var o = side1; if (!o || o.pages < 2) { if (o) { o.foot.textContent = ''; o.text.style.transform = ''; } return false; }
      o.page = clamp(k, 0, o.pages - 1);
      var y = o.page * (o.per - 1) * o.line, ar = Quran.tafsirChoice().rtl;
      if (Platform.touch || mouse()) o.clip.scrollTop = y; else o.text.style.transform = y ? 'translateY(' + -y + 'px)' : '';
      o.foot.textContent = (ar ? Quran.arNum(o.page + 1) + ' / ' + Quran.arNum(o.pages) : (o.page + 1) + ' / ' + o.pages) + (Platform.touch || mouse() ? '' : '   CH ▲▼');
      return true;
    }

    /* ---------- options ---------- */
    function options(focus, about) {
      var v = about || pointed || { ch: at.ch, n: Math.max(1, at.n) }, c = Mushaf.surah(v.ch), here = v.ch === at.ch && v.n === Math.max(1, at.n);
      pointed = null;
      var yes = function (b) { return b ? 'On' : 'Off'; }, tc = Quran.tafsirChoice(), colour = !!P.tajweed, items = [];
      var add = function (label, value, a) { items.push({ label: label, value: value, a: a, focus: a === focus }); };
      if (!here) add('Recite from this verse', '', 'from');
      add('Tafsir of this verse', '', 'tafsirNow');
      add(marked(v) ? 'Remove the bookmark' : 'Bookmark this verse', '', 'mark');
      add('Go to…', '', 'goto');
      items.push({ head: 'Page' });
      add('How much is shown', T((VIEWS.filter(function (x) { return x[0] === P.view; })[0] || VIEWS[0])[1]), 'view');
      add('Tajweed colours', yes(colour), 'tajweed');
      if (colour) add('Tajweed colour guide', '', 'guide');
      if (colour && P.view !== 'largest' && (P.view !== 'pages' || P.tafsir)) add('Colour guide on the page', yes(P.legend !== false), 'legend');
      add('Tafsir beside the page', yes(P.tafsir && P.view !== 'largest'), 'tafsir');
      add('Tafsir language', tc.label, 'tafsirLanguage');
      add('Tafsir edition', tc.name, 'tafsirEdition');
      items.push({ head: 'Recitation' });
      add('Reciter', Quran.reciterName(Quran.reciter()), 'reciter');
      add('Repeat', repeatLabel(P.repeat), 'repeat');
      add('Sleep timer', sleepLabel(), 'sleep');
      add('Start reciting when a surah opens', yes(P.autoPlay !== false), 'autoPlay');
      add('Continue to the next surah', yes(P.autoNext), 'autoNext');
      add('Highlight timing', syncLabel(P.syncMs), 'sync');
      items.push({ head: 'Surahs' });
      add('About this surah', '', 'about');
      if (at.ch < 114) add('Next surah', suraLabel(Mushaf.surah(at.ch + 1)), 'next');
      if (at.ch > 1) add('Previous surah', suraLabel(Mushaf.surah(at.ch - 1)), 'prev');
      add('All surahs', '', 'list');
      App.menu(verseLabel(v), items, { cls: 'q-menu' }).then(function (it) { if (it && !closed) choose(it.a, v); });
    }
    function redraw() { layout(); view.p = 0; paint(); follow(at.ch, at.n, at.w, true); showBar(4000); }
    // a switch in the menu: the page changes behind it, and the menu opens again on the same line
    function flip(k, value, v) { set(k, value); redraw(); options(k, v); }
    function choose(a, v) {
      if (a === 'from') { snd.want = true; go(v.ch, v.n); if (timing && Quran.paused()) Quran.resume(); }
      if (a === 'tafsirNow') showTafsir(v);
      if (a === 'mark') {
        var on = marked(v), rest = P.marks.filter(function (m) { return m.ch !== v.ch || m.n !== v.n; });
        set('marks', on ? rest : [{ ch: v.ch, n: v.n }].concat(rest).slice(0, 60));
        drawMarks(false); App.toast(on ? 'Bookmark removed' : 'Bookmarked');
      }
      if (a === 'goto') goTo({ ch: at.ch, n: Math.max(1, at.n) }, function (x) { if (!closed) go(x.ch, x.n); });
      if (a === 'view') App.menu(T('How much is shown'), VIEWS.map(function (x) { return { label: x[1], id: x[0], checked: x[0] === P.view }; })).then(function (x) {
        if (!x || closed) return;
        set('view', x.id); redraw();
      });
      if (a === 'tajweed') { set('tajweed', !P.tajweed); (P.tajweed && !Quran.textOnly() ? Quran.colourTest() : Promise.resolve()).then(function () { if (!closed) { redraw(); options('tajweed', v); } }); }
      if (a === 'guide') showGuide(g.kind === 'v4');
      if (a === 'legend') flip('legend', P.legend === false, v);
      if (a === 'tafsir') {
        var show = !(P.tafsir && P.view !== 'largest');
        if (show && P.view === 'largest') set('view', 'pages');       // (five lines leave no room beside them)
        flip('tafsir', show, v);
      }
      if (a === 'tafsirLanguage' || a === 'tafsirEdition') pickTafsir(a === 'tafsirLanguage', v);
      if (a === 'reciter') pickReciter().then(function (r) { if (r && !closed) { drawWhere(); load(); } });
      if (a === 'repeat') App.menu(T('Repeat'), REPEATS.map(function (x) { return { label: repeatLabel(x[0]), id: x[0], checked: x[0] === P.repeat }; })).then(function (x) {
        if (!x || closed) return;
        rep = 0; set('repeat', x.id); App.toast(x.id ? T('Repeat: {0}', repeatLabel(x.id)) : 'Repeat off');
      });
      if (a === 'sleep') pickSleep();
      if (a === 'autoPlay') { set('autoPlay', P.autoPlay === false); options('autoPlay', v); }
      if (a === 'autoNext') { set('autoNext', !P.autoNext); options('autoNext', v); }
      if (a === 'sync') App.menu(T('Highlight timing'), SYNC_STEPS.map(function (ms) {
        return { label: syncLabel(ms), value: ms ? T('{0} s after the voice', (ms / 1000).toFixed(2).replace(/0$/, '')) : T('With the audio clock'), ms: ms, checked: ms === P.syncMs };
      })).then(function (x) { if (x) { set('syncMs', x.ms); Quran.setLag(x.ms); } });
      if (a === 'about') showAbout(v.ch);
      if (a === 'next' || a === 'prev') turnSurah(a === 'next' ? 1 : -1);
      if (a === 'list') App.go('quran', {}, { reset: true });
    }
    function pickTafsir(language, v) {
      var tc = Quran.tafsirChoice();
      Quran.loadTafsirCatalogs().then(function (all) {
        if (language) return App.menu(T('Tafsir language'), Object.keys(Quran.TAFSIR_LANGS).filter(function (l) { return all[l] && all[l].length; }).map(function (l) {
          return { label: Quran.TAFSIR_LANGS[l].name, value: num(all[l].length), language: l, first: all[l][0], checked: l === tc.lang };
        }));
        return App.menu(T('Tafsir edition'), (all[tc.lang] || []).map(function (e) {
          return { label: Quran.tafsirLabel(e, tc.lang), id: Number(e.id), checked: Number(e.id) === Number(tc.id) };
        }));
      }).then(function (x) {
        if (!x || closed) return;
        if (language) {
          set('tafsirLanguage', x.language);
          // a language opened for the first time starts with its first edition
          if (!Quran.tafsirChoice().id && x.first) Quran.setTafsir(x.language, Number(x.first.id), Quran.tafsirLabel(x.first, x.language));
        } else Quran.setTafsir(tc.lang, x.id, x.label);
        P = Quran.prefs(); side(); options(language ? 'tafsirLanguage' : 'tafsirEdition', v);
      }, function () { App.toast('Could not load the list of tafsirs'); });
    }
    function sleepLabel() {
      if (!sleep) return 'Off';
      return sleep.end ? 'At the end of the surah' : T('Playback will stop in {0}', fmtTime(Math.max(0, sleep.until - Date.now())));
    }
    function pickSleep() {
      var list = [{ label: 'Off', min: 0, checked: !sleep }, { label: 'At the end of the surah', min: -1, checked: !!(sleep && sleep.end) }];
      [15, 30, 60, 90].forEach(function (m) { list.push({ label: T('{0} minutes', num(m)), min: m, checked: !!(sleep && sleep.min === m) }); });
      App.menu(T('Sleep timer'), list).then(function (x) {
        if (!x || closed) return;
        cancel('sleep'); sleep = null;
        if (x.min < 0) sleep = { end: true };
        if (x.min > 0) {
          sleep = { min: x.min, until: Date.now() + x.min * 60000 };
          later('sleep', x.min * 60000, function () { sleep = null; Quran.fadeOut(function () { App.toast('Sleep timer: playback stopped'); }); });
        }
        App.toast(sleep ? sleepLabel() : 'Sleep timer off');
      });
    }

    /* ---------- the remote ---------- */
    var keyAt = 0;
    function key(e) {
      var c = e.keyCode, now = Date.now();
      if (App.isBack(e)) return false;
      if (e.repeat && now - keyAt < 170) return true;             // a held key moves about six steps a second
      keyAt = now;
      if (c >= 48 && c <= 57) { askVerse(at.ch, function (x) { if (!closed) go(x.ch, x.n); }, c > 48 ? c - 48 : ''); return true; }
      if (c === K.INFO || c === K.YELLOW || c === K.BLUE || c === K.RED || c === K.GREEN) { options(); return true; }
      showBar(4000);
      if (c === K.ENTER || c === K.PLAYPAUSE) toggle();
      else if (c === K.PLAY) { if (snd.state !== 'playing') toggle(); }
      else if (c === K.PAUSE || c === K.STOP) { if (snd.state === 'playing' || snd.want) toggle(); }
      else if (c === K.UP || c === K.DOWN) step(c === K.DOWN ? 1 : -1);
      // the page is read from right to left: ◀ goes on, ▶ goes back
      else if (c === K.LEFT || c === K.RIGHT) turn(c === K.LEFT ? 1 : -1);
      else if (c === K.FF || c === K.RW) turnSurah(c === K.FF ? 1 : -1);
      // CH ▲▼: the pages of a long tafsir; without one, the surahs
      else if (c === K.CHUP || c === K.CHDN) { if (!(side1 && side1.pages > 1 && tafsirTo(side1.page + (c === K.CHDN ? 1 : -1)))) turnSurah(c === K.CHDN ? 1 : -1); }
      return true;
    }

    /* ---------- finger and mouse ---------- */
    function hit(x, y) {
      for (var i = 0; i < sheets.length; i++) {
        var L = sheets[i].layer, box1 = sheets[i].clip.getBoundingClientRect(), k = box1.width / (sheets[i].clip.offsetWidth || 1);
        if (!L || x < box1.left || x > box1.right || y < box1.top || y > box1.bottom) continue;
        var right = (box1.right - x) / k - g.padX - 6 * g.u, down = (y - box1.top) / k - g.padY - 6 * g.u + (L.R > g.n ? L.top * L.pitch : 0);
        var r = Math.floor((down - L.y0) / L.pitch), row = L.rows[r];
        if (!row || row.k !== 'words' || !L.byRow[r]) return null;
        for (var j = 0; j < row.words.length; j++) { var q = L.byRow[r][j]; if (right >= q.x - 8 * g.u && right <= q.x + q.wd + 8 * g.u) return { ch: row.words[j].ch, n: row.words[j].n }; }
        return null;
      }
      return null;
    }
    function inside(e, el) { return el && el.contains(e.target); }
    function onUi(e) { return !g || inside(e, bar) || inside(e, sideEl); }
    // from a finger or a wheel: the page moves by lines, past its end to the next one; the voice goes on where it is
    function roll(lines) {
      var L = sheets[0].layer; if (!L || !lines) return;
      if (g.whole) { turn(lines > 0 ? 1 : -1); return; }
      var end = Math.max(0, L.R - g.n), to = view.top + lines;
      setFree(true); showBar(4000);
      if (to > end && view.top === end) { if (view.p < Mushaf.PAGES) open(view.p + 1, 0); }
      else if (to < 0 && view.top === 0) { if (view.p > 1) open(view.p - 1, lastTop(view.p - 1)); }
      else open(view.p, clamp(to, 0, end));
    }
    var touch = null, tapAt = 0, tapT = 0;
    function scaleOf() { var r = root.getBoundingClientRect(); return r.width / (root.offsetWidth || 1) || 1; }
    function onStart(e) {
      touch = null;
      if (e.touches.length !== 1 || onUi(e)) return;
      var f = e.touches[0], L = sheets[0].layer;
      pointed = hit(f.clientX, f.clientY);
      touch = { x: f.clientX, y: f.clientY, dx: 0, dy: 0, k: scaleOf(), L: L, axis: '', t: Date.now(), tall: L && L.R > g.n };
    }
    function onMove(e) {
      var t = touch, f = e.touches[0]; if (!t || !f) return;
      t.dx = (f.clientX - t.x) / t.k; t.dy = (f.clientY - t.y) / t.k;
      if (!t.axis) {
        if (Math.abs(t.dx) < 14 && Math.abs(t.dy) < 14) return;
        t.axis = Math.abs(t.dx) > Math.abs(t.dy) ? 'x' : 'y'; pointed = null;
        if (t.L) { t.L.el.classList.add('still'); if (t.axis === 'y' && t.tall) mask(t.L, 0, t.L.R); }
      }
      if (e.cancelable !== false) e.preventDefault();
      if (!t.L) return;
      if (t.axis === 'x') shift(t.L, t.dx * 0.45);
      else if (t.tall) {
        var y = -t.L.top * t.L.pitch + t.dy, low = -(t.L.R - g.n) * t.L.pitch;
        if (y > 0) y *= 0.35; else if (y < low) y = low + (y - low) * 0.35;
        t.L.el.style.transform = 'translate(0,' + px(y) + ')';
      }
    }
    function onStop(e) {
      var t = touch; touch = null;
      if (!t) return;
      if (t.axis) {
        e.preventDefault();
        if (t.L) { t.L.el.classList.remove('still'); shift(t.L, 0); }
        if (t.axis === 'x') { if (Math.abs(t.dx) > 90 * g.u) turn(t.dx > 0 ? 1 : -1); return; }
        if (!t.tall) return;
        // where the finger left it, plus a little of its speed
        var speed = t.dy / Math.max(60, Date.now() - t.t), lines = Math.round(-(t.dy + speed * 180) / t.L.pitch), end = t.L.R - g.n;
        if (!lines) { mask(t.L, 0, t.L.R); later('mask', MOVE, function () { mask(t.L, t.L.top, t.L.top + g.n - 1); }); return; }
        var beyond = view.top + lines > end ? 1 : view.top + lines < 0 ? -1 : 0;
        if (beyond && (beyond > 0 ? view.top === end : view.top === 0) && Math.abs(lines) < 2) return;      // (a small tug at the end is not a page turn)
        roll(lines);
        return;
      }
      if (Date.now() - t.t > 500) return;                           // a long press: Options have opened
      e.preventDefault();                                           // (no mouse click after it)
      if (stuck) { toggle(); return; }
      var v = pointed; pointed = null;
      if (Date.now() - tapAt < 320 && v) { clearTimeout(tapT); tapAt = 0; choose('from', v); return; }
      tapAt = Date.now();
      clearTimeout(tapT);
      tapT = setTimeout(function () { if (closed) return; if (bar.classList.contains('off')) showBar(5000); else if (snd.state === 'playing') { cancel('bar'); bar.classList.add('off'); } else showBar(5000); }, 330);
    }
    var wheelSum = 0, wheelAt = 0;
    function onWheel(e) {
      if (onUi(e)) return;
      e.preventDefault(); e.stopPropagation();
      var now = Date.now(); if (now - wheelAt > 400) wheelSum = 0; wheelAt = now;
      wheelSum += (e.deltaMode === 1 ? 40 : 1) * e.deltaY;
      if (Math.abs(wheelSum) < 60 || now - (onWheel.last || 0) < 140) return;
      onWheel.last = now; roll(wheelSum > 0 ? (g.whole ? 1 : 2) : (g.whole ? -1 : -2)); wheelSum = 0;
    }
    function onClick(e) {
      if (Platform.touch || onUi(e) || e.button) return;
      if (stuck) { toggle(); return; }
      var v = hit(e.clientX, e.clientY);
      if (v) choose('from', v); else showBar(4000);
    }
    function onMouse(e) {
      if (e.type === 'mousedown') { if (e.button === 2) pointed = hit(e.clientX, e.clientY); return; }
      if (now2() - (onMouse.last || 0) < 120) return;
      onMouse.last = now2();
      root.style.cursor = !onUi(e) && hit(e.clientX, e.clientY) ? 'pointer' : '';
      showBar(3000);
    }
    function now2() { return Date.now(); }
    if (Platform.touch) {
      root.addEventListener('touchstart', onStart, { passive: true });
      root.addEventListener('touchmove', onMove, { passive: false });
      root.addEventListener('touchend', onStop, { passive: false });
      root.addEventListener('touchcancel', function () { if (touch && touch.L) { touch.L.el.classList.remove('still'); shift(touch.L, 0); } touch = null; }, { passive: true });
    } else {
      root.addEventListener('click', onClick);
      root.addEventListener('wheel', onWheel, { passive: false });
      root.addEventListener('mousemove', onMouse);
      root.addEventListener('mousedown', onMouse);
    }
    function onSize() { later('size', 220, function () { if (g && (root.offsetWidth !== g.W || root.offsetHeight !== g.H)) redraw(); }); }
    window.addEventListener('resize', onSize);
    // a TV leaves the sound running when another app opens: it stops there. Phones and PCs keep reciting.
    if (!Platform.touch && !mouse()) App.onHide = function () { if (!Quran.paused()) Quran.pause(); };

    /* ---------- opening ---------- */
    Backup.hold(true);
    root.appendChild(waitEl);
    main.appendChild(root);
    (P.tajweed && !Quran.textOnly() ? Quran.colourTest() : Promise.resolve()).then(function () {
      if (closed) return;
      layout(); moved(at.ch, at.n, true); load();
      showBar(6000);
    });

    return {
      key: key,
      close: function () {
        closed = true; Backup.hold(false);
        Object.keys(timers).forEach(function (k) { clearTimeout(timers[k]); });
        clearTimeout(tapT);
        window.removeEventListener('resize', onSize);
        if (!Platform.touch && !mouse()) App.onHide = null;
        Quran.stop();
      },
      // (for the tests)
      _at: at, _view: view, _g: function () { return g; }, _snd: snd, _sheets: function () { return sheets; }, _side: function () { return side1; }, _time: onTime, _end: onEnd, _timing: function () { return timing; }
    };
  }

  var BACKWARD = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2.6v14H6zM19 5v14L9.5 12z"/></svg>';
  var FORWARD = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.4 5H18v14h-2.6zM5 5l9.5 7L5 19z"/></svg>';
  var DOTS = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="19" r="2.2"/></svg>';
  var CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var AIM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="6"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/></svg>';
})();
