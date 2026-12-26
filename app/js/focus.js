/* Remote-control focus engine: spatial navigation with zones that remember their last item. */
var Focus = (function () {
  var current = null;
  var memory = new WeakMap();
  var layers = [];

  function baseRoot() { return document.getElementById('app-root'); }
  function root() { return layers.length ? layers[layers.length - 1] : baseRoot(); }
  function visible(el) {
    if (!el || !el.isConnected) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  // each candidate's box is measured once per key press and reused when picking the nearest (e._r)
  // (skip: a zone whose own items are not wanted — a grid thousands of cards deep is then not measured at all)
  function candidates(scope, skip) {
    return Array.prototype.filter.call((scope || root()).querySelectorAll('.focusable'), function (e) {
      if (e.classList.contains('disabled') || !e.isConnected || (skip && e.parentNode === skip)) return false;
      var r = e._r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  }
  function zoneOf(el) { return el ? el.closest('[data-zone]') : null; }
  /* A long list (a grid scrolled down to thousands of titles): only the items around the current one can be next,
     so only those are measured. Measuring every card on each key press made a long list slower and slower. */
  var NEAR = 60;
  function near(z) {
    var kids = z.children;
    if (kids.length <= 4 * NEAR || current.parentNode !== z) return null;
    var i = Array.prototype.indexOf.call(kids, current);
    var out = [];
    for (var k = Math.max(0, i - NEAR), end = Math.min(kids.length, i + NEAR + 1); k < end; k++) {
      var e = kids[k];
      if (!e.classList.contains('focusable') || e.classList.contains('disabled')) continue;
      var r = e._r = e.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push(e);
    }
    return out;
  }

  var beforeMenu = null;   // where the viewer was when the side menu opened: leaving the menu goes back there
  function set(el, opts) {
    if (!el) return;
    if (current && current !== el) {
      if (el.closest('#sidebar') && !current.closest('#sidebar')) beforeMenu = current;
      current.classList.remove('focused');
      if (current._onBlur) current._onBlur(current);
    }
    current = el;
    el.classList.add('focused');
    var z = zoneOf(el);
    if (z) memory.set(z, el);
    var paged = el.closest('.page-scroll');
    if (paged && !(opts && opts.noScroll)) pageTo(paged, el);
    else if (!(opts && opts.noScroll) && !el.closest('#sidebar')) {
      // under a fixed banner: the focused row moves to the top of the scrolling area, gliding there so it is plain
      // that the screen moved down (or up)
      var rowsBox = el.closest('.billboard-layout > .rows'), rowEl = el.closest('.row');
      var from = rowsBox ? rowsBox.scrollTop : 0;
      try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { el.scrollIntoView(false); }
      if (rowsBox && rowEl) { rowsBox.scrollTop = from; glide(rowsBox, Math.max(0, rowEl.offsetTop - 6)); }
      else { clearOfHints(el); clearOfTitle(el, rowEl); }
      // back on the first item of a scrolling page: show the page from the very top (headings included)
      var page = el.closest('.scroll-y');
      if (page && !rowsBox && page.querySelector('.focusable') === el) page.scrollTop = 0;
    }
    if (el._onFocus) el._onFocus(el);
    if (api.onChange) api.onChange(el);
  }

  /* A list page (Settings): the page stays still and the highlight moves, like the side menu. Only when the
     highlight reaches the bottom (or top) edge does the page turn, by most of a screen, so the item lands near the
     top (or bottom) and the next presses move the highlight again instead of the page. */
  function pageTo(page, el) {
    var pr = page.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (!pr.height) return;
    var k = page.offsetHeight / pr.height, keep = pr.height * 0.2;
    if (page.querySelector('.focusable') === el) { page.scrollTop = 0; return; }
    // (the screen's title lies over the top of the page and the hints over its bottom: nothing may stop under them)
    var top = Math.max(pr.top + 30 / k, edgeOf('topbar', 'bottom', pr.top)), low = Math.min(pr.bottom - 30 / k, edgeOf('hintbar', 'top', pr.bottom));
    if (r.bottom > low) page.scrollTop += (r.top - pr.top - keep) * k;
    else if (r.top < top) page.scrollTop -= (pr.bottom - r.bottom - keep) * k;
  }

  function edgeOf(id, side, none) { var el = document.getElementById(id); return el && el.offsetHeight ? el.getBoundingClientRect()[side] : none; }

  /* scroll a box to a place over a fifth of a second; at once when keys come fast (a held key must not lag behind) */
  var glideRaf = 0, glideAt = 0, glideT = 0;
  function glide(box, to) {
    var now = Date.now(), from = box.scrollTop, quick = now - glideAt < 260;
    glideAt = now;
    if (glideRaf) { cancelAnimationFrame(glideRaf); glideRaf = 0; }
    clearTimeout(glideT);
    if (quick || Math.abs(to - from) < 3 || !window.requestAnimationFrame || getComputedStyle(box).overflowY === 'auto') { box.scrollTop = to; return; }
    var t0 = 0, ms = 200, done = false;
    glideRaf = requestAnimationFrame(function step(ts) {
      if (done) return;
      if (!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / ms), e = 1 - Math.pow(1 - p, 3);
      box.scrollTop = from + (to - from) * e;
      if (p < 1) glideRaf = requestAnimationFrame(step); else { glideRaf = 0; done = true; }
    });
    // (frames can stop coming, when the app is not in front: the list must still end up in its place)
    clearTimeout(glideT);
    glideT = setTimeout(function () { if (!done) { done = true; if (glideRaf) { cancelAnimationFrame(glideRaf); glideRaf = 0; } box.scrollTop = to; } }, 450);
  }
  /* Nor under the screen's title at the top: a card's row comes down with its own heading in sight. */
  function clearOfTitle(el, rowEl) {
    var tb = document.getElementById('topbar'), st = document.getElementById('stage'), box = el.closest('#view .scroll-y');
    if (!box || !st || !tb || !tb.offsetHeight || !(rowEl || tb.classList.contains('titled'))) return;
    var k = st.getBoundingClientRect().width / (st.offsetWidth || 1) || 1;
    var over = tb.getBoundingClientRect().bottom + (rowEl ? 6 : 24) * k - (rowEl || el).getBoundingClientRect().top;
    if (over > 0) box.scrollTop -= over / k;
  }
  /* The focused item never sits under the hint bar at the bottom of the screen (the last card of a list was cut by
     it): the list is moved up a little more when it does. */
  function clearOfHints(el) {
    if (!el.closest('#view')) return;
    var st = document.getElementById('stage'), hb = document.getElementById('hintbar');
    if (!st) return;
    var sr = st.getBoundingClientRect(), k = sr.width / (st.offsetWidth || 1) || 1;
    var limit = (hb && hb.offsetHeight ? hb.getBoundingClientRect().top : sr.bottom) - 34 * k;   // (room for the zoom of the focused item)
    var over = el.getBoundingClientRect().bottom - limit;
    if (over <= 0) return;
    for (var p = el.parentNode; p && p !== st && p.nodeType === 1; p = p.parentNode) {
      if (p.scrollHeight <= p.clientHeight + 1) continue;
      var before = p.scrollTop;
      p.scrollTop = before + over / k;
      if (p.scrollTop !== before) return;
    }
  }

  function pick(c, list, dir) {
    var cx = (c.left + c.right) / 2, cy = (c.top + c.bottom) / 2, best = null, bestScore = Infinity;
    list.forEach(function (e) {
      var r = e._r || e.getBoundingClientRect(), ex = (r.left + r.right) / 2, ey = (r.top + r.bottom) / 2, main, cross, overlap;
      if (dir === 'right') { if (!(ex > cx + 4 && r.right > c.right)) return; main = Math.max(0, r.left - c.right); cross = Math.abs(ey - cy); overlap = Math.min(c.bottom, r.bottom) - Math.max(c.top, r.top); }
      else if (dir === 'left') { if (!(ex < cx - 4 && r.left < c.left)) return; main = Math.max(0, c.left - r.right); cross = Math.abs(ey - cy); overlap = Math.min(c.bottom, r.bottom) - Math.max(c.top, r.top); }
      else if (dir === 'down') { if (!(ey > cy + 4 && r.bottom > c.bottom)) return; main = Math.max(0, r.top - c.bottom); cross = Math.abs(ex - cx); overlap = Math.min(c.right, r.right) - Math.max(c.left, r.left); }
      else { if (!(ey < cy - 4 && r.top < c.top)) return; main = Math.max(0, c.top - r.bottom); cross = Math.abs(ex - cx); overlap = Math.min(c.right, r.right) - Math.max(c.left, r.left); }
      var score = main + (overlap > 0 ? cross * 0.3 : cross * 2 + 300);
      if (score < bestScore) { bestScore = score; best = e; }
    });
    return best;
  }

  function restoreZone(z, fallback) {
    var mem = z && memory.get(z);
    if (mem && mem.isConnected && visible(mem) && root().contains(mem)) return mem;
    if (z) { var act = z.querySelector('.focusable.active'); if (act && visible(act)) return act; }
    return fallback;
  }

  function move(dir) {
    var r = root();
    if (!current || !r.contains(current) || !visible(current)) { first(); return true; }
    var z = zoneOf(current);
    var hook = current['_' + dir];
    if (hook) { var res = hook(current); if (res === true) return true; if (res && res.nodeType) { set(res); return true; } }
    var cur = current.getBoundingClientRect();
    // look inside the current row/column first (cheap); only measure the rest of the screen if needed
    var best = z ? pick(cur, (near(z) || candidates(z)).filter(function (e) { return e !== current && zoneOf(e) === z; }), dir) : null;
    if (!best) {
      // (when the current item has no zone, e.g. a form in a pop-up, every other item is a candidate)
      // (▲ ▼ stay in the side menu or in the page: at the end of a page they used to open the menu)
      var menu = dir === 'up' || dir === 'down' ? document.getElementById('sidebar') : null, inMenu = !!menu && menu.contains(current);
      best = pick(cur, candidates(r, z).filter(function (e) { return e !== current && (!z || zoneOf(e) !== z) && (!menu || menu.contains(e) === inMenu); }), dir);
      if (best) best = restoreZone(zoneOf(best), best);
    }
    if (best) { set(best); return true; }
    return false;
  }

  function first(scope) {
    var r = scope || root();
    var pref = r.querySelector('.focusable[data-autofocus]');
    var el = (pref && visible(pref)) ? pref : candidates(r)[0];
    if (el) set(el);
    return el;
  }

  function select() {
    if (!current || !root().contains(current)) return false;
    if (current._onSelect) { current._onSelect(current); return true; }
    if (current.tagName === 'INPUT') { current.focus(); return true; }
    return false;
  }

  function pushLayer(el) { layers.push(el); el._prevFocus = current; }
  function popLayer(el) {
    var i = layers.indexOf(el);
    if (i >= 0) layers.splice(i, 1);
    var prev = el._prevFocus;
    if (prev && prev.isConnected && visible(prev)) set(prev, { noScroll: true });
    else { current = null; first(); }
  }

  function make(el, onSelect, onFocus) {
    el.classList.add('focusable');
    if (onSelect) el._onSelect = onSelect;
    if (onFocus) el._onFocus = onFocus;
    return el;
  }

  var api = {
    onChange: null,          // told about every item that gets the focus (the hints at the bottom follow it)
    set: set, move: move, first: first, select: select, make: make, restoreZone: restoreZone,
    pushLayer: pushLayer, popLayer: popLayer, root: root,
    get current() { return current; },
    get beforeMenu() { return visible(beforeMenu) ? beforeMenu : null; },
    hasLayer: function () { return layers.length > 0; }
  };
  return api;
})();
