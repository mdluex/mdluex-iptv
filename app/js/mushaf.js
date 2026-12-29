/* The printed page of the Madani mushaf, drawn on the screen:
     - which word stands on which line (the numbers in mushaf-data.js; the same lines as the King Fahd prints),
     - the page fonts (every word is one drawing in the font of its page), fetched, retried and let go again,
     - the page's art: the arabesque frame, the surah's title banner, the name plates and the marks in the margin,
       drawn as vectors at exactly the size needed. The vine is "Islamic borders and corners" by ornamentsart
       (openclipart.org 205661, public domain), re-cut so that corner and repeat join without a seam.
   quran.js puts pages on the screen with it and follows the recitation. Plain ES5: it runs on 2015 TVs. */
var Mushaf = (function () {
  var PAGES = 604, R = null;

  /* ---------- the layout table ---------- */
  function nums(s) {
    var out = [], i = 0, c;
    while (i < s.length) {
      c = s.charAt(i++);
      if (c === '~') out.push(80 + s.charCodeAt(i++) - 42);
      else if (c === '}') { out.push((s.charCodeAt(i) - 42) * 80 + s.charCodeAt(i + 1) - 42); i += 2; }
      else out.push(c.charCodeAt(0) - 42);
    }
    return out;
  }
  function running(s) { var n = 0; return nums(s).map(function (g) { return (n += g); }); }
  function setOf(list) { var o = {}; list.forEach(function (n) { o[n] = 1; }); return o; }
  // the place of the last entry that is not after n
  function lastNotAfter(list, n) {
    var lo = 0, hi = list.length - 1;
    while (lo < hi) { var m = (lo + hi + 1) >> 1; if (list[m] <= n) lo = m; else hi = m - 1; }
    return lo;
  }
  function tables() {
    if (R) return R;
    var d = MUSHAF_DATA, i, n, t = {};
    t.words = nums(d.w);                       // words of each verse; the verse's end mark counts as one more
    t.at = []; n = 0;                          // the first word of each verse, counted through the whole Quran
    for (i = 0; i < t.words.length; i++) { t.at.push(n); n += t.words[i] + 1; }
    t.total = n;
    t.multi = {};                              // words drawn with more than one glyph
    running(d.g).forEach(function (w) { t.multi[w] = 2; });
    var many = Object.keys(t.multi);           // (integer keys: in rising order)
    running(d.b).forEach(function (j, x) { t.multi[many[j]] = +d.x.charAt(x); });
    t.allah = setOf(running(d.a));
    t.rub = running(d.r); t.sajda = setOf(running(d.s));
    t.rubAt = {}; t.rub.forEach(function (v, q) { t.rubAt[t.at[v]] = q + 1; });
    // the lines of each page (page 1 is at index 1), in the one-colour print and in the tajweed print
    var cut = function (all) { var out = [''], o = 0; for (var p = 1; p <= PAGES; p++) { out.push(all.substr(o, p < 3 ? 8 : 15)); o += out[p].length; } return out; };
    t.rows = cut(d.l); t.rowsV4 = cut(d.t);
    t.first = [0]; n = 0;                      // the first word of each page
    for (i = 1; i <= PAGES; i++) {
      t.first.push(n);
      for (var k = 0; k < t.rows[i].length; k++) { var c = t.rows[i].charCodeAt(k); if (c >= 97) n += c - 96; }
    }
    t.half = {}; d.h.forEach(function (x) { t.half[x[0]] = x[1]; });
    t.surahs = []; n = 0;
    d.c.forEach(function (c, x) {
      t.surahs.push({ id: x + 1, verses: c[0], place: c[1] ? 'madinah' : 'makkah', en: c[2], ar: c[3], basmala: x !== 0 && x !== 8, v0: n });
      n += c[0];
    });
    t.v0 = t.surahs.map(function (s) { return s.v0; });
    R = t;
    t.surahs.forEach(function (s) { s.page = pageOfWord(t.at[s.v0]); });
    return t;
  }
  function pageOfWord(w) { return lastNotAfter(tables().first, w) || 1; }
  function verseOfWord(w) { return lastNotAfter(tables().at, w); }
  function verseId(ch, n) { var s = tables().surahs[ch - 1]; return s.v0 + Math.max(1, Math.min(s.verses, n || 1)) - 1; }
  function verseAt(id) { var t = tables(), s = lastNotAfter(t.v0, id); return { ch: s + 1, n: id - t.v0[s] + 1, id: id }; }
  function wordId(ch, n, p) { var t = tables(), v = verseId(ch, n); return t.at[v] + Math.max(1, Math.min(t.words[v] + 1, p || 1)) - 1; }
  function quarterOf(id) { return lastNotAfter(tables().rub, id) + 1; }          // 1-240
  function juzOf(id) { return Math.floor((quarterOf(id) - 1) / 8) + 1; }          // 1-30

  /* One page: { p, rows: [{ k: 'words', words: [...] } | { k: 'title', ch } | { k: 'basmala', ch }], titleBefore }.
     A word: { w: its number in the Quran, ch, n: verse, p: place in the verse, end: the verse's end mark, s: its glyphs,
     cut: 1 or 2 where the print divides it between two lines (only in 13:37) }
     print: 'v4' for the tajweed print, whose lines often break at other words. */
  var pageCache = {}, pageOrder = [];
  function page(p, print) {
    var key = (print || '') + p, half = null;
    if (pageCache[key]) return pageCache[key];
    var t = tables(), w = t.first[p], code = 0xFC41, rows = (print === 'v4' ? t.rowsV4 : t.rows)[p], out = { p: p, rows: [], titleBefore: 0 };
    var v = verseAt(verseOfWord(Math.min(w, t.total - 1)));
    for (var r = 0; r < rows.length; r++) {
      var c = rows.charAt(r);
      if (c === '*' || c === '=') {
        // (these lines stand right before the surah they belong to: the next word is its first)
        out.rows.push({ k: c === '*' ? 'title' : 'basmala', ch: w < t.total ? verseAt(verseOfWord(w)).ch : 114 });
        continue;
      }
      var words = half ? [half] : []; half = null;
      for (var k = c.charCodeAt(0) - 96; k > 0; k--, w++) {
        if (w >= t.at[v.id] + t.words[v.id] + 1) v = verseAt(v.id + 1);
        var pos = w - t.at[v.id] + 1, s = '';
        for (var g = t.multi[w] || 1; g > 0; g--) s += String.fromCharCode(code++);
        words.push({ w: w, ch: v.ch, n: v.n, id: v.id, p: pos, end: pos === t.words[v.id] + 1, s: s, allah: !!t.allah[w] });
      }
      if (t.half[p] === r + 1) {
        var z = words[words.length - 1];
        half = Object.assign({}, z, { s: z.s.slice(1), cut: 2 }); z.s = z.s.charAt(0); z.cut = 1;
      }
      out.rows.push({ k: 'words', words: words });
    }
    // a surah whose title is the last line of the page before (its basmala or first verse opens this page)
    if (p > 1 && print !== 'v4' && t.rows[p - 1].slice(-1) === '*') out.titleBefore = verseAt(verseOfWord(t.first[p])).ch;
    pageCache[key] = out; pageOrder.push(key);
    if (pageOrder.length > 24) delete pageCache[pageOrder.shift()];
    return out;
  }
  // the first word of a page, and the verses that begin on it
  function pageStart(p) { return verseAt(verseOfWord(tables().first[p])); }
  // the line (0-14) a word stands on, on its page
  function rowOfWord(w, print) {
    var t = tables(), p = pageOfWord(w), n = t.first[p], rows = (print === 'v4' ? t.rowsV4 : t.rows)[p];
    for (var r = 0; r < rows.length; r++) { var c = rows.charCodeAt(r); if (c >= 97) { n += c - 96; if (w < n) return r; } }
    return rows.length - 1;
  }

  /* ---------- the page's art ---------- */
  // the vine: a corner (1227 square) and one repeat (891 wide), 640 thick, outer edge at the top
  var VINE_CORNER = 'M434 0L434 0C240-2 89 29 94 80C95 88 100 97 109 106C100 97 88 95 80 94C21 88-10 286 3 519C11 671 71 766 135 781C135 781 135 781 135 781C135 781 135 781 135 781L135 781L135 781C135 781 135 781 135 781L135 781L135 781C135 781 135 781 135 781C135 781 135 781 135 781L135 781C135 781 135 781 135 781C135 781 134 781 134 781C70 796 8 896 6 1003C5 1085 39 1172 135 1225L591 1225C446 1209 459 1114 326 1167C336 1065 286 1055 245 1036C279 1088 271 1187 193 1192C114 1196 73 1150 99 1023C128 1028 157 1031 176 1003C68 960 149 900 82 870C104 848 158 789 173 821C203 891 244 825 264 854C323 940 391 861 372 1056C456 968 439 888 377 812C437 800 481 859 523 923C384 1014 556 1169 641 1175C595 1109 564 1037 586 949C555 874 506 822 447 782L447 781C506 741 563 669 594 594C669 563 741 506 781 447L781 447C822 506 874 555 949 586C1037 564 1109 595 1175 641C1169 556 1014 384 923 523C859 481 800 437 812 377C888 439 967 456 1056 372C861 391 940 323 854 264C825 244 891 203 821 173C788 159 848 104 869 82C900 149 960 68 1003 176C1031 157 1028 128 1023 99C1150 73 1196 114 1192 193C1187 271 1088 279 1036 245C1055 286 1065 336 1167 326C1112 462 1215 445 1226 601C1226 599 1227 597 1227 594L1227 135C1227 136 1226 136 1226 137C1173 39 1086 5 1003 6C896 8 796 70 781 134C781 134 781 135 781 135C781 135 781 135 781 135L781 135C781 135 781 135 781 135C781 135 781 135 781 135C781 135 781 135 781 135L781 135C781 135 781 135 781 135C781 135 781 135 781 135C781 135 781 135 781 135C781 135 781 135 781 135C781 135 781 135 781 135C766 71 671 11 519 3C490 1 461 0 434 0ZM340 40C408 39 482 55 541 101C536 130 533 158 561 178C603 71 663 151 694 84C715 106 774 160 742 175C672 205 738 245 709 266C624 324 703 392 508 373C596 456 675 440 751 378C763 438 686 508 598 555C660 474 503 450 467 467C450 503 474 660 556 597C511 680 447 753 389 752C385 752 381 752 378 751C440 675 456 596 373 508C392 703 324 624 266 709C245 738 205 672 175 741C160 774 106 715 84 694C151 663 71 603 178 561C158 533 130 536 101 541C-22 384 70 114 122 173C174 232 109 307 49 320C91 335 133 363 198 285C255 419 316 332 435 435C333 316 419 255 285 198C363 133 335 91 320 49C307 109 232 173 173 122C137 89 228 41 340 40ZM483 483C539 480 562 523 554 554C550 555 546 555 542 555L542 555C513 556 481 532 483 483ZM782 486L782 487C757 510 748 532 747 552C745 585 767 614 782 645L782 645C805 596 847 550 782 486ZM552 747C532 748 511 757 487 781L486 781C510 806 532 815 552 816C585 818 615 796 646 781L645 781C615 767 585 745 552 747Z';
  var VINE_REPEAT = 'M0 640L0 481C66 545 24 591 0 640ZM891 640C867 591 825 545 891 481L891 640ZM394 636C328 590 256 559 168 581C93 549 41 500 0 440L0 128C15 64 115 2 222 0C305-1 392 33 445 131C498 33 585-1 669 0C776 2 876 64 891 128L891 440C850 500 798 549 723 581C634 559 563 590 496 636C503 551 657 379 748 517C813 475 872 432 860 371C784 434 704 450 616 366C811 386 732 317 818 258C847 238 781 197 850 167C883 153 824 98 802 75C772 143 711 62 669 170C640 151 643 122 649 93C522 67 475 108 480 187C485 266 584 273 636 240C616 280 607 330 504 320C559 457 457 439 445 596C434 439 331 457 386 320C284 330 274 280 255 240C307 273 406 266 411 187C416 108 369 67 242 93C247 122 250 151 222 170C179 62 119 143 88 75C67 98 7 153 40 167C110 197 44 238 73 258C159 317 79 386 275 366C186 450 107 434 31 371C19 432 78 475 142 517C233 379 388 551 394 636Z';
  var INK = '#a8251d', VINE = '#bd3f35', SOFT = '#d0574d', PINK = '#fbe3de', PAPER = '#fffaf0', CREAM = '#fcf8dc';
  function r1(n) { return Math.round(n * 100) / 100; }
  function svg(w, h, body) {
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + r1(w) + '" height="' + r1(h) + '" viewBox="0 0 ' + r1(w) + ' ' + r1(h) + '">' + body + '</svg>';
  }
  // as a picture of its own: painted once, whatever moves over it
  function picture(markup, cls) {
    var im = document.createElement('img');
    im.className = cls || ''; im.alt = ''; im.setAttribute('draggable', 'false');
    im.src = 'data:image/svg+xml,' + encodeURIComponent(markup);
    return im;
  }
  function use(id, m) { return '<use xlink:href="#' + id + '" transform="matrix(' + m.map(function (n) { return Math.round(n * 1e5) / 1e5; }).join(' ') + ')"/>'; }
  /* The vine around a box x, y, w, h: b thick, a whole number of repeats on each side (each stretched a hair to fit).
     The thin stroke in the vine's own colour closes the hairline where two pieces meet. */
  function vineBox(x, y, w, h, b) {
    var k = b / 640, C = 1227 * k, out = '';
    var nx = Math.max(1, Math.round((w - 2 * C) / (891 * k))), ny = Math.max(1, Math.round((h - 2 * C) / (891 * k)));
    var sx = (w - 2 * C) / (nx * 891), sy = (h - 2 * C) / (ny * 891), i;
    for (i = 0; i < nx; i++) out += use('r', [sx, 0, 0, k, x + C + i * 891 * sx, y]) + use('r', [sx, 0, 0, -k, x + C + i * 891 * sx, y + h]);
    for (i = 0; i < ny; i++) out += use('r', [0, sy, k, 0, x, y + C + i * 891 * sy]) + use('r', [0, sy, -k, 0, x + w, y + C + i * 891 * sy]);
    return out + use('c', [k, 0, 0, k, x, y]) + use('c', [-k, 0, 0, k, x + w, y]) + use('c', [k, 0, 0, -k, x, y + h]) + use('c', [-k, 0, 0, -k, x + w, y + h]);
  }
  function vines(body) { return '<g fill="' + VINE + '" stroke="' + VINE + '" stroke-width="9">' + body + '</g>'; }
  // two rows of the vine, mirrored: the ground of the surah's title and of the opening pages' panels
  function vineRows(w, h, o) {
    var k = (h - 2 * o) / 1280, n = Math.max(1, Math.round((w - 2 * o) / (891 * k))), sx = (w - 2 * o) / (n * 891), i, v = '';
    for (i = 0; i < n; i++) v += use('r', [sx, 0, 0, k, o + i * 891 * sx, o]) + use('r', [sx, 0, 0, -k, o + i * 891 * sx, h - o]);
    return '<rect x="' + r1(o) + '" y="' + r1(o) + '" width="' + r1(w - 2 * o) + '" height="' + r1(h - 2 * o) + '" fill="' + PINK + '"/>' + vines(v);
  }
  var VINE_DEFS = '<defs><path id="c" d="' + VINE_CORNER + '"/><path id="r" d="' + VINE_REPEAT + '"/></defs>';
  function ring(x, y, w, h, t, fill) {
    return '<path fill="' + fill + '" fill-rule="evenodd" d="M' + [r1(x), r1(y)] + 'h' + r1(w) + 'v' + r1(h) + 'h' + r1(-w) + 'zM' + [r1(x + t), r1(y + t)] + 'v' + r1(h - 2 * t) + 'h' + r1(w - 2 * t) + 'v' + r1(2 * t - h) + 'z"/>';
  }
  /* The page: paper, a rule, the vine band, a double rule inside it. u scales the rules. frameInset(b, u) is how far in
     the text area starts. */
  function frameInset(b, u) { return b + 17 * u; }
  function frame(w, h, b, u) {
    var o = 6 * u, i = o + b;
    return svg(w, h, VINE_DEFS +
      '<rect width="' + w + '" height="' + h + '" fill="' + PAPER + '"/>' + ring(0, 0, w, h, 2.6 * u, INK) +
      ring(o, o, w - 2 * o, h - 2 * o, b, PINK) +
      vines(vineBox(o, o, w - 2 * o, h - 2 * o, b)) +
      ring(i + 2.5 * u, i + 2.5 * u, w - 2 * i - 5 * u, h - 2 * i - 5 * u, 2.6 * u, INK) +
      '<rect x="' + r1(i + 5 * u) + '" y="' + r1(i + 5 * u) + '" width="' + r1(w - 2 * i - 10 * u) + '" height="' + r1(h - 2 * i - 10 * u) + '" fill="' + CREAM + '"/>' +
      ring(i + 8 * u, i + 8 * u, w - 2 * i - 16 * u, h - 2 * i - 16 * u, 1.3 * u, SOFT));
  }
  // a long plate with ogee ends (surah, juz, page number); it clears the vine around itself
  function platePath(x, y, w, h) {
    var e = h * 0.62, m = y + h / 2, f = function (a, b) { return r1(a) + ' ' + r1(b); };
    return 'M' + f(x + e, y) + 'L' + f(x + w - e, y) + 'C' + f(x + w - e * 0.45, y) + ' ' + f(x + w - e * 0.55, y + h * 0.36) + ' ' + f(x + w, m) +
      'C' + f(x + w - e * 0.55, y + h * 0.64) + ' ' + f(x + w - e * 0.45, y + h) + ' ' + f(x + w - e, y + h) + 'L' + f(x + e, y + h) +
      'C' + f(x + e * 0.45, y + h) + ' ' + f(x + e * 0.55, y + h * 0.64) + ' ' + f(x, m) + 'C' + f(x + e * 0.55, y + h * 0.36) + ' ' + f(x + e * 0.45, y) + ' ' + f(x + e, y) + 'Z';
  }
  function plate(w, h, u) {
    var p = 7 * u, d = platePath(p, p, w - 2 * p, h - 2 * p), q = p + 4.5 * u;
    return svg(w, h, '<path d="' + d + '" fill="' + PAPER + '" stroke="' + PAPER + '" stroke-width="' + 11 * u + '" stroke-linejoin="round"/>' +
      '<path d="' + d + '" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="' + 2.6 * u + '" stroke-linejoin="round"/>' +
      '<path d="' + platePath(q + 3 * u, q, w - 2 * q - 6 * u, h - 2 * q) + '" fill="none" stroke="' + SOFT + '" stroke-width="' + 1.2 * u + '"/>');
  }
  // the player bar: the plate's shape in the deep red of the mushaf's cover
  function bar(w, h, u) {
    var p = 2 * u, q = p + 7 * u;
    return svg(w, h, '<path d="' + platePath(p, p, w - 2 * p, h - 2 * p) + '" fill="#6e140f" stroke="#f0b9b1" stroke-width="' + 2.6 * u + '"/>' +
      '<path d="' + platePath(q + 7 * u, q, w - 2 * q - 14 * u, h - 2 * q) + '" fill="none" stroke="' + SOFT + '" stroke-width="' + 1.5 * u + '"/>');
  }
  // the round marks in the margin and in the banner: a scalloped rosette
  function rosette(d, u, fill) {
    var c = d / 2, R0 = c - 5 * u, n = 16, s = '', i;
    for (i = 0; i <= n; i++) {
      var a = i * 2 * Math.PI / n, x = c + R0 * 0.93 * Math.cos(a), y = c + R0 * 0.93 * Math.sin(a), l = R0 * 0.19;
      s += (i ? 'A' + r1(l) + ' ' + r1(l) + ' 0 0 1 ' : 'M') + r1(x) + ' ' + r1(y);
    }
    return '<path d="' + s + 'Z" fill="' + PAPER + '" stroke="' + PAPER + '" stroke-width="' + 7 * u + '"/><path d="' + s + 'Z" fill="' + (fill || PINK) + '" stroke="' + INK + '" stroke-width="' + 2.2 * u + '"/>' +
      '<circle cx="' + c + '" cy="' + c + '" r="' + r1(R0 * 0.8) + '" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="' + 1.8 * u + '"/><circle cx="' + c + '" cy="' + c + '" r="' + r1(R0 * 0.73) + '" fill="none" stroke="' + SOFT + '" stroke-width="' + u + '"/>';
  }
  /* The surah's title: the vine in two mirrored rows, a medallion on each side (order, verses) and the name plate */
  function banner(w, h, u) {
    var g = bannerParts(w, h), px = g.plate, d = platePath(px, 1.5 * u, w - 2 * px, h - 3 * u);
    return svg(w, h, VINE_DEFS + '<rect width="' + r1(w) + '" height="' + r1(h) + '" fill="' + PAPER + '"/>' + ring(0, 0, w, h, 2.2 * u, INK) + vineRows(w, h, 5 * u) +
      '<path d="' + d + '" fill="' + CREAM + '" stroke="' + PAPER + '" stroke-width="' + 9 * u + '"/><path d="' + d + '" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="' + 2.6 * u + '"/>' +
      '<path d="' + platePath(px + 9 * u, 6 * u, w - 2 * px - 18 * u, h - 12 * u) + '" fill="none" stroke="' + SOFT + '" stroke-width="' + 1.3 * u + '"/>' +
      '<g transform="translate(' + r1(g.medal - g.d / 2) + ' ' + r1((h - g.d) / 2) + ')">' + rosette(g.d, u) + '</g><g transform="translate(' + r1(w - g.medal - g.d / 2) + ' ' + r1((h - g.d) / 2) + ')">' + rosette(g.d, u) + '</g>');
  }
  function bannerParts(w, h) { return { d: h * 0.98, medal: h * 1.18, plate: h * 1.86 }; }

  /* ---------- the page fonts ---------- */
  var FONT_URL = {
    v2: 'https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p',             // one colour
    v4: 'https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/woff2/p'       // the tajweed print's colours
  };
  var faces = {}, clock = 0;
  function bytes(url, tries) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true); x.responseType = 'arraybuffer'; x.timeout = 12000;
      x.onload = function () { if (x.status === 200 && x.response && x.response.byteLength > 1000) res(x.response); else rej(new Error('font ' + x.status)); };
      x.onerror = x.ontimeout = function () { rej(new Error('font')); };
      x.send();
    }).then(null, function (e) {
      if (tries <= 0) throw e;
      return new Promise(function (r) { setTimeout(r, 900); }).then(function () { return bytes(url, tries - 1); });
    });
  }
  /* The font of a page, ready to draw with: resolves to its family name. It is fetched as bytes: a font taken straight
     from an address blocks a TV for ~2 s while it is decoded, from bytes a few milliseconds. */
  function font(kind, p) {
    var k = kind + 'p' + p, f = faces[k];
    if (!f) {
      f = faces[k] = { p: p, face: null };
      f.job = (typeof FontFace === 'undefined' ? Promise.reject(new Error('no FontFace')) : bytes(FONT_URL[kind] + p + '.woff2', 2))
        .then(function (buf) { return new FontFace('qm' + k, buf).load(); })
        .then(function (face) { f.face = face; document.fonts.add(face); return 'qm' + k; })
        .then(null, function (e) { delete faces[k]; throw e; });
    }
    f.used = ++clock;
    return f.job;
  }
  /* How wide each word is in the one-colour page font: a table of its own, fetched from the app when the Quran is first
     opened. Without it (false) the words are measured, as they are in the other fonts. */
  var wide = null;
  function widths() {
    if (!wide) wide = new Promise(function (res) {
      var own = document.querySelector('script[src*="js/mushaf.js"]'), s = document.createElement('script');
      s.src = own ? own.getAttribute('src').replace('mushaf.js', 'mushaf-widths.js') : 'js/mushaf-widths.js';
      s.onload = function () { res(typeof MUSHAF_WIDTHS === 'string'); };
      s.onerror = function () { res(false); };
      document.head.appendChild(s);
    });
    return wide;
  }
  // in the letters' size; 0: not known
  function widthOf(w) { return typeof MUSHAF_WIDTHS === 'string' ? ((MUSHAF_WIDTHS.charCodeAt(2 * w) - 42) * 80 + MUSHAF_WIDTHS.charCodeAt(2 * w + 1) - 42) / 1000 : 0; }
  // the size at which a page's tajweed font matches the one-colour print
  function scaleOf(p) { return typeof MUSHAF_SCALE === 'string' ? ((MUSHAF_SCALE.charCodeAt(2 * p - 2) - 42) * 80 + MUSHAF_SCALE.charCodeAt(2 * p - 1) - 42) / 1000 : 0.96; }
  function fontReady(kind, p) { var f = faces[kind + 'p' + p]; return !!(f && f.face); }
  /* A long reading opens hundreds of pages: only the newest fonts are kept in memory (and page 1's: the basmala) */
  function trimFonts(max) {
    var list = Object.keys(faces).filter(function (k) { return faces[k].face && faces[k].p !== 1; }).sort(function (a, b) { return faces[b].used - faces[a].used; });
    list.slice(max || 10).forEach(function (k) { try { document.fonts['delete'](faces[k].face); } catch (e) {} delete faces[k]; });
  }

  return {
    PAGES: PAGES, tables: tables, page: page, pageStart: pageStart, verseAt: verseAt, verseId: verseId, wordId: wordId, verseOfWord: verseOfWord,
    pageOfWord: pageOfWord, rowOfWord: rowOfWord, juzOf: juzOf, quarterOf: quarterOf,
    surahs: function () { return tables().surahs; }, surah: function (ch) { return tables().surahs[ch - 1]; },
    frame: frame, frameInset: frameInset, plate: plate, bar: bar, banner: banner, bannerParts: bannerParts,
    medal: function (d, u) { return svg(d, d, rosette(d, u)); }, picture: picture,
    widths: widths, widthOf: widthOf, scaleOf: scaleOf, font: font, fontReady: fontReady, trimFonts: trimFonts
  };
})();
