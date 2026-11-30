/* Lasting cache on the device (IndexedDB): the provider's lists and movie / series details, and the posters.
   Things already seen show at once on the next start instead of being downloaded again; old data is refreshed
   quietly in the background. If the device has no IndexedDB, everything simply loads from the internet as before. */
var Cache = (function () {
  var DB = 'mdlx-cache', dbJob = null;
  var IMG_MAX = 900;          // posters kept (oldest seen are removed first)
  var IMG_MAX_BYTES = 1500000; // a single picture larger than this is not kept (big backdrops stay in the browser cache)

  function db() {
    if (dbJob) return dbJob;
    dbJob = new Promise(function (res, rej) {
      if (typeof indexedDB === 'undefined') { rej(new Error('no IndexedDB')); return; }
      var rq;
      try { rq = indexedDB.open(DB, 1); } catch (e) { rej(e); return; }
      rq.onupgradeneeded = function () {
        var d = rq.result;
        if (!d.objectStoreNames.contains('data')) d.createObjectStore('data');
        if (!d.objectStoreNames.contains('img')) d.createObjectStore('img');
      };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { rej(rq.error); };
      rq.onblocked = function () { rej(new Error('blocked')); };
    });
    dbJob.catch(function () {});
    return dbJob;
  }
  function tx(store, mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(store, mode), out;
        try { out = fn(t.objectStore(store)); } catch (e) { rej(e); return; }
        t.oncomplete = function () { res(out && 'result' in out ? out.result : undefined); };
        t.onerror = t.onabort = function () { rej(t.error); };
      });
    });
  }

  /* ---------- data: { t: saved at, v: value } ---------- */
  function getData(key) { return tx('data', 'readonly', function (s) { return s.get(key); }).then(function (r) { return r || null; }, function () { return null; }); }
  function setData(key, v) { return tx('data', 'readwrite', function (s) { s.put({ t: Date.now(), v: v }, key); }).catch(function () {}); }
  function clearData(prefix) {
    return tx('data', 'readwrite', function (s) {
      var rq = s.openCursor();
      rq.onsuccess = function () { var c = rq.result; if (!c) return; if (!prefix || String(c.key).indexOf(prefix) === 0) c['delete'](); c['continue'](); };
    }).catch(function () {});
  }

  /* ---------- posters ---------- */
  var live = {}, queue = [], running = 0, broken = {}, saved = 0;
  function pump() {
    while (running < 6 && queue.length) {
      var job = queue.shift();
      running++;
      job().then(done, done);
    }
    function done() { running--; pump(); }
  }
  function fromNet(url) {
    return fetch(url, { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.blob();
    }).then(function (b) {
      if (/^(text|application\/json)/.test(b.type || '')) throw new Error('not an image');
      if (b.size && b.size <= IMG_MAX_BYTES) {
        tx('img', 'readwrite', function (s) { s.put({ t: Date.now(), b: b }, url); }).then(trimSoon, function () {});
      }
      return b;
    });
  }
  var trimT = null;
  function trimSoon() {
    if (++saved % 50) return;
    clearTimeout(trimT);
    trimT = setTimeout(function () {
      var all = [];
      tx('img', 'readonly', function (s) {
        var rq = s.openCursor();
        rq.onsuccess = function () { var c = rq.result; if (!c) return; all.push([c.key, c.value.t]); c['continue'](); };
      }).then(function () {
        if (all.length <= IMG_MAX) return;
        all.sort(function (a, b) { return a[1] - b[1]; });
        var drop = all.slice(0, all.length - IMG_MAX);
        return tx('img', 'readwrite', function (s) { drop.forEach(function (x) { s['delete'](x[0]); }); });
      }).catch(function () {});
    }, 4000);
  }
  /* image(url, show): show(src) gets a picture address to use — the saved copy when there is one, otherwise it is
     downloaded once and saved. If the picture's server does not let the app keep it, show(url) loads it normally. */
  /* Posters shown in this session stay ready in memory (address -> local picture), so going back to a page draws
     them at once instead of looking them up again. Up to MEM_MAX; the oldest are let go after that. */
  var MEM_MAX = 500, mem = {}, memOrder = [], pending = {};
  function remember(url, o) {
    mem[url] = o; memOrder.push(url);
    if (memOrder.length > MEM_MAX) { var old = memOrder.shift(); if (mem[old] && mem[old] !== o) { try { URL.revokeObjectURL(mem[old]); } catch (e) {} } delete mem[old]; }
  }
  function image(url, show) {
    if (!url || /^(data|blob):/.test(url) || broken[url]) { show(url); return; }
    if (mem[url]) { show(mem[url]); return; }                     // seen in this session: right away
    if (pending[url]) { pending[url].push(show); return; }        // already on its way: share it
    pending[url] = [show];
    // newest first: the page on screen now goes before pages already left
    queue.unshift(function () {
      return tx('img', 'readonly', function (s) { return s.get(url); }).then(function (r) {
        if (r && r.b) {
          // remember it was used, so busy pictures are kept (at most once a day)
          if (Date.now() - r.t > 86400000) tx('img', 'readwrite', function (s) { s.put({ t: Date.now(), b: r.b }, url); }).catch(function () {});
          return r.b;
        }
        return fromNet(url);
      }).then(function (b) {
        var o = URL.createObjectURL(b);
        remember(url, o);
        return o;
      }, function () { broken[url] = 1; return url; }).then(function (src) {
        var list = pending[url] || []; delete pending[url];
        list.forEach(function (fn) { try { fn(src); } catch (e) {} });
      });
    });
    pump();
  }
  function clearImages() { return tx('img', 'readwrite', function (s) { s.clear(); }).catch(function () {}); }

  return { getData: getData, setData: setData, clearData: clearData, image: image, clearImages: clearImages, live: live };
})();
