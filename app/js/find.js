/* Finding titles by name. Capital letters, accents, punctuation, the Arabic vowel marks and the different ways to write
   alef, yaa and taa marbuta don't matter, nor does the order of the words: "spider man" and "spiderman" both find
   Spider-Man, "احمد" finds أحمد. A playlist can hold 50 000 names, so they are made ready once, a few milliseconds at a
   time, and kept as one long text that is quick to look through on a TV. */
var Find = (function () {
  var MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B-\u200F\u202A-\u202E]/g;
  var GAPS = /[\x00-\/:-@\[-`{-~\u00A0-\u00BF\u00D7\u00F7\u2000-\u206F\u060C\u061B\u061F\u066A-\u066D\u2190-\u2BFF\u3000-\u303F\uFD3E\uFD3F]+/g;
  function plain(s) {
    s = String(s == null ? '' : s).toLowerCase();
    if (/[^\x00-\x7f]/.test(s)) {
      s = s.replace(MARKS, '').replace(/[أإآٱ]/g, 'ا').replace(/[ىیئ]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ک/g, 'ك')
        .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x660); })
        .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x6F0); });
      if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    return s.replace(/['\u2018\u2019\u00B4`]/g, '').replace(/&/g, ' and ').replace(GAPS, ' ').replace(/^ | $/g, '');
  }

  function make(list, keys) {
    var at = new Int32Array(list.length + 1), n = 1;
    for (var i = 0; i < keys.length; i++) { at[i] = n; n += keys[i].length + 1; }
    at[keys.length] = n;
    return { list: list, text: '\n' + keys.join('\n') + '\n', at: at };
  }
  /* a list made ready for searching; the remote stays quick meanwhile */
  function index(list, nameOf) {
    return new Promise(function (done) {
      var keys = [], i = 0;
      (function part() {
        var t0 = Date.now();
        for (; i < list.length; i++) {
          if (i % 100 === 99 && Date.now() - t0 > 10) { keys.push(plain(nameOf(list[i]))); i++; setTimeout(part, 0); return; }
          keys.push(plain(nameOf(list[i])));
        }
        done(make(list, keys));
      })();
    });
  }

  /* how well a name fits: 0 the very name, 1 it begins so (or does after a provider's short "AR | "), 2 the words are in
     it as typed, 3 each word begins one of its words, 4 they are inside its words */
  function rank(key, q, words) {
    var k = ' ' + key, p = k.indexOf(' ' + q);
    if (p === 0) return key.length === q.length ? 0 : 1;
    if (p > 0) return p <= 6 ? 1.5 : 2;
    for (var i = 0; i < words.length; i++) if (k.indexOf(' ' + words[i]) < 0) return 4;
    return 3;
  }
  /* the names in the list that fit, best first: { total, items (at most o.limit) }; o.skip(item) leaves some out */
  function search(ix, typed, o) {
    o = o || {};
    var q = plain(typed), words = q ? q.split(' ') : [], n = ix.list.length, text = ix.text, at = ix.at, limit = o.limit || 60, out = [], seen = {};
    if (!words.length || !n) return { total: 0, items: [] };
    function lineAt(pos, lo) {
      for (var hi = n - 1; lo < hi;) { var mid = (lo + hi + 1) >> 1; if (at[mid] <= pos) lo = mid; else hi = mid - 1; }
      return lo;
    }
    function add(i, r) {
      if (seen[i]) return;
      seen[i] = 1;
      if (!o.skip || !o.skip(ix.list[i])) out.push({ i: i, r: r });
    }
    // the longest word is looked for in the whole text, the others only in the names that have it
    var big = words.reduce(function (a, b) { return b.length > a.length ? b : a; }), pos = 0, i = 0;
    while (i < n && (pos = text.indexOf(big, pos)) >= 0) {
      i = lineAt(pos, i);
      var key = text.slice(at[i], at[i + 1] - 1);
      if (words.every(function (w) { return key.indexOf(w) >= 0; })) add(i, rank(key, q, words));
      pos = at[++i];
    }
    // written as one word here and as two there
    var tight = words.join('');
    if (tight.length >= 4 && out.length < limit) {
      var re = new RegExp('[ \\n]' + tight.split('').join(' ?'), 'g'), m;
      while ((m = re.exec(text))) { i = lineAt(m.index + 1, 0); add(i, 5); re.lastIndex = Math.max(re.lastIndex, at[i + 1] - 1); }
    }
    out.sort(function (a, b) { return a.r - b.r || a.i - b.i; });
    return { total: out.length, items: out.slice(0, limit).map(function (x) { return ix.list[x.i]; }) };
  }
  /* the same for a short list, at once */
  function quick(list, typed, nameOf, o) { return search(make(list, list.map(function (x) { return plain(nameOf(x)); })), typed, o); }

  return { plain: plain, index: index, search: search, quick: quick };
})();
