/* The Quran's text, tafsir, reciters and sound. Quran.com (Quran Foundation) supplies the text, tajweed and tafsir;
   MP3Quran and Quran.com supply the reciters. The printed page itself is mushaf.js; the screens are quranread.js.
   Tajweed colours, tafsir, the surah banners, reciter search and the MP3Quran v4 reciters are the work of
   Abdelrahman Ahmed Ismail (github.com/bahr-hub/mdluex-iptv), merged here. */
var Quran = (function () {
  /* ---------- where the Quran data comes from ----------
     Quran.com has two doors to the same data (the same paths under both):
       - its new API (Quran Foundation), which asks for a signed token on every call. The app never holds the secret
         that signs it: a short-lived token is handed out by the app's key page (see keys.js) when there is one;
       - its public API, which asks for nothing. Used when there is no token, or when the new API refuses a call.
     So the reader works with or without keys. */
  var API = "https://api.quran.com/api/v4";
  var MP3Q_API = "https://api.mp3quran.net/v4";
  var qfOffUntil = 0;
  function content(path, ms) {
    var K = typeof Keys !== "undefined" ? Keys : null;
    if (!K || Date.now() < qfOffUntil) return getJSON(API + path, ms);
    return K.qf().then(function (q) {
      // a pre-production client reads Quran Foundation's test copy (other tafsir and mushaf numbers, no promise that
      // the text is the released one): the Quran is read from it only with a production client
      if (!q || /prelive/.test(q.api || "")) return getJSON(API + path, ms);
      return getJSON((q.api || "https://apis.quran.foundation/content/api/v4") + path, ms, { "x-auth-token": q.token, "x-client-id": q.clientId })
        .then(null, function (e) {
          // (one thing it does not have is only that request's matter)
          if (!e || (e.http !== 400 && e.http !== 404)) qfOffUntil = Date.now() + 10 * 60000;   // refused or unreachable: the public API for the next 10 minutes
          return getJSON(API + path, ms);
        });
    }, function () { return getJSON(API + path, ms); });
  }
  // (module caches stay small: only the newest entries are kept)
  function keep(cache, order, key, value, max) {
    cache[key] = value; order.push(key);
    while (order.length > max) delete cache[order.shift()];
    return value;
  }

  /* ---------- tafsir ---------- */
  var tafsirCatalogCache = null;
  /* The tafsirs come in eight languages. Each language keeps its own chosen edition. */
  var TAFSIR_LANGS = {
    arabic: { name: "العربية", rtl: true, title: "التفسير", verse: "الآية ", none: "لا يتوفر تفسير لهذه الآية." },
    english: { name: "English", title: "Tafsir", verse: "Verse " },
    urdu: { name: "اردو", rtl: true, title: "تفسیر", verse: "آیت " },
    bengali: { name: "বাংলা", title: "তাফসীর", verse: "আয়াত " },
    russian: { name: "Русский", title: "Тафсир", verse: "Аят " },
    spanish: { name: "Español", title: "Tafsir", verse: "Aleya " },
    swahili: { name: "Kiswahili", title: "Tafsiri", verse: "Aya " },
    kurdish: { name: "کوردی", rtl: true, title: "تەفسیر", verse: "ئایەتی " }
  };
  function tafsirChoice(p) {
    p = p || prefs();
    var lang = TAFSIR_LANGS[p.tafsirLanguage] ? p.tafsirLanguage : "arabic", L = TAFSIR_LANGS[lang];
    var ids = p.tafsirIds || {}, names = p.tafsirNames || {};
    return {
      lang: lang, label: L.name, rtl: !!L.rtl, title: L.title, verse: L.verse,
      none: L.none || "No tafsir is available for this verse.",
      id: lang === "arabic" ? p.tafsirAr : lang === "english" ? p.tafsirEn : ids[lang],
      name: lang === "arabic" ? (p.tafsirArName || "التفسير الميسر") : lang === "english" ? (p.tafsirEnName || "Ibn Kathir (Abridged)") : (names[lang] || "")
    };
  }
  function setTafsir(lang, id, name) {
    if (lang === "arabic") { setPref("tafsirAr", id); setPref("tafsirArName", name); }
    else if (lang === "english") { setPref("tafsirEn", id); setPref("tafsirEnName", name); }
    else {
      var p = prefs(), ids = p.tafsirIds || {}, names = p.tafsirNames || {};
      ids[lang] = id; names[lang] = name;
      setPref("tafsirIds", ids); setPref("tafsirNames", names);
    }
  }
  function loadTafsirCatalogs() {
    if (tafsirCatalogCache) return tafsirCatalogCache;
    tafsirCatalogCache = Promise.all([content("/resources/tafsirs?language=ar"), content("/resources/tafsirs?language=en")])
      .then(function (results) {
        var out = {};
        function put(list, only) {
          (list || []).forEach(function (item) {
            var lang = String(item.language_name || "").toLowerCase();
            if (!TAFSIR_LANGS[lang] || (only ? lang !== only : lang === "arabic")) return;
            (out[lang] = out[lang] || []).push(item);
          });
        }
        put(results[0].tafsirs, "arabic");   // Arabic editions with their Arabic names
        put(results[1].tafsirs, null);       // the other languages
        return out;
      })
      .catch(function (error) { tafsirCatalogCache = null; throw error; });
    return tafsirCatalogCache;
  }
  /* about a surah: its themes and background, in Arabic or English */
  var infoCache = {};
  function chapterInfo(id) {
    var lang = typeof I18N !== "undefined" && I18N.rtl ? "ar" : "en", k = id + ":" + lang;
    if (!infoCache[k]) infoCache[k] = content("/chapters/" + encodeURIComponent(id) + "/info?language=" + lang)
      .then(function (d) { return (d && d.chapter_info) || null; })
      .then(null, function (e) { delete infoCache[k]; throw e; });
    return infoCache[k];
  }
  function tafsirLabel(item, displayLanguage) {
    var translated = item.translated_name;
    if (translated && String(translated.language_name || "").toLowerCase() === displayLanguage && translated.name) return translated.name;
    return item.name || item.slug || String(item.id);
  }
  var tafsirTextCache = {}, tafsirTextOrder = [];
  function tafsirText(tafsirId, verseKey) {
    var cacheKey = tafsirId + ":" + verseKey;
    if (tafsirTextCache[cacheKey]) return tafsirTextCache[cacheKey];
    return keep(tafsirTextCache, tafsirTextOrder, cacheKey, content("/tafsirs/" + encodeURIComponent(tafsirId) + "/by_ayah/" + encodeURIComponent(verseKey))
      .then(function (data) {
        var t = data && data.tafsir;
        if (!t || !t.text) return null;
        // some editions explain several verses in one text: which ones it covers
        var in1 = Object.keys(t.verses || {}).map(function (k) { return Number(k.split(":")[1]); }).filter(Boolean).sort(function (a, b) { return a - b; });
        var own = Number(String(verseKey).split(":")[1]);
        return { verse_key: verseKey, text: t.text, from: in1.length > 1 ? in1[0] : own, to: in1.length > 1 ? in1[in1.length - 1] : own };
      })
      .catch(function (error) { delete tafsirTextCache[cacheKey]; throw error; }), 40);
  }
  var tafsirPageCache = {}, tafsirPageOrder = [];
  function tafsirPage(tafsirId, pageNumber) {
    var cacheKey = tafsirId + ":" + pageNumber;
    if (tafsirPageCache[cacheKey]) return tafsirPageCache[cacheKey];
    return keep(tafsirPageCache, tafsirPageOrder, cacheKey, content("/tafsirs/" + encodeURIComponent(tafsirId) + "/by_page/" + encodeURIComponent(pageNumber) + "?per_page=50")
      .then(function (data) {
        var byVerse = {};
        (data.tafsirs || []).forEach(function (item) { if (item && item.verse_key) byVerse[item.verse_key] = item; });
        return byVerse;
      })
      .catch(function (error) { delete tafsirPageCache[cacheKey]; throw error; }), 12);
  }
  function tafsirToPlainText(html) {
    var source = String(html || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, "\n\n");
    try {
      if (typeof DOMParser !== "undefined") {
        var doc = new DOMParser().parseFromString(source, "text/html");
        Array.prototype.forEach.call(doc.querySelectorAll("script, style"), function (node) { if (node.parentNode) node.parentNode.removeChild(node); });
        return (doc.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
      }
    } catch (e) {}
    return source.replace(/<[^>]*>/g, "").replace(/\n{3,}/g, "\n\n").trim();
  }

  /* ---------- reciters (MP3Quran v4: Hafs, the whole Quran, with verse timings; most have word timings too) ----------
     The great Egyptian reciters come first, in this order, Al-Husary first of all and the default; the others follow
     by name. The list is kept on the device for a week, so the Quran opens at once and works when MP3Quran is slow. */
  var PINNED = [
    ["mahmoud-husary/r1", "محمود خليل الحصري", "Mahmoud Khalil Al-Husary"],
    ["abdulbasit-abdulsamad/r3", "عبد الباسط عبد الصمد (مرتل)", "Abdul Basit Abdul Samad (Murattal)"],
    ["muhammad-minshawi/r1", "محمد صديق المنشاوي", "Muhammad Siddiq Al-Minshawi"],
    ["abdulbasit-abdulsamad/r1", "عبد الباسط عبد الصمد (مجود)", "Abdul Basit Abdul Samad (Mujawwad)"],
    ["muhammad-minshawi/r2", "محمد صديق المنشاوي (مجود)", "Al-Minshawi (Mujawwad)"],
    ["mahmoud-husary/r2", "محمود خليل الحصري (مجود)", "Al-Husary (Mujawwad)"],
    ["mahmoud-husary/r6", "محمود خليل الحصري (المعلم)", "Al-Husary (Teacher)"],
    ["muhammad-minshawi/r3", "محمد صديق المنشاوي (المعلم)", "Al-Minshawi (Teacher)"],
    ["mustafa-ismail/r1", "مصطفى إسماعيل", "Mustafa Ismail"],
    ["mahmoud-banna/r1", "محمود علي البنا", "Mahmoud Ali Al-Banna"],
    ["muhammad-tablawi/r1", "محمد محمود الطبلاوي", "Muhammad Al-Tablawi"],
    ["muhammad-jibreel/r1", "محمد جبريل", "Muhammad Jibreel"]
  ];
  var DEFAULT_RECITER_ID = "mp3q:" + PINNED[0][0];
  /* the reciters of earlier versions (Quran.com's numbers) and their place in the new list */
  var OLD_RECITERS = { 6: "mahmoud-husary/r1", 12: "mahmoud-husary/r6", 9: "muhammad-minshawi/r1", 168: "muhammad-minshawi/r3", 2: "abdulbasit-abdulsamad/r3",
    1: "abdulbasit-abdulsamad/r1", 7: "mishary-alafasy/r1", 173: "mishary-alafasy/r1", 3: "abdulrahman-sudais/r1", 10: "saud-shuraim/r1", "mp3q:111": "muhammad-jibreel/r1" };
  function pinnedOnly() { return PINNED.map(function (p) { return { id: "mp3q:" + p[0], code: p[0], source: "mp3q", ar: p[1], en: p[2], pinned: true }; }); }
  var RECITERS_KEY = "mdx-qreciters-v5", RECITERS_TTL = 7 * 864e5;
  var mp3qReciters = null, mp3qRecitersLoading = null;
  function ordered(list, qf) {
    var by = {}; list.forEach(function (r) { by[r.code] = r; });
    var top = PINNED.map(function (p) { var r = by[p[0]]; return r ? { id: r.id, code: r.code, source: "mp3q", ar: p[1], en: p[2], style: r.style, pinned: true } : null; }).filter(Boolean);
    var seen = {}; top.forEach(function (r) { seen[r.code] = 1; });
    var rest = list.filter(function (r) { return !seen[r.code]; }).sort(function (a, b) { return String(a.ar).localeCompare(String(b.ar), "ar"); });
    // order: the Egyptian reciters, then Quran.com's reciters (every word timed), then everyone else
    return top.concat((qf || []).slice().sort(function (a, b) { return String(a.ar).localeCompare(String(b.ar), "ar"); }), rest);
  }
  function fetchReciters() {
    if (mp3qRecitersLoading) return mp3qRecitersLoading;
    mp3qRecitersLoading = Promise.all([
      getJSON(MP3Q_API + "/reciters?locale=ar&all=true"),
      getJSON(MP3Q_API + "/recitations?locale=ar&riwayah=hafs_an_asim&has=ayah_timings&all=true"),
      content("/resources/chapter_reciters?language=ar").then(null, function () { return null; })
    ]).then(function (results) {
      /* Quran.com's own reciters: their recordings are timed word by word, so each word lights up as it is read */
      var qf = ((results[2] && results[2].reciters) || []).map(function (r) {
        var styleEn = (r.style && r.style.name) || "", styleAr = (r.style && r.style.translated_name && r.style.translated_name.name) || "";
        var plain = /^murattal$/i.test(styleEn) || !styleEn;
        return { id: "qf:" + r.id, qf: r.id, source: "qf", words: true,
          ar: ((r.translated_name && r.translated_name.name) || r.name) + (plain ? "" : " (" + (styleAr || styleEn) + ")"),
          en: String(r.name || "").replace(/\s*-\s*beta/i, "") + (plain ? "" : " (" + styleEn + ")") };
      });
      var people = (results[0] && results[0].data) || [], recitations = (results[1] && results[1].data) || [], peopleByCode = {};
      people.forEach(function (person) { if (person && person.code) peopleByCode[person.code] = person; });
      var STYLE = { mujawwad: ["مجود", "Mujawwad"], muallim: ["المعلم", "Teacher"] };
      var list = recitations.filter(function (r) {
        return r && r.code && r.has_ayah_timings && r.coverage && r.coverage.complete === true &&
          Array.isArray(r.riwayahs) && r.riwayahs.some(function (w) { return w && w.code === "hafs_an_asim"; });
      }).map(function (r) {
        var person = peopleByCode[String(r.code).split("/")[0]];
        if (!person) return null;
        var st = STYLE[String(r.style || "").toLowerCase()];
        return { id: "mp3q:" + r.code, code: r.code, source: "mp3q", style: r.style || "",
          ar: (person.name || person.name_latin) + (st ? " (" + st[0] + ")" : ""), en: (person.name_latin || person.name) + (st ? " (" + st[1] + ")" : "") };
      }).filter(Boolean);
      if (!list.length) throw new Error("MP3Quran returned no Hafs recitations with timings");
      mp3qReciters = ordered(list, qf);
      try { localStorage.setItem(RECITERS_KEY, JSON.stringify({ t: Date.now(), list: mp3qReciters })); } catch (e) {}
      mp3qRecitersLoading = null;
      return mp3qReciters;
    }).catch(function (error) { mp3qRecitersLoading = null; throw error; });
    return mp3qRecitersLoading;
  }
  function allReciters() {
    if (mp3qReciters) return Promise.resolve(mp3qReciters);
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(RECITERS_KEY) || "null"); } catch (e) {}
    if (saved && saved.list && saved.list.length) {
      mp3qReciters = saved.list;
      if (Date.now() - saved.t > RECITERS_TTL) fetchReciters().then(null, function () {});   // refreshed quietly
      return Promise.resolve(mp3qReciters);
    }
    // first time: the known Egyptian reciters are there at once if MP3Quran does not answer in a few seconds
    var late = new Promise(function (res) { setTimeout(function () { res(null); }, 6000); });
    return Promise.race([fetchReciters().then(null, function () { return null; }), late]).then(function (list) { return list || mp3qReciters || pinnedOnly(); });
  }
  var BASMALA_HAFS = "بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ"; // the same in the QPC Hafs spelling (for the "Mushaf Hafs" font)
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
  function arNum(n) {
    return String(n).replace(/\d/g, function (d) {
      return AR_DIGITS[+d];
    });
  }

  function getJSON(url, ms, headers) {
    var ctl =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    var t = setTimeout(function () {
      if (ctl) ctl.abort();
    }, ms || 15000);
    var opt = { signal: ctl ? ctl.signal : undefined };
    if (headers) opt.headers = headers;
    return fetch(url, opt)
      .then(function (r) {
        if (!r.ok) { var e = new Error("HTTP " + r.status); e.http = r.status; throw e; }
        return r.json();
      })
      .then(
        function (x) {
          clearTimeout(t);
          return x;
        },
        function (e) {
          clearTimeout(t);
          var err = new Error(
            T("Could not load the Quran. Check the internet connection.")
          );
          err.http = e && e.http;          // (404: it is not there, which is no trouble with the connection)
          throw err;
        }
      );
  }

  /* ---------- tajweed data ---------- */
  var tajweedTextCache = {}, tajweedTextOrder = [];
  /* the verses of a surah with each tajweed rule marked: { "2:255": "…<tajweed class=ghunnah>…" } */
  function tajweedTexts(chapter) {
    if (tajweedTextCache[chapter]) return tajweedTextCache[chapter];
    return keep(tajweedTextCache, tajweedTextOrder, chapter, content("/quran/verses/uthmani_tajweed?chapter_number=" + encodeURIComponent(chapter))
      .then(function (data) {
        var byVerse = {};
        (data.verses || []).forEach(function (verse) { if (verse && verse.verse_key && verse.text_uthmani_tajweed) byVerse[verse.verse_key] = verse.text_uthmani_tajweed; });
        return byVerse;
      })
      .catch(function (error) { delete tajweedTextCache[chapter]; throw error; }), 6);
  }

  /* ---------- saved settings ----------
     view: how much of the printed page the screen shows ('large' = half a page, 'largest' = five lines, 'pages' = two
     facing pages); repeat: '' none, 'x2'…'x10' each verse that many times, 'verse' | 'page' | 'surah' without end;
     autoPlay: the recitation starts when the page opens; marks: bookmarked verses, newest first.
     syncMs: the highlight waits this long behind the audio clock. A TV plays sound a little after the page says it does
     (the audio path adds delay), so without it the lit word runs ahead of the voice. */
  var DEFAULT_SYNC = typeof Platform !== 'undefined' && Platform.name !== 'browser' && Platform.name !== 'pc' ? 300 : 100;
  function prefs() {
    var saved = Store.settings().quran || {};
    var p = Object.assign({ reciter: DEFAULT_RECITER_ID, view: '', autoNext: true, autoPlay: true, repeat: '', tajweed: false, tafsir: false, legend: true,
      tafsirAr: 16, tafsirEn: 169, tafsirLanguage: 'arabic', last: null, marks: [], syncMs: DEFAULT_SYNC }, saved);
    // a reciter chosen in an earlier version (Quran.com's numbers) is carried over to the same reciter in the new list;
    // one that was never chosen (reciterSet) is the default, Al-Husary
    var r = p.reciter;
    if (String(r || '').indexOf('qf:') === 0) { /* a Quran.com reciter: kept */ }
    else if (String(r || '').indexOf('mp3q:') !== 0 || OLD_RECITERS[r]) {
      p.reciter = p.reciterSet && OLD_RECITERS[r] ? 'mp3q:' + OLD_RECITERS[r] : DEFAULT_RECITER_ID;
    } else if (!p.reciterSet && !p.reciterV4) p.reciter = DEFAULT_RECITER_ID;
    if (p.tafsirEnabled != null && saved.tafsir == null) p.tafsir = !!p.tafsirEnabled;
    // The reader opens as the plain mushaf (one colour, no frames beside it); tajweed colours and the tafsir are
    // switched on in Options and stay as the reader left them. (Builds before 1.7 switched them on by themselves:
    // that is undone once.)
    if (!p.plain1) { p.tajweed = false; p.tafsir = false; p.plain1 = true; }
    // from before 1.8: a text size in pixels, and repeat as on / off
    if (!/^(large|largest|pages)$/.test(p.view)) p.view = 'pages';
    // two facing pages are the way the Quran opens. Whoever had another view from before that gets it once, too.
    if (!p.pages1) { p.view = 'pages'; p.pages1 = true; }
    if (p.repeat === true) p.repeat = 'verse';
    if (!/^(verse|page|surah|x\d+)$/.test(String(p.repeat))) p.repeat = '';
    if (!Array.isArray(p.marks)) p.marks = [];
    return p;
  }
  function setPref(k, v) {
    var p = prefs();
    p[k] = v;
    if (k === 'reciter') { p.reciterSet = true; p.reciterV4 = true; }
    Store.setSetting('quran', p);
    return p;
  }
  function reciter(id) {
    id = String(id || prefs().reciter);
    var list = mp3qReciters || pinnedOnly();
    var hit = list.filter(function (r) { return r.id === id; })[0];
    if (hit) return hit;
    if (id.indexOf("mp3q:") === 0 && id.indexOf("/") > 0) return { id: id, code: id.slice(5), source: "mp3q", ar: "", en: "" };
    if (id.indexOf("qf:") === 0) return { id: id, qf: Number(id.slice(3)), source: "qf", ar: "", en: "", words: true };
    return list.filter(function (r) { return r.id === DEFAULT_RECITER_ID; })[0] || pinnedOnly()[0];
  }
  function reciterName(r) {
    return I18N.rtl ? r.ar : r.en;
  }

  var ONLY_MARKS =
    /^[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DD\u06DF-\u06ED\u0640]+$/; // pause marks (not ۞)
  var surahNameFontJob = null;

  function qfSurahNameFont() {
    if (!surahNameFontJob) {
      surahNameFontJob = new Promise(function (res, rej) {
        if (typeof FontFace === "undefined") return rej(new Error("no FontFace"));
        var x = new XMLHttpRequest();
        x.open("GET", "https://static-cdn.tarteel.ai/qul/fonts/surah-names/v2/surah-name-v2.woff2", true);
        x.responseType = "arraybuffer"; x.timeout = 12000;
        x.onload = function () { x.status === 200 && x.response ? res(x.response) : rej(new Error("font " + x.status)); };
        x.onerror = x.ontimeout = function () { rej(new Error("font")); };
        x.send();
      }).then(function (bytes) { return new FontFace("qfSurahNames", bytes).load(); })
        .then(function (font) { document.fonts.add(font); return font; })
        .then(null, function (error) { surahNameFontJob = null; throw error; });
    }
    return surahNameFontJob;
  }

  /* Which TVs get the bundled Quran font (the same Uthmani text, drawn as ordinary letters) instead of Quran.com's
     mushaf lettering: every LG webOS TV (it breaks the mushaf glyphs — whole words with very many curves — into
     stray strokes and black blobs), and Samsung TVs older than Tizen 4 (2018). Samsung's browser names its Tizen
     version ("Tizen 6.0") but not "Chrome/" — its engine is written as "76.0.3809.146/6.0 TV Safari". */
  function oldTvEngine() {
    if (typeof Platform === "undefined") return false;
    if (Platform.name === "webos") return true;
    if (Platform.name !== "tizen") return false;
    var ua = navigator.userAgent || "";
    var tz = /Tizen\s+(\d+)(?:\.(\d+))?/i.exec(ua);
    if (tz) return Number(tz[1]) < 4;
    var eng =
      /(?:Chrome\/|\)\s*)(\d+)\.\d+\.\d+(?:\.\d+)?\/\d/.exec(ua) ||
      /Chrome\/(\d+)/.exec(ua);
    return !eng || Number(eng[1]) < 56; // Tizen 4 has engine 56; Tizen 3 and 2.x older (or no version at all)
  }
  /* Not every recording is timed in every surah: these have one or two without (checked for all 114 surahs of every
     reciter in December 2026), and what is met later is added on the device. There the recitation plays, but the page
     and the tafsir cannot follow it, so such reciters are not offered while tajweed or tafsir is on. */
  var GAPS = { "idrees-abkar/r1": [33], "abdullah-ghailan/r1": [28], "muhammad-luhaidan/r1": [3], "muhammad-minshawi/r2": [21], "abdulrahman-shahat/r1": [41],
    "abdulkareem-hazmi/r1": [4], "muhammad-faqih/r1": [53], "abdullah-qarafi/r1": [1, 2], "asim-luhaidan/r1": [3], "qf:168": [33] };
  var GAPS_KEY = "mdx-qgaps";
  function learned() { try { return JSON.parse(localStorage.getItem(GAPS_KEY) || "{}") || {}; } catch (e) { return {}; } }
  function noteGap(id, ch) {
    var l = learned();
    if (l[id]) return;
    l[id] = [ch];
    try { localStorage.setItem(GAPS_KEY, JSON.stringify(l)); } catch (e) {}
  }
  // can the page follow this reciter through the whole Quran?
  function follows(r) { return !GAPS[r.code || r.id] && !learned()[r.id]; }
  /* The verses in the order of the recording. A few recordings carry stray labels: a verse named again in the middle
     of a later one, for a word or two repeated. Those are left out, or the light would jump back and forth. */
  function inOrder(verses) {
    var out = [], hi = 0;
    verses.slice().sort(function (a, b) { return a.from - b.from || a.n - b.n; }).forEach(function (v) {
      var last = out[out.length - 1];
      if (!(v.to > v.from)) return;
      if (last && v.n < hi && v.from < last.to && v.to <= last.to) return;
      hi = Math.max(hi, v.n);
      out.push(v);
    });
    return out;
  }
  var audioCache = {};
  function recitation(rid, ch) {
    var k = rid + ":" + ch;
    if (audioCache[k]) return audioCache[k];

    var selectedReciter = reciter(rid);
    if (selectedReciter.source === "mp3q") {
      var mp3qBase =
        MP3Q_API +
        "/recitations/" +
        selectedReciter.code +
        "/surahs/" +
        encodeURIComponent(ch);
      audioCache[k] = Promise.all([
        getJSON(mp3qBase),
        // no timings for this surah (404): it is played all the same, only nothing follows the voice
        getJSON(mp3qBase + "/ayah-timings").catch(function (e) {
          if (e && e.http === 404) return { data: { ayahs: [] } };
          throw e;
        }),
        getJSON(mp3qBase + "/word-timings").catch(function () {
          return null;
        }),
      ])
        .then(function (results) {
          var file =
              results[0] &&
              results[0].data &&
              results[0].data.files &&
              results[0].data.files.original,
            ayahs =
              results[1] &&
              results[1].data &&
              results[1].data.ayahs,
            wordRows =
              results[2] &&
              results[2].data &&
              results[2].data.words,
            wordsByAyah = {};

          if (!file || !file.url || !Array.isArray(ayahs))
            throw new Error("Audio or verse timings are unavailable for this recitation");

          (Array.isArray(wordRows) ? wordRows : []).forEach(function (row) {
            if (!Array.isArray(row) || row.length < 4 || Number(row[0]) < 1)
              return;
            var n = Number(row[0]);
            if (!wordsByAyah[n]) wordsByAyah[n] = [];
            wordsByAyah[n].push({
              p: Number(row[1]),
              from: Number(row[2]),
              to: Number(row[3]),
            });
          });

          if (!ayahs.length) noteGap(selectedReciter.id, ch);
          return {
            url: file && file.url,
            verses: inOrder(ayahs
              .filter(function (row) {
                return Array.isArray(row) && Number(row[0]) > 0;
              })
              .map(function (row) {
                var n = Number(row[0]);
                return {
                  n: n,
                  from: Number(row[1]),
                  to: Number(row[2]),
                  words: wordsByAyah[n] || [],
                };
              })),
          };
        })
        .catch(function (error) {
          delete audioCache[k];
          throw error;
        });
      return audioCache[k];
    }

    if (selectedReciter.source === "qf") {
      audioCache[k] = content("/chapter_recitations/" + encodeURIComponent(selectedReciter.qf) + "/" + encodeURIComponent(ch) + "?segments=true")
        .then(function (d) {
          var f = d && d.audio_file, ts = f && (f.timestamps || f.verse_timings);
          if (!f || !f.audio_url || !Array.isArray(ts)) throw new Error("Audio or verse timings are unavailable for this recitation");
          return {
            url: f.audio_url,
            verses: inOrder(ts.map(function (t) {
              return {
                n: Number(String(t.verse_key).split(":")[1]), from: Number(t.timestamp_from), to: Number(t.timestamp_to),
                words: (t.segments || []).filter(function (g) { return Array.isArray(g) && g.length >= 3; })
                  .map(function (g) { return { p: Number(g[0]), from: Number(g[1]), to: Number(g[2]) }; })
              };
            }).filter(function (v) { return v.n > 0; }))
          };
        })
        .then(null, function (error) { delete audioCache[k]; throw error; });
      return audioCache[k];
    }
    return Promise.reject(new Error("Choose a reciter"));
  }

  /* ---------- sound: one <audio> element, followed about 16 times a second ----------
     A recitation that stops by itself (the connection dropped, the file stopped coming) is fetched again from where it
     was, up to three times; after that the reader is told, and the next OK tries again. */
  var audio = null, tick = null, L = null, src = '';
  var going = false;                          // the listener wants sound (true) or has paused (false)
  var want = null, wantAt = 0, seekTries = 0, seekT = null;   // a jump still to be made, in seconds, and when it was asked for
  var tries = 0, retryT = null, failed = false, lastPos = 0, movedAt = 0, retryPos = 0, lag = 0;
  function say(s) { if (L && L.state) L.state(s); }

  /* ----- a long recitation on a Samsung TV -----
     Most recordings are one MP3 of up to three hours with no table of times inside. To start one of these far in, the
     TV reads everything before that place: 28 s for a verse 72 minutes in (measured on a 2021 TV), and any other call
     to the sound meanwhile stops the whole app until it is there. Their sound has one steady rate, though, so the byte
     where a moment is can be worked out: the app fetches the file from there on, in pieces, and hands them to the
     player. A file with a table, or without a steady rate, is left to the TV, which finds its way in those by itself. */
  var LONG = 180000, PIECE = 20, AHEAD = 60;            // ms; seconds of sound in a piece, and kept ready
  var feed = null, opening = 0, about = {}, length = 0;
  var RATES1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], RATES2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  function canFeed() {
    try { return Platform.name === 'tizen' && length > LONG && !!window.fetch && !!window.MediaSource && MediaSource.isTypeSupported('audio/mpeg'); } catch (e) { return false; }
  }
  // bytes a to b of a file (none, past its end)
  function part(url, a, b) {
    return fetch(url, { headers: { Range: 'bytes=' + a + '-' + b } }).then(function (r) {
      if (r.status === 416) return new ArrayBuffer(0);
      if (r.status !== 206) { var e = new Error('HTTP ' + r.status); e.whole = r.status === 200; throw e; }
      return r.arrayBuffer();
    });
  }
  // the head of an MP3 frame at i: its rate, samples and bytes
  function headAt(b, i) {
    if (i + 4 > b.length || b[i] !== 255 || (b[i + 1] & 0xE6) !== 0xE2) return null;       // (layer 3)
    var v = (b[i + 1] >> 3) & 3, k = b[i + 2] >> 4, q = (b[i + 2] >> 2) & 3;
    if (v === 1 || !k || k === 15 || q === 3) return null;
    var one = v === 3, br = (one ? RATES1 : RATES2)[k] * 1000, sr = [44100, 48000, 32000][q] / (one ? 1 : v === 2 ? 2 : 4), n = one ? 1152 : 576;
    return { br: br, sr: sr, n: n, bytes: Math.floor(n / 8 * br / sr) + ((b[i + 2] >> 1) & 1) };
  }
  // the first frame from i on: three in a row, so that no sound is taken for one (like: only of that kind)
  function frameFrom(b, i, like) {
    for (; i + 4 <= b.length; i++) {
      for (var j = i, k = 0, f = null; k < 3; k++) {
        var x = headAt(b, j);
        if (!x || (like && (x.br !== like.br || x.sr !== like.sr))) break;
        f = f || x; j += x.bytes;
      }
      if (k === 3) { f.i = i; return f; }
    }
    return null;
  }
  /* what kind of file it is: { at: where its sound begins, br, sr, n } or { no: true }: left to the TV */
  function look(url) {
    if (about[url]) return Promise.resolve(about[url]);
    var sound = function (buf, at) {
      var b = new Uint8Array(buf), f = frameFrom(b, 0), t = '';
      if (f) for (var i = f.i; i < Math.min(b.length, f.i + 300); i++) t += String.fromCharCode(b[i]);
      return (about[url] = !f || /Xing|Info|VBRI/.test(t) ? { no: true } : { at: at + f.i, br: f.br, sr: f.sr, n: f.n });
    };
    return part(url, 0, 8191).then(function (buf) {
      var b = new Uint8Array(buf), at = 0;
      // the title and pictures at the front
      if (b[0] === 73 && b[1] === 68 && b[2] === 51) at = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127));
      if (at + 5000 < b.length) return sound(buf.slice(at), at);
      return part(url, at, at + 8191).then(function (more) { return sound(more, at); });
    });
  }
  /* inf from look(); start in seconds; lost(e): it cannot go on (e.odd: this file cannot be fed at all) */
  function feeder(a, url, inf, start, lost) {
    var ms = new MediaSource(), link = URL.createObjectURL(ms), sb = null, off = false, job = 0;
    var pos = 0, busy = false, done = false, got = null, clear = false, broken = false, rate = inf.br / 8, piece = Math.round(rate * PIECE);
    function odd(e) { e = e || new Error('feed'); e.odd = true; return e; }
    function fail(e) { if (!off && !broken) { broken = true; lost(e); } }
    function ready() { var b = sb && sb.buffered; return b && b.length ? b.end(b.length - 1) - Math.max(a.currentTime, b.start(0)) : 0; }
    function from(t) {
      job++; got = null; done = false; clear = true;
      pos = inf.at + Math.floor(Math.max(0, t - 0.3) * rate);
      ask(true);
    }
    function ask(first) {
      var my = job; busy = true;
      part(url, pos, pos + piece - 1).then(function (buf) {
        if (off || my !== job) return;
        busy = false; movedAt = Date.now(); done = buf.byteLength < piece;
        var x = { b: buf, t: null };
        if (first && buf.byteLength) {
          var f = frameFrom(new Uint8Array(buf), 0, inf);
          if (!f) { if (!done) { fail(odd()); return; } x.b = new ArrayBuffer(0); }
          // which frame of the file it is says exactly which moment it is
          else { x.t = Math.round((pos + f.i - inf.at) / (inf.n / 8 * inf.br / inf.sr)) * inf.n / inf.sr; x.b = buf.slice(f.i); }
        }
        pos += buf.byteLength; got = x; pump();
      }).then(null, function (e) {
        if (off || my !== job) return;
        if (e && e.whole) odd(e);
        // the connection dropped with sound still in hand: it plays on, and the piece is asked for again
        if (!first && !(e && e.odd) && ready() > 5) setTimeout(function () { if (my === job) busy = false; }, 3000);
        else { busy = false; fail(e); }
      });
    }
    // what lies more than half a minute behind makes room
    function tidy(keep) {
      var b = sb.buffered, to = a.currentTime - 10;
      if (!b.length || b.start(0) > a.currentTime - keep || to <= b.start(0)) return false;
      sb.remove(0, to); return true;
    }
    // one thing after the other: the player takes a new order only when the last one is done
    function pump() {
      if (off || broken || !sb || sb.updating || (ms.readyState !== 'open' && !got && !clear)) return;
      try {
        var b = sb.buffered;
        if (clear) { clear = false; if (b.length) { sb.remove(0, Infinity); return; } }
        if (got) {
          var x = got; got = null;
          if (x.t != null) { if (ms.readyState === 'open') sb.abort(); sb.timestampOffset = x.t; x.t = null; }
          if (x.b.byteLength) {
            try { sb.appendBuffer(x.b); } catch (e) { if (e.name !== 'QuotaExceededError') throw e; got = x; tidy(11); }
            return;
          }
        }
        if (busy) return;
        if (done) { if (ms.readyState === 'open') ms.endOfStream(); return; }
        if (ready() > AHEAD) return;
        if (!tidy(30)) ask(false);
      } catch (e2) { fail(odd(e2)); }
    }
    function seeking() {
      if (off || broken || !sb) return;
      var t = a.currentTime, b = sb.buffered;
      if (!clear) for (var i = 0; i < b.length; i++) if (t >= b.start(i) - 0.05 && (t < b.end(i) - 0.3 || (done && t <= b.end(i) + 1))) return;
      from(t);
    }
    ms.addEventListener('sourceopen', function () {
      if (off || sb) return;
      try {
        sb = ms.addSourceBuffer('audio/mpeg'); ms.duration = length / 1000;
        sb.addEventListener('updateend', pump);
      } catch (e) { fail(odd(e)); return; }
      pump();
    });
    a.addEventListener('seeking', seeking);
    from(start);
    a.setAttribute('src', link); a.load();
    return {
      pump: pump, odd: odd,
      close: function () { off = true; job++; a.removeEventListener('seeking', seeking); try { URL.revokeObjectURL(link); } catch (e) {} }
    };
  }
  function unfeed() { opening++; if (feed) { feed.close(); feed = null; } }
  // open the file (again): 'loadedmetadata' goes on from there
  function openFile() {
    unfeed();
    var my = opening, url = src, plain = function () { if (my === opening) { audio.setAttribute('src', url); audio.load(); } };
    if (!canFeed() || (about[url] && about[url].no)) { plain(); return; }
    look(url).then(function (inf) {
      if (my !== opening) return;
      movedAt = Date.now();
      if (inf.no) { plain(); return; }
      feed = feeder(audio, url, inf, want != null ? want : lastPos, function (e) {
        if (my !== opening) return;
        if (e && e.odd) { about[url] = { no: true }; if (want == null) want = lastPos; openFile(); } else again();
      });
    }).then(null, plain);
  }
  function el() {
    if (audio) return audio;
    audio = document.createElement('audio');
    audio.preload = 'auto';
    document.body.appendChild(audio);
    var on = function (n, f) { audio.addEventListener(n, f); };
    on('loadedmetadata', function () { applySeek(); if (going) start(); });
    on('playing', function () { movedAt = Date.now(); Platform.keepAwake(true); say('playing'); });
    on('waiting', function () { if (going) say('loading'); });
    on('progress', function () { movedAt = Date.now(); });
    on('pause', function () {
      Platform.keepAwake(false);
      if (audio.ended || failed || !src) return;
      // paused by the listener, or by the device itself (another app took the sound)
      if (!retryT) { going = false; say('paused'); }
    });
    on('ended', function () { going = false; lastPos = 0; Platform.keepAwake(false); if (L && L.ended) L.ended(); });
    on('error', function () {
      if (!src) return;
      if (feed) { about[src] = { no: true }; if (want == null) want = lastPos; openFile(); return; }     // (it does not take the pieces: the TV's own way)
      again();
    });
    // a jump is checked once it is done, and made again if the sound did not land there (some TVs keep an earlier
    // jump when a new one comes while it is still running)
    on('seeked', function () {
      if (want == null) return;
      if (Math.abs(audio.currentTime - want) > 0.8 && seekTries++ < 2) { try { audio.currentTime = want; } catch (e) {} return; }
      want = null;
    });
    return audio;
  }
  function start() {
    var p = audio.play();
    // a TV or browser may refuse sound before a key was pressed: shown as paused, so one OK starts it
    if (p && p.catch) p.catch(function (e) {
      if (e && e.name === 'AbortError') return;     // (only interrupted by the next jump or file)
      if (going && !failed && !retryT) { going = false; say('paused'); }
    });
  }
  function again() {
    if (failed || retryT || !src) return;
    if (tries >= 3) { failed = true; going = false; Platform.keepAwake(false); say('error'); return; }
    if (want == null) want = lastPos;
    retryPos = lastPos;
    if (going) say('loading');
    retryT = setTimeout(function () {
      retryT = null; movedAt = Date.now();
      openFile();
    }, [700, 2500, 6000][tries++]);
  }
  /* play a file from startMs on; with paused it is only made ready there. ms: how long it is, when known */
  function play(url, startMs, listener, paused, ms) {
    var a = el();
    clearTimeout(retryT); retryT = null; clearTimeout(seekT);
    L = listener; going = !paused; tries = 0; failed = false;
    lastPos = want = (startMs || 0) / 1000; seekTries = 0; movedAt = wantAt = Date.now(); lag = prefs().syncMs || 0;
    if (src !== url || a.error || a.readyState < 1) { src = url; length = ms || 0; openFile(); }
    else { applySeek(); if (going) start(); else a.pause(); }
    if (!tick) tick = setInterval(follow, 60);
  }
  function follow() {
    if (!audio || !L || !src || failed) return;
    if (feed) feed.pump();
    if (audio.ended) return;
    var t = audio.currentTime;
    // the sound fell back by itself (a TV opened its file again): back to where it was
    if (want == null && !audio.seeking && t < lastPos - 1.5) {
      if (audio.readyState >= 1) { want = lastPos; wantAt = Date.now(); seekTries = 0; applySeek(); }
      return;
    }
    if (Math.abs(t - lastPos) > 0.01 && !audio.seeking && want == null) {
      lastPos = t; movedAt = Date.now();
      if (tries && t > retryPos + 10) tries = 0;    // it runs again: the next trouble gets its own three tries
    }
    // nothing has moved or arrived for 20 s although it should play: fetch the file again
    if (going && !retryT && Date.now() - movedAt > 20000) again();
    // until a jump has landed the clock still shows the place left behind: the reader must not hear of it
    // (a few seconds at most, should a TV never report the landing)
    if (want != null && !audio.seeking && Date.now() - wantAt > 4000 && audio.readyState >= 3) want = null;
    if (L.time && !audio.paused && !audio.seeking && want == null) L.time(Math.max(0, t * 1000 - lag));
  }
  function stop() {
    clearInterval(tick); tick = null; clearTimeout(retryT); retryT = null; clearTimeout(seekT);
    L = null; going = false; failed = false; src = ''; want = null;
    unfeed();
    if (audio) {
      try { audio.pause(); } catch (e) {}
      audio.removeAttribute('src');
      try { audio.load(); } catch (e) {}
      audio.volume = 1;
    }
    Platform.keepAwake(false);
  }
  function resume() {
    if (!audio || !src) return;
    going = true; audio.volume = 1; movedAt = Date.now();
    if (failed) { failed = false; tries = 0; again(); return; }
    if (audio.readyState >= 1) start(); else say('loading');
  }
  function pause() { going = false; if (audio) { if (audio.paused) say('paused'); else audio.pause(); } }
  function toggle() { if (going) pause(); else resume(); }
  /* Next / previous verse pressed quickly: the highlight moves at once (the reader does that), the sound makes one
     jump to where the presses stopped, never several overlapping ones; if the sound is still loading it jumps as soon
     as it can. */
  function applySeek() {
    if (!audio || want == null || audio.readyState < 1) return;   // not ready: 'loadedmetadata' does it
    if (audio.seeking) { clearTimeout(seekT); seekT = setTimeout(applySeek, 120); return; }   // let the running jump finish
    if (Math.abs(audio.currentTime - want) < 0.05) { want = null; return; }
    try { audio.currentTime = want; } catch (e) {}
  }
  function seek(ms, now) {
    if (!audio || !src) return;
    lastPos = want = ms / 1000; seekTries = 0; movedAt = wantAt = Date.now();
    clearTimeout(seekT);
    if (now) applySeek(); else seekT = setTimeout(applySeek, 200);
  }
  function paused() { return !going; }
  function duration() { return audio && isFinite(audio.duration) ? audio.duration * 1000 : 0; }
  function setLag(ms) { lag = ms; }
  /* the sound fades away over a few seconds, then pauses (sleep timer) */
  function fadeOut(done) {
    if (!audio || !going) { pause(); if (done) done(); return; }
    var v = 1, t = setInterval(function () {
      v -= 0.05;
      try { audio.volume = Math.max(0, v); } catch (e) {}
      if (v > 0 && going) return;
      clearInterval(t); pause(); try { audio.volume = 1; } catch (e) {}
      if (done) done();
    }, 200);
  }

  /* The printed tajweed page is drawn with Quran.com's colour fonts (layered glyphs, COLR version 0), which TV
     engines draw from about 2019 on. Whether this engine really draws them in colour is tried once, on a hidden
     canvas with the first page's font, and remembered: where it does not, the letters of the mushaf text font are
     coloured instead. */
  var colourKnown = null, colourJob = null;
  try { var cs0 = localStorage.getItem("mdx-colourfont"); if (cs0 === "1" || cs0 === "0") colourKnown = cs0 === "1"; } catch (e) {}
  function colourPages() {
    if (colourKnown !== null) return colourKnown;
    var m = /Chrome\/(\d+)/.exec(navigator.userAgent);
    return !!m && +m[1] >= 71 && typeof FontFace !== "undefined";
  }
  function colourTest() {
    if (colourKnown !== null) return Promise.resolve(colourKnown);
    if (colourJob) return colourJob;
    colourJob = Mushaf.font('v4', 1).then(function (family) {
      var txt = Mushaf.page(1).rows[2].words.map(function (w) { return w.s; }).join('');   // Al-Fatihah, verse 2
      var c = document.createElement("canvas"); c.width = 600; c.height = 120;
      var g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, 600, 120); g.fillStyle = "#000";
      g.font = "64px " + family; g.textBaseline = "middle"; g.fillText(txt.slice(0, 8), 8, 60);
      var px = g.getImageData(0, 0, 600, 120).data, ink = 0, col = 0;
      for (var i = 0; i < px.length; i += 4) {
        var R = px[i], G = px[i + 1], B = px[i + 2];
        if (R < 200 || G < 200 || B < 200) { ink++; if (Math.abs(R - G) > 40 || Math.abs(G - B) > 40 || Math.abs(R - B) > 40) col++; }
      }
      colourKnown = ink > 200 && col > 40;
      try { localStorage.setItem("mdx-colourfont", colourKnown ? "1" : "0"); } catch (e) {}
      return colourKnown;
    }).then(null, function () { colourJob = null; return false; });   // no font or no network: not decided, the text font this time
    return colourJob;
  }
  /* "…<tajweed class=ghunnah>نّ</tajweed>…" -> one entry per word, each a list of { t: text, c: rule or "" }.
     Pause marks join the word before them and ۞ the word after it, so word N here is word N of the page and of
     the recitation's timings. */
  /* Older engines (the TVs) shape the text of each element on its own: a word cut into coloured pieces falls apart
     into separate letters. There every piece gets a zero-width joiner where it meets its neighbour, so each letter
     still takes its joined shape; vowel marks go with their letter and lam-alef stays in one piece. */
  var shapesAcross = null;
  function needsJoiners() {
    if (shapesAcross === null) {
      try {
        var box = document.createElement("div");
        box.style.cssText = "position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;font:40px serif";
        box.innerHTML = "<span>\u0628\u0628\u0628</span><br><span>\u0628<i style='font-style:normal'>\u0628</i>\u0628</span>";
        document.body.appendChild(box);
        var sp = box.getElementsByTagName("span");
        shapesAcross = Math.abs(sp[0].offsetWidth - sp[1].offsetWidth) < 2;
        document.body.removeChild(box);
      } catch (e) { shapesAcross = true; }
    }
    return !shapesAcross;
  }
  var MARK = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u08D3-\u08FF]/;
  var RIGHT_ONLY = /[\u0622-\u0625\u0627\u0629\u062F-\u0632\u0648\u0671-\u0673\u0675-\u0677\u0688-\u0699\u06C0\u06C3-\u06CB\u06CD\u06CF\u06D2\u06D3\u06D5]/;
  var LETTER = /[\u0620\u0622-\u064A\u066E-\u06D3\u06D5\u06FA-\u06FF]/;   // (the lone hamza \u0621 joins nothing)
  var ALEF = /[\u0622\u0623\u0625\u0627\u0671]/;
  function lastBase(t) { for (var i = t.length - 1; i >= 0; i--) if (!MARK.test(t.charAt(i))) return t.charAt(i); return ""; }
  function firstBase(t) { for (var i = 0; i < t.length; i++) if (!MARK.test(t.charAt(i))) return t.charAt(i); return ""; }
  function joinParts(parts) {
    var i, out = [];
    parts.forEach(function (p) { out.push({ t: p.t, c: p.c }); });
    for (i = 1; i < out.length; i++) {
      // marks that open a piece belong to the letter before it
      var m = 0; while (m < out[i].t.length && MARK.test(out[i].t.charAt(m))) m++;
      if (m && out[i - 1].t.indexOf(" ") < 0) { out[i - 1].t += out[i].t.slice(0, m); out[i].t = out[i].t.slice(m); }
      // lam + alef is one shape: the lam moves over to the alef's piece
      if (out[i].t && ALEF.test(firstBase(out[i].t)) && lastBase(out[i - 1].t) === "\u0644") {
        var k = out[i - 1].t.lastIndexOf("\u0644");
        out[i].t = out[i - 1].t.slice(k) + out[i].t; out[i - 1].t = out[i - 1].t.slice(0, k);
      }
    }
    out = out.filter(function (p) { return p.t; });
    for (i = 1; i < out.length; i++) {
      var a = lastBase(out[i - 1].t), b = firstBase(out[i].t);
      if (a && b && LETTER.test(a) && LETTER.test(b) && !RIGHT_ONLY.test(a)) { out[i - 1].t += "\u200D"; out[i].t = "\u200D" + out[i].t; }
    }
    return out;
  }
  /* The tajweed colours on the mushaf's own letters. Quran.com marks the rules on its plain Uthmani text; the
     printed-mushaf text font (KFGQPC Hafs) needs its own spelling of the same words. The colours are carried over
     letter by letter: both spellings have the same letters once the vowel marks are set aside (they differ in the
     marks and in three look-alike letters). A word whose letters do not line up stays uncoloured. */
  var hafsCache = {}, hafsOrder = [];
  var JOINED = { '15:7': 0, '27:20': 3, '36:22': 0 };   // here this text writes two of the page's words as one: the second stays empty
  function hafsTokens(chapter) {
    if (hafsCache[chapter]) return hafsCache[chapter];
    return keep(hafsCache, hafsOrder, chapter, content("/quran/verses/qpc_hafs?chapter_number=" + encodeURIComponent(chapter)).then(function (d) {
      var by = {};
      (d.verses || []).forEach(function (v) {
        if (!v || !v.verse_key || !v.text_qpc_hafs) return;
        var list = v.text_qpc_hafs.split(/\s+/).filter(function (t) { return t && t !== "\u06DE" && !/^[\u0660-\u0669]+$/.test(t); });
        if (v.verse_key in JOINED) list.splice(JOINED[v.verse_key] + 1, 0, '');
        by[v.verse_key] = list;
      });
      return by;
    }).then(null, function (e) { delete hafsCache[chapter]; throw e; }), 6);
  }
  // a letter that counts when the two spellings are lined up ("" = set aside)
  function alignLetter(c) {
    if (MARK.test(c) || c === "\u0640" || c === "\u200C" || c === "\u200D" || c === "\u0670" || c === "\u0672" || c === "\u06E5" || c === "\u06E6" || c === " ") return "";
    return c === "\u0649" || c === "\u066E" ? "\u064A" : c;
  }
  function hafsColoured(token, parts) {
    var rules = [], after = [], letters = "", i, j;
    (parts || []).forEach(function (p) {
      if (p.t.indexOf("\u06DE") >= 0) return;
      var had = false;
      for (j = 0; j < p.t.length; j++) { var l = alignLetter(p.t.charAt(j)); if (l) { letters += l; rules.push(p.c); had = true; } }
      // a rule on marks alone (the small alef of a lengthening) colours the letter that carries them
      if (!had && p.c && rules.length) after[rules.length - 1] = p.c;
    });
    var out = [], n = -1, mine = "";
    for (i = 0; i < token.length; i++) { var a = alignLetter(token.charAt(i)); if (a) mine += a; }
    if (mine !== letters) return [{ t: token, c: "" }];
    for (i = 0; i < token.length; i++) {
      var ch = token.charAt(i);
      if (alignLetter(ch)) n++;
      var c = n < 0 ? "" : (after[n] || rules[n] || "");
      if (out.length && out[out.length - 1].c === c) out[out.length - 1].t += ch; else out.push({ t: ch, c: c });
    }
    return needsJoiners() ? joinParts(out) : out;
  }
  function tajweedWords(markup, raw) {
    var holder;
    try { holder = new DOMParser().parseFromString("<div>" + String(markup || "") + "</div>", "text/html").body.firstChild; } catch (e) { return null; }
    if (!holder) return null;
    var tokens = [], cur = null;
    function endToken() { if (cur && cur.length) tokens.push(cur); cur = null; }
    function walk(node, cls) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) {
          n.nodeValue.split(/(\s+)/).forEach(function (piece) {
            if (!piece) return;
            if (/^\s+$/.test(piece)) { endToken(); return; }
            (cur = cur || []).push({ t: piece, c: cls });
          });
        } else if (n.nodeType === 1) {
          var tag = n.tagName.toLowerCase(), c = n.getAttribute("class") || "";
          if (tag === "span" && c === "end") { endToken(); return; }   // the verse number: drawn by the reader itself
          walk(n, tag === "tajweed" && /^[a-z_]+$/.test(c) ? c : cls);
        }
      });
    }
    walk(holder, "");
    endToken();
    var words = [], lead = null;
    tokens.forEach(function (tk) {
      var plain = tk.map(function (p) { return p.t; }).join("");
      if (plain === "\u06DE") { lead = tk; return; }
      if (ONLY_MARKS.test(plain) && words.length) { words[words.length - 1] = words[words.length - 1].concat([{ t: " ", c: "" }], tk); return; }
      words.push(lead ? lead.concat([{ t: " ", c: "" }], tk) : tk);
      lead = null;
    });
    if (!raw && needsJoiners()) words = words.map(joinParts);
    return words;
  }
  return {
    allReciters: allReciters, reciter: reciter, reciterName: reciterName, follows: follows, prefs: prefs, setPref: setPref,
    textOnly: oldTvEngine, colourPages: colourPages, colourTest: colourTest,
    tajweedTexts: tajweedTexts, tajweedWords: tajweedWords, hafsTokens: hafsTokens, hafsColoured: hafsColoured, _joinParts: joinParts,
    BASMALA_HAFS: BASMALA_HAFS, arNum: arNum, nameFont: qfSurahNameFont,
    loadTafsirCatalogs: loadTafsirCatalogs, tafsirChoice: tafsirChoice, setTafsir: setTafsir, TAFSIR_LANGS: TAFSIR_LANGS,
    tafsirLabel: tafsirLabel, tafsirText: tafsirText, tafsirPage: tafsirPage, tafsirToPlainText: tafsirToPlainText, chapterInfo: chapterInfo,
    recitation: recitation, play: play, stop: stop, toggle: toggle, pause: pause, resume: resume, seek: seek, paused: paused,
    duration: duration, setLag: setLag, fadeOut: fadeOut
  };
})();
