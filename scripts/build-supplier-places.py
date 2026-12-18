"""Builds the two maps at the top of every wholesale page: "Where we are" (the place a supplier lists as its base) and "Where our matcha is from"
(the places it names as the source of its leaf).

    python scripts/build-supplier-places.py          # reads data/suppliers.json, writes data/supplier-places.json, data/places.json,
                                                     # public/region-boundaries/places/<key>.geojson

Rules: only what the supplier lists. A city is drawn as its real outline when OpenStreetMap has one; a province, state or prefecture as its outline;
a country as its outline. Nothing is guessed: a base or an origin the page does not name gets no map. Outlines come from OpenStreetMap
(ODbL, (c) OpenStreetMap contributors) through Nominatim: one request at a time, one a second or slower, honest user agent, answers cached in
C:/temp/places_cache.json so a re-run asks only for what is new. When OpenStreetMap has only a point for a place, a small circle is drawn and the
place is marked approximate.
"""
import json, math, os, re, sys, time, urllib.parse, urllib.request
from shapely.geometry import shape, mapping, Point
from shapely.ops import transform

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "public", "region-boundaries", "places")
CACHE = "C:/temp/places_cache.json"
UA = "MatchaDB-research/1.0 (+https://www.matchadb.com)"
os.makedirs(OUT, exist_ok=True)

# --- what a supplier's base text means -----------------------------------------------------------------------------------------------------
HQ_FIX = {
    "Berlin": "Berlin, Germany", "Berlin, Germany (Ancora Pacific GmbH)": "Berlin, Germany", "London": "London, United Kingdom",
    "Melbourne": "Melbourne, Victoria, Australia", "Melbourne, Australia": "Melbourne, Victoria, Australia", "Sydney": "Sydney, New South Wales, Australia",
    "Tokyo": "Tokyo, Japan", "New York": "New York City, New York, USA", "New York City": "New York City, New York, USA", "New York City, USA": "New York City, New York, USA",
    "Brooklyn, New York": "Brooklyn, New York City, USA", "Wazuka, Kyoto": "Wazuka, Kyoto, Japan", "Praha 9, Czech Republic": "Prague, Czech Republic",
    "Marbella, Spain (also lists an address in Kyoto, Japan)": "Marbella, Spain", "Japan (ships from Osaka)": "Japan", "Japan and New York": "Japan",
    "Japan, with a US office in Redmond, Washington": "Japan", "Irvine, California": "Irvine, California, USA", "Los Angeles, California": "Los Angeles, California, USA",
    "China (its pages name partners in Hangzhou, Zhejiang and Gushi County, Xinyang, Henan)": "China", "Perth, Western Australia": "Perth, Western Australia, Australia",
    "Vancouver, British Columbia": "Vancouver, British Columbia, Canada", "Victoria, Australia": "Victoria, Australia", "Ontario, Canada": "Ontario, Canada",
    "Aylesbury, England": "Aylesbury, England, United Kingdom", "Miami, Florida": "Miami, Florida, USA", "New Jersey": "New Jersey, USA", "Portland, Oregon": "Portland, Oregon, USA",
    "Minneapolis, Minnesota": "Minneapolis, Minnesota, USA", "San Diego, California": "San Diego, California, USA", "Sunnyvale, California": "Sunnyvale, California, USA",
    "Vernon, California": "Vernon, California, USA", "Broomfield, Colorado": "Broomfield, Colorado, USA", "Irving, Texas": "Irving, Texas, USA",
    "Asheville, North Carolina": "Asheville, North Carolina, USA", "Arlington Heights, Illinois": "Arlington Heights, Illinois, USA",
    "Jingshan, Hangzhou, China": "Jingshan, Hangzhou, China", "Scandinavia": None, "Europe": None,
}

# --- what a supplier's origin text means (name found in the text -> what to look up) -------------------------------------------------------
TOKENS = {
    "Uji": "Uji, Kyoto, Japan", "Kyoto": "Kyoto Prefecture, Japan", "Kagoshima": "Kagoshima Prefecture, Japan", "Shizuoka": "Shizuoka Prefecture, Japan",
    "Nishio": "Nishio, Aichi, Japan", "Yame": "Yame, Fukuoka, Japan", "Wazuka": "Wazuka, Kyoto, Japan", "Gifu": "Gifu Prefecture, Japan",
    "Kumamoto": "Kumamoto Prefecture, Japan", "Miyazaki": "Miyazaki Prefecture, Japan", "Mie": "Mie Prefecture, Japan", "Aichi": "Aichi Prefecture, Japan",
    "Fukuoka": "Fukuoka Prefecture, Japan", "Chiran": "Chiran, Minamikyushu, Kagoshima, Japan", "Kirishima": "Kirishima, Kagoshima, Japan",
    "Makinohara": "Makinohara, Shizuoka, Japan", "Kakegawa": "Kakegawa, Shizuoka, Japan", "Kawane": "Kawanehon, Shizuoka, Japan", "Tenryu": "Tenryu Ward, Hamamatsu, Shizuoka, Japan",
    "Iga": "Iga, Mie, Japan", "Hon-Yama": "Shizuoka Prefecture, Japan",
    "Guizhou": "Guizhou, China", "Sichuan": "Sichuan, China", "Hunan": "Hunan, China", "Jiangsu": "Jiangsu, China", "Zhejiang": "Zhejiang, China", "Henan": "Henan, China",
    "Hangzhou": "Hangzhou, Zhejiang, China", "Jingshan": "Jingshan, Hangzhou, China", "Xinyang": "Xinyang, Henan, China", "Gushi County": "Gushi County, Xinyang, Henan, China",
}
# a town named right before its prefecture ("Kakegawa, Shizuoka"): the town is the more specific answer, so the prefecture is dropped
PARENT = {"Kakegawa": "Shizuoka", "Makinohara": "Shizuoka", "Hon-Yama": "Shizuoka", "Nishio": "Aichi", "Kirishima": "Kagoshima", "Chiran": "Kagoshima", "Yame": "Fukuoka",
          "Kawane": "Shizuoka", "Tenryu": "Shizuoka", "Iga": "Mie", "Wazuka": "Kyoto", "Uji": "Kyoto", "Xinyang": "Henan", "Gushi County": "Xinyang", "Jingshan": "Hangzhou", "Hangzhou": "Zhejiang"}
COUNTRIES = {"Japan": "Japan", "China": "China", "Taiwan": "Taiwan", "Vietnam": "Vietnam", "Korea": "South Korea", "India": "India"}
SKIP = re.compile(r"^\s*not stated", re.I)


def origin_queries(text):
    if SKIP.search(text): return []
    text = re.sub(r",?\s*milled in the US", "", text)
    found = []
    for name in TOKENS:
        if re.search(rf"(?<![A-Za-z]){re.escape(name)}(?![A-Za-z])", text): found.append(name)
    for child, parent in PARENT.items():
        if child in found and parent in found and re.search(rf"{re.escape(child)}\W+(?:in\s+)?{re.escape(parent)}", text): found.remove(parent)
    qs = [TOKENS[n] for n in found]
    if not qs:
        qs = [COUNTRIES[c] for c in COUNTRIES if re.search(rf"(?<![A-Za-z]){c}(?![A-Za-z])", text)][:3]
    elif re.search(r"also from|tea from several|\band China\b", text):
        qs += [COUNTRIES[c] for c in COUNTRIES if c != "Japan" and re.search(rf"(?<![A-Za-z]){c}(?![A-Za-z])", text) and COUNTRIES[c] not in qs]
    return qs


# --- Nominatim ------------------------------------------------------------------------------------------------------------------------------
cache = json.load(open(CACHE, encoding="utf-8")) if os.path.exists(CACHE) else {}


def lookup(q):
    if q in cache: return cache[q]
    u = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode({"q": q, "format": "jsonv2", "limit": 1, "polygon_geojson": 1, "polygon_threshold": 0.0008, "accept-language": "en"})
    for attempt in range(3):
        try:
            r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60))
            break
        except Exception as e:
            print("   retry", q, e); time.sleep(10 * (attempt + 1)); r = None
    time.sleep(1.4)
    cache[q] = r[0] if r else None
    json.dump(cache, open(CACHE, "w", encoding="utf-8"))
    return cache[q]


def level_of(x):
    a = x.get("addresstype") or x.get("type")
    if a == "country": return "country"
    if a in ("state", "province", "region", "state_district", "territory", "prefecture"): return "province"
    return "city"


def circle(lat, lng, km):
    pts = []
    for i in range(48):
        t = 2 * math.pi * i / 48
        pts.append([round(lng + (km / (111.32 * math.cos(math.radians(lat)))) * math.cos(t), 4), round(lat + (km / 110.57) * math.sin(t), 4)])
    pts.append(pts[0])
    return {"type": "Polygon", "coordinates": [pts]}


def round_geom(g, nd=4):
    def rnd(c): return [round(c[0], nd), round(c[1], nd)] if isinstance(c[0], (int, float)) else [rnd(x) for x in c]
    return {"type": g["type"], "coordinates": rnd(g["coordinates"])}


def key_of(q): return re.sub(r"[^a-z0-9]+", "-", q.lower()).strip("-")


def build(q, label=None):
    x = lookup(q)
    if not x: return None
    lvl = level_of(x)
    lat, lng = float(x["lat"]), float(x["lon"])
    g = x.get("geojson") or {}
    approx = False
    if g.get("type") in ("Polygon", "MultiPolygon"):
        s = shape(g)
        minx, miny, maxx, maxy = s.bounds
        ext = max(maxx - minx, maxy - miny)
        s = s.simplify(ext * 0.003 if lvl != "city" else ext * 0.01, preserve_topology=True)
        if s.is_empty: s = shape(g)
        geom = round_geom(mapping(s))
        # a place whose outline is only a few metres wide is a point in disguise: draw a small circle instead
        if lvl == "city" and ext < 0.004: geom, approx = circle(lat, lng, 3), True
    else:
        geom, approx = circle(lat, lng, 4 if lvl == "city" else 25), True
    bb = shape(geom).bounds
    name = label or (x.get("display_name", q).split(",")[0])
    key = key_of(q)
    json.dump({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {"key": key, "name": name, "level": lvl}, "geometry": geom}]},
              open(os.path.join(OUT, key + ".geojson"), "w", encoding="utf-8"), separators=(",", ":"))
    return {"key": key, "label": name, "level": lvl, "lat": round(lat, 4), "lng": round(lng, 4), "bbox": [round(v, 4) for v in bb], "approx": approx}


def main():
    S = json.load(open(os.path.join(ROOT, "data", "suppliers.json"), encoding="utf-8"))
    places, per = {}, {}
    todo = []
    for s in S:
        base = None
        hq = (s.get("hq") or "").strip()
        if hq:
            q = HQ_FIX.get(hq, hq)
            base = q
        srcs = []
        for o in (s.get("profile") or {}).get("origins") or []:
            for q in origin_queries(o):
                if q not in srcs: srcs.append(q)
        per[s["slug"]] = {"base": base, "sources": srcs}
        for q in ([base] if base else []) + srcs:
            if q not in todo: todo.append(q)
    print(len(todo), "distinct places")
    qmap = {}
    for i, q in enumerate(todo, 1):
        p = build(q)
        print(f"{i}/{len(todo)}", q, "->", (p["level"], p["label"], "approx" if p["approx"] else "outline") if p else "NOT FOUND")
        if p: places[p["key"]] = p; qmap[q] = p["key"]
    out = {}
    for slug, v in per.items():
        b = qmap.get(v["base"]) if v["base"] else None
        ss = [qmap[q] for q in v["sources"] if q in qmap]
        if b or ss: out[slug] = {"base": b, "sources": ss}
    json.dump(places, open(os.path.join(ROOT, "data", "places.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(out, open(os.path.join(ROOT, "data", "supplier-places.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("suppliers with a base:", sum(1 for v in out.values() if v["base"]), "| with sources:", sum(1 for v in out.values() if v["sources"]), "| places:", len(places))


if __name__ == "__main__":
    main()
