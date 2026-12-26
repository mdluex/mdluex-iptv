"""Make app/js/mushaf-data.js: where every word of the Madani mushaf (King Fahd Complex, 1421H print) stands, as numbers,
and app/js/mushaf-widths.js: how wide each word is in the page fonts, so a TV never has to measure them.

    uv run --with fonttools --with brotli python tools/make_mushaf_data.py
    (reads Quran.com's 604 pages and 604 page fonts; what it needs of them is kept in build/mushaf-pages, ~5 minutes the first time)

No Quran text goes into the file: only word counts per verse, word counts per printed line, which words are drawn with
more than one glyph, which words are the name of Allah (drawn in red), quarter-hizb and prostration places, surah names.
The file is checked against the pages it was made from before it is written.
"""
import collections, concurrent.futures as cf, json, os, re, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEEP = os.path.join(ROOT, "build", "mushaf-pages"); os.makedirs(KEEP, exist_ok=True)
OUT = os.path.join(ROOT, "app", "js", "mushaf-data.js")
API = "https://api.quran.com/api/v4"

def fetch(name, url):
    f = os.path.join(KEEP, name)
    if os.path.exists(f) and os.path.getsize(f) > 500: return json.load(open(f, encoding="utf-8"))
    for k in range(6):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=12))
            json.dump(d, open(f + ".tmp", "w", encoding="utf-8")); os.replace(f + ".tmp", f); return d
        except Exception:
            time.sleep(1.5 * (k + 1))
    sys.exit("could not read " + url)

def page(p):
    return fetch("p%d.json" % p, API + "/verses/by_page/%d?mushaf=1&words=true&word_fields=code_v2,text_qpc_hafs,text_uthmani,line_number,page_number&per_page=50" % p)["verses"]

with cf.ThreadPoolExecutor(3) as ex: pages = dict(zip(range(1, 605), ex.map(page, range(1, 605))))
ar = fetch("chapters-ar.json", API + "/chapters?language=ar")["chapters"]; en = fetch("chapters-en.json", API + "/chapters?language=en")["chapters"]

verses, seen = [], set()
for p in range(1, 605):
    for v in pages[p]:
        if v["verse_key"] not in seen: seen.add(v["verse_key"]); verses.append(v)
assert [v["verse_key"] for v in verses] == ["%d:%d" % (c["id"], n) for c in ar for n in range(1, c["verses_count"] + 1)]

def num(n):   # one character for 0-79, two for 80-159, three up to 6399 (read back by nums() in mushaf.js)
    assert 0 <= n < 6400
    return chr(42 + n) if n < 80 else "~" + chr(42 + n - 80) if n < 160 else "}" + chr(42 + n // 80) + chr(42 + n % 80)
def enc(ns): return "".join(num(n) for n in ns)
def gaps(ns): return enc([b - a for a, b in zip([0] + ns, ns)])
def glyphs(w): return w["code_v2"].replace(" ", "")

toks = [(v["verse_key"], w) for v in verses for w in v["words"]]
for v in verses: assert v["words"][-1]["char_type_name"] == "end" and [w["position"] for w in v["words"]] == list(range(1, len(v["words"]) + 1))
words = [len(v["words"]) - 1 for v in verses]

# ---- the widths of the glyphs in the page fonts: v2 is the one-colour print (1421H), v4 the tajweed print.
#      The fonts are read, not kept (they are 140 MB).
on = collections.defaultdict(list)                       # the words of each page, with their verses
for k, w in toks: on[w["page_number"]].append((k, w))
last_glyph = {p: max(ord(c) for k, w in t for c in glyphs(w)) for p, t in on.items()}
FONT = "https://verses.quran.foundation/fonts/quran/hafs/%s/woff2/p%d.woff2"
def advances(kind, p):
    import io
    from fontTools.ttLib import TTFont
    for k in range(6):
        try:
            t = TTFont(io.BytesIO(urllib.request.urlopen(urllib.request.Request(FONT % (kind, p), headers={"User-Agent": "Mozilla/5.0"}), timeout=30).read()), lazy=True)
            cm, hm, u = t.getBestCmap(), t["hmtx"], t["head"].unitsPerEm; return [hm[cm[c]][0] / u for c in range(0xFC41, last_glyph[p] + 1)]
        except (OSError, EOFError):
            time.sleep(1.5 * (k + 1))
    sys.exit("could not read the font of page %d" % p)
def all_widths(kind, name):
    f = os.path.join(KEEP, name); wide = json.load(open(f)) if os.path.exists(f) else {}
    todo = [p for p in range(1, 605) if str(p) not in wide]
    with cf.ThreadPoolExecutor(4) as ex:
        for n, (p, a) in enumerate(zip(todo, ex.map(lambda q: advances(kind, q), todo))):
            wide[str(p)] = a
            if n % 50 == 49 or n == len(todo) - 1: json.dump(wide, open(f + ".tmp", "w")); os.replace(f + ".tmp", f); print(kind, "fonts read:", len(wide), flush=True)
    return wide
plain, colour = all_widths("v2", "widths-v2.json"), all_widths("v4/colrv1", "widths-v4.json")
def two(n): assert 0 <= n < 6400, n; return chr(42 + n // 80) + chr(42 + n % 80)      # thousandths of the letters' size
def width(font, w): return sum(font[str(w["page_number"])][ord(ch) - 0xFC41] for ch in glyphs(w))

# ---- the printed lines, from the widths: every full line of a print is equally wide, so its lines can be found by
#      cutting a page's glyphs where that comes out. For the one-colour print this gives what Quran.com says for all
#      pages but five, where Quran.com has a word on the wrong line (its line numbers slip by one after a word drawn as
#      two). The tajweed print breaks many lines elsewhere (Quran.com gives it the other print's lines), and has every
#      surah's title on the page the surah begins on.
def cut(font, p, full, n):
    """the page's words cut into n lines: for each line [first word, how many begin on it, does its last word go on in the next line]"""
    t = [w for k, w in on[p]]
    G = [(font[str(p)][ord(c) - 0xFC41], i, j == len(glyphs(w)) - 1, id(w) in surah_ends and j == len(glyphs(w)) - 1) for i, w in enumerate(t) for j, c in enumerate(glyphs(w))]
    N, INF, pre = len(G), 1e9, [0]
    for g in G: pre.append(pre[-1] + g[0])
    D = [[(INF, -1)] * (n + 1) for _ in range(N + 1)]; D[0][0] = (0, -1)
    for e in range(1, N + 1):
        for s in range(e - 1, -1, -1):
            wd = pre[e] - pre[s]
            if (wd > full + 1.6 and e - s > 1) or any(G[q][3] for q in range(s, e - 1)): break      # (a surah's last line may be short)
            c = (0 if G[e - 1][3] and wd < full + .3 else (wd - full) ** 2) + (0 if G[e - 1][2] else .05)
            for m in range(1, n + 1):
                if D[s][m - 1][0] + c < D[e][m][0]: D[e][m] = (D[s][m - 1][0] + c, s)
    assert D[N][n][0] < INF, p
    cuts, e, m = [], N, n
    while e: cuts.append(e); e = D[e][m][1]; m -= 1
    cuts = [0] + cuts[::-1]; res = []
    for s, e in zip(cuts, cuts[1:]):
        begun = [i for w, i, z, f in G[s:e]]; begun = sorted({i for q, i in enumerate(begun, s) if q == 0 or G[q - 1][1] != i})
        res.append([begun[0] if begun else G[s][1], len(begun), not G[e - 1][2], pre[e] - pre[s]])
    return t, res
surah_ends = {id(w) for (k, w), nx in zip(toks, toks[1:] + [("0:0", None)]) if k.split(":")[0] != nx[0].split(":")[0]}
split, fixed, colour_rows, scale = {}, [], [], []
for p in range(3, 604):
    t, res = cut(plain, p, 15.57, len({w["line_number"] for k, w in on[p]}))
    nums_ = sorted({w["line_number"] for w in t}); mine = [ln for ln, r in zip(nums_, res) for _ in range(r[1])]
    if mine != [w["line_number"] for w in t] or any(r[2] for r in res): fixed.append(p)
    for w, ln in zip(t, mine): w["line_number"] = ln
    for ln, r in zip(nums_, res):
        if r[2]: split[p] = ln
assert fixed == [27, 177, 254, 400, 443] and split == {254: 6}, (fixed, split)
print("lines of the one-colour print: %d pages as Quran.com has them, corrected on" % (601 - len(fixed)), fixed)

# the printed lines; the ones without words are surah titles (*) and basmalas (=)
grid, count, last = {}, collections.defaultdict(int), (0, 0)
for k, w in toks:
    at = (w["page_number"], w["line_number"]); assert at >= last; last = at; count[at] += 1
rows = [(p, l) for p in range(1, 605) for l in range(1, (8 if p < 3 else 15) + 1)]
free = [r for r in rows if r not in count]
first = {}
for k, w in toks: first.setdefault(int(k.split(":")[0]), (w["page_number"], w["line_number"])) if k.endswith(":1") else None
for c in range(1, 115):
    before = [m for m in free if m < first[c] and m not in grid]
    if c not in (1, 9): grid[before.pop()] = "="
    grid[before.pop()] = "*"
for r in rows:
    if r in count: assert count[r] <= 26; grid[r] = chr(96 + count[r])
assert len(grid) == len(rows)
plain_rows = {p: "".join(grid[r] for r in rows if r[0] == p) for p in range(1, 605)}
# the tajweed print
for p in range(1, 605):
    if p in (1, 2, 604): colour_rows.append(plain_rows[p]); full = [15.57 * sum(width(colour, w) for k, w in on[p]) / sum(width(plain, w) for k, w in on[p])]
    else:
        heads = {id(w): int(k.split(":")[0]) for k, w in on[p] if w["position"] == 1 and k.endswith(":1")}; starts = list(heads.values())
        t, res = cut(colour, p, 16.2, 15 - 2 * len(starts) + starts.count(9)); row = ""
        for first_, n, half, wd in res:
            c = heads.get(id(t[first_]))
            if c: row += "*" if c == 9 else "*="
            row += chr(96 + n)
            if half: assert split.get(p) == len(row), p
        assert len(row) == 15, (p, row); colour_rows.append(row)
        full = sorted(wd for f, n, half, wd in res if wd > 15.4)
    scale.append(15.57 / full[len(full) // 2])
assert "".join(colour_rows).count("*") == 114 and "".join(colour_rows).count("=") == 112
for p in range(1, 605): assert sum(ord(c) - 96 for c in colour_rows[p - 1] if c > "_") == sum(ord(c) - 96 for c in plain_rows[p] if c > "_"), p
print("lines of the tajweed print: %d pages differ from the other; its letters are drawn at %.3f to %.3f of its size" % (sum(colour_rows[p - 1] != plain_rows[p] for p in plain_rows), min(scale), max(scale)))

# glyph codes run in order from U+FC41 on every page: only how many a word has needs saying
at = collections.defaultdict(lambda: 0xFC41)
for k, w in toks:
    for ch in glyphs(w): assert ord(ch) == at[w["page_number"]]; at[w["page_number"]] += 1
multi = [(i, len(glyphs(w))) for i, (k, w) in enumerate(toks) if len(glyphs(w)) > 1]

MARKS = re.compile("[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]"); ALLAH = re.compile("^(\u0648|\u0641)?(\u0628|\u062A|\u0644)?(\u0671|\u0627)?\u0644\u0644\u0647(\u0645)?$")
allah = [i for i, (k, w) in enumerate(toks) if w["char_type_name"] == "word" and ALLAH.match(MARKS.sub("", w["text_uthmani"] or "").replace("\u06DE", "").strip())]
rub, r0 = [], 0
for i, v in enumerate(verses):
    if v["rub_el_hizb_number"] != r0: r0 = v["rub_el_hizb_number"]; rub.append(i)
assert len(rub) == 240 and all(v["juz_number"] == (v["rub_el_hizb_number"] - 1) // 8 + 1 for v in verses)
# (from the mark in the printed text: the API's own list leaves out the second prostration of Al-Hajj, 22:77)
sajda = [i for i, v in enumerate(verses) if any("\u06E9" in (w["text_qpc_hafs"] or "") or "\u06E9" in (w["text_uthmani"] or "") for w in v["words"])]
assert len(sajda) == 15
surahs = [[c["verses_count"], 1 if c["revelation_place"] == "madinah" else 0, e["name_simple"], c["name_arabic"]] for c, e in zip(ar, en)]

J = lambda s: json.dumps(s, ensure_ascii=False, separators=(",", ":"))
js = """/* The Madani mushaf's layout (King Fahd Complex, 1421H print) as numbers: how many words each verse has (w), how many
   stand on each of the 15 lines of its 604 pages (l: a = 1 word, b = 2 ...; * a surah's title, = its basmala), which
   words are drawn with more than one glyph (g, b, x), which are the name of Allah (a), where the quarter-hizbs (r) and
   prostrations (s) fall, and the surahs (c: verses, 1 = Madani, names). The tajweed print has lines of its own (t).
   h: a page, and its line whose last word goes on in the next one. No Quran text is in here: the words themselves
   are drawn by the mushaf's page fonts. Made by tools/make_mushaf_data.py; read by mushaf.js. */
var MUSHAF_DATA = {
  w: %s,
  l: %s,
  t: %s,
  h: %s,
  g: %s,
  b: %s,
  x: %s,
  a: %s,
  r: %s,
  s: %s,
  c: %s
};
""" % tuple(J(x) for x in (enc(words), "".join(grid[r] for r in rows), "".join(colour_rows), [[p, ln] for p, ln in split.items()], gaps([i for i, n in multi]), gaps([j for j, (i, n) in enumerate(multi) if n > 2]),
                           "".join(str(n) for i, n in multi if n > 2), gaps(allah), gaps(rub), gaps(sajda), surahs))
open(OUT, "w", encoding="utf-8", newline="\n").write(js)
json.dump([[k, w["position"], w["page_number"], w["line_number"], glyphs(w)] for k, w in toks], open(os.path.join(KEEP, "truth.json"), "w", encoding="utf-8"))
print("%s: %d bytes, %d verses, %d words, %d with the name of Allah" % (OUT, len(js.encode("utf-8")), len(verses), sum(words), len(allah)))

# ---- the second file
out = "".join(two(round(1000 * width(plain, w))) for k, w in toks)
scale = "".join(two(round(1000 * x)) for x in scale)
js = """/* How wide each word of the mushaf is in its page font (King Fahd Complex, version 2), two characters a word, in
   thousandths of the letters' size: measuring them on a TV takes seconds. MUSHAF_SCALE: the size at which each page's
   tajweed colour font matches it, two characters a page. Loaded when the Quran is opened.
   Made by tools/make_mushaf_data.py; read by mushaf.js. */
var MUSHAF_WIDTHS = %s;
var MUSHAF_SCALE = %s;
""" % (J(out), J(scale))
OUT2 = os.path.join(ROOT, "app", "js", "mushaf-widths.js")
open(OUT2, "w", encoding="utf-8", newline="\n").write(js)
print("%s: %d bytes, %d words" % (OUT2, len(js.encode("utf-8")), len(out) // 2))
