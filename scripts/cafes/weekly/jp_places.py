"""Japan: prefecture and municipality for every café, from its postcode.

Place data gives a Japanese café a postcode and a street line but rarely a prefecture, and spells the municipality every which way
("京都市", "Kyoto-shi", "Koshigaya", "中央区" for both Tokyo's and Osaka's). Japan Post publishes the postcode table (KEN_ALL, UTF-8,
https://www.post.japanpost.jp/service/search/zipcode/download/utf-zip.html); this module turns it into jp_zip.json and uses it to set
c["state"] = prefecture (東京都, 京都府 ...) and c["city"] = municipality the way the site files cities:

  designated city + ward   京都市中京区   -> 京都市      (a ward is part of the street address)
  Tokyo special ward       渋谷区         -> 渋谷区      (a municipality in its own right)
  county + town            西多摩郡瑞穂町 -> 瑞穂町

Order of trust: postcode (exact) > prefecture + municipality written at the start of the address > a municipality name that exists in only
one prefecture. A postcode shared by two municipalities, or a company's private postcode (not in the public table), settles nothing and the
next rule is tried; when none applies the café is left exactly as it was. Nothing is guessed from coordinates.

`apply(cafes)` is called by city_hygiene.apply() in every build.
  python jp_places.py --build [--download]    rebuild jp_zip.json (from C:/temp/jp/kenall/utf_ken_all.csv)
  python jp_places.py --report                what apply() would change in the published data
"""
import collections, csv, io, json, os, re, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
TABLE = os.path.join(HERE, "jp_zip.json")
SRC_DIR = "C:/temp/jp/kenall"
SRC_URL = "https://www.post.japanpost.jp/service/search/zipcode/download/utf/zip/utf_ken_all.zip"
UA = "MatchaDBBot/1.0 (+https://matchadb.com/about)"

DESIGNATED = ["札幌市", "仙台市", "さいたま市", "千葉市", "横浜市", "川崎市", "相模原市", "新潟市", "静岡市", "浜松市", "名古屋市", "京都市", "大阪市", "堺市", "神戸市", "岡山市", "広島市", "北九州市", "福岡市", "熊本市"]
PREFS = ["北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県", "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県",
         "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県", "鳥取県", "島根県", "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県", "高知県", "福岡県",
         "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県"]
COUNTY = re.compile(r"^.+?郡(.+[町村])$")


def fold(muni):
    """Japan Post's municipality name -> the name the site files the café under."""
    for d in DESIGNATED:
        if muni.startswith(d) and muni.endswith("区"): return d
    m = COUNTY.match(muni)
    return m.group(1) if m else muni


def build(download=False):
    path = os.path.join(SRC_DIR, "utf_ken_all.csv")
    if download:
        import subprocess, zipfile
        os.makedirs(SRC_DIR, exist_ok=True)
        z = os.path.join(SRC_DIR, "utf_ken_all.zip")
        subprocess.run(["curl", "-s", "-L", "-f", "-A", UA, "-o", z, SRC_URL], check=True, timeout=300)
        zipfile.ZipFile(z).extractall(SRC_DIR)
    seen = collections.defaultdict(set)      # zip -> {(prefecture, folded municipality)}
    raw = collections.defaultdict(set)       # prefecture -> {(name as Japan Post writes it, folded)}
    for r in csv.reader(io.open(path, encoding="utf-8")):
        pref, muni = r[6], r[7]
        assert pref in PREFS, pref
        seen[r[2]].add((pref, fold(muni))); raw[pref].add((muni, fold(muni)))
    places = sorted({p for v in seen.values() for p in v})
    at = {p: i for i, p in enumerate(places)}
    z = {k: at[next(iter(v))] for k, v in sorted(seen.items()) if len(v) == 1}
    assert len(z) > 115000 and len(places) > 1700, (len(z), len(places))
    out = {"source": SRC_URL, "places": [list(p) for p in places], "raw": {p: sorted([a, b] for a, b in v if a != b) for p, v in raw.items()}, "zip": z}
    json.dump(out, io.open(TABLE, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"jp_zip.json: {len(z):,} postcodes, {len(places):,} municipalities, {len(seen) - len(z)} postcodes shared by two municipalities left out")


_t = None
def _table():
    global _t
    if _t is None:
        try: j = json.load(io.open(TABLE, encoding="utf-8"))
        except OSError: _t = False; return _t
        by_pref = collections.defaultdict(dict)          # prefecture -> {name at the start of an address: filed name}, longest first when used
        homes = collections.defaultdict(set)             # filed name -> prefectures that have one
        for pref, city in j["places"]: by_pref[pref][city] = city; homes[city].add(pref)
        for pref, pairs in j["raw"].items():
            for a, b in pairs: by_pref[pref][a] = b
        # 北区, 中央区, 港区 ... are a Tokyo municipality and also a ward of Osaka, Kobe, Sapporo: on their own they say nothing about the prefecture
        wards = {a[len(d):] for pairs in j["raw"].values() for a, b in pairs for d in DESIGNATED if a.startswith(d) and b == d}
        _t = {"places": j["places"], "zip": j["zip"], "by_pref": {p: sorted(d.items(), key=lambda t: -len(t[0])) for p, d in by_pref.items()},
              "only": {c: next(iter(p)) for c, p in homes.items() if len(p) == 1 and c not in wards}}
    return _t


def locate(c):
    """(prefecture, municipality, how) for one café record, or None."""
    t = _table()
    if not t: return None
    z = re.sub(r"[^0-9]", "", unicodedata.normalize("NFKC", c.get("zip") or ""))
    if len(z) == 7 and z in t["zip"]:
        pref, city = t["places"][t["zip"][z]]
        return pref, city, "postcode"
    addr = re.sub(r"^[\s〒0-9\-‐−ー]+", "", unicodedata.normalize("NFKC", c.get("address") or "")).replace(" ", "").replace("　", "")
    for pref in PREFS:
        if addr.startswith(pref):
            rest = addr[len(pref):]
            for name, filed in t["by_pref"][pref]:
                if rest.startswith(name): return pref, filed, "address"
            return pref, None, "address"
    city = (c.get("city") or "").strip()
    if city in t["only"]: return t["only"][city], city, "name"
    return None


def apply(cafes):
    """Set prefecture and municipality on Japanese cafés in place. Returns a Counter of what changed."""
    stats = collections.Counter()
    for c in cafes:
        if (c.get("cc") or "").upper() != "JP": continue
        hit = locate(c)
        if not hit: stats["jp: left as it was"] += 1; continue
        pref, city, how = hit
        if c.get("state") != pref: c["state"] = pref; stats[f"jp: prefecture set from {how}"] += 1
        if city and c.get("city") != city: c["city"] = city; stats[f"jp: municipality set from {how}"] += 1
    return stats


if __name__ == "__main__":
    import glob
    sys.stdout.reconfigure(encoding="utf-8")
    if "--build" in sys.argv: build("--download" in sys.argv)
    if "--report" in sys.argv:
        REPO = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
        cafes = json.load(io.open(os.path.join(REPO, "data", "cafes", "JPN.json"), encoding="utf-8"))
        before = {c["id"]: (c.get("city"), c.get("state")) for c in cafes}
        print(dict(apply(cafes)))
        moves = collections.Counter((before[c["id"]][0], c["city"]) for c in cafes if before[c["id"]][0] != c.get("city"))
        print("municipality changes:", sum(moves.values()), "| kinds:", len(moves))
        for (a, b), n in moves.most_common(70): print(f"  {a!r} -> {b!r} x{n}")
        print("by prefecture:", collections.Counter(c.get("state") or "(none)" for c in cafes).most_common(50))
        print("cities:", len({(c.get("state"), c.get("city")) for c in cafes}))
