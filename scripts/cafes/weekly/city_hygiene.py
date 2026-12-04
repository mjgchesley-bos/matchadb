"""City-name hygiene: one town, one name, one city page.

Place data spells the same town many ways ("LONDON", "London, Greater London", "Praha 1", "Prague", "京都市中京区", "Saint Paul" / "St Paul"),
which split a town over several thin city pages and made page titles shout in capitals (audit 2026-11-30: 322 all-caps names, 282 pages
with several spellings, Kyoto spread over 14 pages). `apply(cafes)` runs in every build, before verified corrections, and:

  1. cuts trailing region parts              "Vancouver, BC" -> "Vancouver", "京都市, 京都府" -> "京都市"
  2. folds city wards / numbered districts   "京都市中京区" -> "京都市", "Praha 7" -> "Praha", "København K" -> "København"
  3. folds other-language and misspelt names "Munich" -> "München", "Vaughn" -> "Vaughan"   (ALIASES, per country)
  4. picks one spelling per town             the most common one; a town known only in capitals gets normal capitalisation

Steps 2 and 3 only fire when the target town already has cafés within 30 km, so two different towns that share a name are never merged.
A ward or district is part of the street address, not a different city. Tokyo's 23 special wards are municipalities and stay as they are.
Usage as a script (patches the published data files in place):  python city_hygiene.py --apply-data
"""
import collections, json, math, re, sys, unicodedata

ALIASES = {
    "CZ": {"Prague": "Praha", "Prag": "Praha", "Praga": "Praha", "Pilsen": "Plzeň"},
    "DK": {"Copenhagen": "København", "Århus": "Aarhus", "Århus Centrum": "Aarhus"},
    "DE": {"Munich": "München", "Hambourg": "Hamburg", "Nuremberg": "Nürnberg", "Hanover": "Hannover", "Cologne": "Köln", "Frankfurt": "Frankfurt am Main", "Freiburg": "Freiburg im Breisgau",
           "Darmstad": "Darmstadt", "Mülheim": "Mülheim an der Ruhr", "Halle": "Halle (Saale)", "Landau": "Landau in der Pfalz", "Bad Homburg": "Bad Homburg vor der Höhe",
           "Wasserburg": "Wasserburg am Inn", "Wasserburg a. Inn": "Wasserburg am Inn", "Gstadt a. Chiemsee": "Gstadt am Chiemsee", "Verden (Aller)": "Verden", "Oldenburg (Oldb.)": "Oldenburg",
           "Lindau (Bodensee)": "Lindau", "Gronau (Westfalen)": "Gronau"},
    "AT": {"Vienna": "Wien"},
    "BE": {"Antwerp": "Antwerpen", "Brussel": "Bruxelles", "Brussels": "Bruxelles", "Ghent": "Gent", "Bruges": "Brugge", "Sint-Gillis": "Saint-Gilles", "Sint-Joost-ten-Node": "Saint-Josse-ten-Noode"},
    "PT": {"Lisbon": "Lisboa"},
    "RO": {"Bucharest": "București"},
    "IT": {"Milan": "Milano", "Rome": "Roma", "Florence": "Firenze", "Venice": "Venezia", "Naples": "Napoli", "Turin": "Torino", "Padua": "Padova", "Meran": "Merano", "Bozen": "Bolzano"},
    "ES": {"Seville": "Sevilla", "Barcelone": "Barcelona", "Grenade": "Granada", "Bilbo": "Bilbao", "Alacant": "Alicante", "Gasteiz": "Vitoria-Gasteiz", "Vitoria": "Vitoria-Gasteiz",
           "Donostia": "Donostia-San Sebastián", "San Sebastián": "Donostia-San Sebastián", "Pamplona / Iruña": "Pamplona", "Orotava": "La Orotava"},
    "CH": {"Geneva": "Genève", "Lucerne": "Luzern", "Sankt Gallen": "St. Gallen", "Zurich": "Zürich"},
    "FI": {"Helsingfors": "Helsinki"},
    "SE": {"Gothenburg": "Göteborg"},
    "IS": {"Reykjavik": "Reykjavík", "Reykjavíkurborg": "Reykjavík"},
    "PL": {"Warsaw": "Warszawa", "Cracow": "Kraków", "Krakow": "Kraków"},
    "CA": {"Quebec City": "Québec", "Vaughn": "Vaughan", "Sudbury": "Greater Sudbury", "North Vancouver District": "North Vancouver"},
    "US": {"Arlington Hts": "Arlington Heights", "Mt Lebanon": "Mount Lebanon", "Mt Prospect": "Mount Prospect", "Gilory": "Gilroy", "Liberty Twp": "Liberty Township", "Woodbridge Twp": "Woodbridge",
           "Manalapan Twp": "Manalapan Township", "Industry": "City of Industry", "Town of Dunbarton": "Dunbarton", "South Orange Village": "South Orange", "Cherry Hill Township": "Cherry Hill"},
    "GB": {"Greater London": "London", "Burton-On-Trent": "Burton upon Trent", "Pool": "Poole"},
    "KR": {"서울": "서울특별시", "서울시": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "대전": "대전광역시", "Bucheon-si": "Bucheon"},
    "NL": {"'s-Gravenhage": "Den Haag", "The Hague": "Den Haag", "Den Bosch": "'s-Hertogenbosch", "Almere-Stad": "Almere", "Almere-Haven": "Almere", "Almere-Buiten": "Almere", "Bergen (NH)": "Bergen"},
    "NO": {"Kristiansand S": "Kristiansand"},
    "PH": {"Angeles": "Angeles City"},
    "SK": {"Košice I": "Košice"},
    "AU": {"Cairns City": "Cairns"},
    # Japan: the romanised name joins the Japanese one, so a city has one page (the page shows both: "Kyoto (京都市)", see CITY_EN in src/lib/cafe-places.ts)
    "JP": {"Kyoto": "京都市", "Osaka": "大阪市", "Nagoya": "名古屋市", "Yokohama": "横浜市", "Fukuoka": "福岡市", "Sapporo": "札幌市", "Kobe": "神戸市", "Hiroshima": "広島市", "Sendai": "仙台市",
           "Nara": "奈良市", "Kanazawa": "金沢市", "Uji": "宇治市", "Kamakura": "鎌倉市", "Kawasaki": "川崎市", "Saitama": "さいたま市", "Chiba": "千葉市", "Shizuoka": "静岡市", "Hamamatsu": "浜松市",
           "Niigata": "新潟市", "Okayama": "岡山市", "Kumamoto": "熊本市", "Naha": "那覇市", "Shibuya": "渋谷区", "Shinjuku": "新宿区", "Taito": "台東区", "Taitō": "台東区", "Chiyoda": "千代田区",
           "Meguro": "目黒区", "Setagaya": "世田谷区", "Toshima": "豊島区", "Koto": "江東区", "Kōtō": "江東区", "Sumida": "墨田区", "Bunkyo": "文京区", "Bunkyō": "文京区", "Shinagawa": "品川区",
           "Suginami": "杉並区", "Nakano": "中野区", "Minato": "港区", "Chuo": "中央区", "Chūō": "中央区"},
}
# Names that must exist as written even when nothing nearby carries them yet (a variant is folded to them without the 30 km check).
ALWAYS = {("IS", "Reykjavík"), ("PH", "Angeles City")}
# Numbered or lettered districts of one city: "Praha 7", "Dublin 2", "København K", "Budapest VIII. kerület", "Praha 1-Hradčany".
DISTRICT = re.compile(r"^(Praha|Prague|Dublin|København|Copenhagen|Aarhus|Århus|Odense|Randers|Budapest|Wien|Paris|Lyon|Marseille)[ ,]+(?:\d{1,2}\b.*|[KNSVØC]|[IVX]+\.? kerület|\d+\.? kerület)$")
JP_WARD = re.compile(r"^(.+?市)[\s　]*[^市\s　]+[区區]$")                # 京都市中京区 -> 京都市 (a designated city's ward)
JP_ROMAN = re.compile(r"^.+,\s*([A-Za-z]+?)(?:-[Ss]hi)?$")               # "Nakagyo-Ku, Kyoto-Shi" -> Kyoto
SMALL = {"de", "du", "des", "la", "le", "les", "lès", "en", "sur", "sous", "aux", "et", "van", "der", "den", "het", "aan", "op", "am", "an", "im", "in", "bei", "ob", "vor",
         "di", "da", "del", "della", "dei", "do", "dos", "das", "y", "e", "of", "on", "upon", "the", "by", "under", "next", "ten", "ter", "te", "i", "ved", "pri", "nad", "pod", "na", "und", "a"}


def _fold(s):
    return re.sub(r"[^\w]+", "", "".join(ch for ch in unicodedata.normalize("NFKD", s or "") if not unicodedata.combining(ch)).lower(), flags=re.U)


def _title(s):
    """Normal capitalisation for a name known only in capitals or lower case: 's-HERTOGENBOSCH -> 's-Hertogenbosch, BURTON UPON TRENT -> Burton upon Trent."""
    out, first = [], True
    for tok in re.split(r"([\s\-/]+)", s.lower()):
        if not tok or re.fullmatch(r"[\s\-/]+", tok): out.append(tok); continue
        if tok.startswith("'") and len(tok) <= 2: out.append(tok)                       # Dutch 's- / 't-
        elif tok in SMALL and not first: out.append(tok)
        elif tok.startswith("ij"): out.append("IJ" + tok[2:])                           # IJmuiden
        else:
            m = re.match(r"^([dl]')(.+)$", tok)                                          # l'Hospitalet, d'Or
            out.append(m.group(1) + m.group(2)[:1].upper() + m.group(2)[1:] if m else tok[:1].upper() + tok[1:])
        first = False
    return "".join(out)


def _shouts(s):
    letters = [ch for ch in s if ch.isalpha()]
    return len(letters) > 3 and (all(ch.isupper() for ch in letters) or all(ch.islower() for ch in letters)) and any("a" <= ch.lower() <= "z" or "À" <= ch <= "ÿ" for ch in letters)


def _clean(cc, city):
    """Steps 1-2 that need no look-up. Returns the cleaned name."""
    c = re.sub(r"\s+", " ", city).strip()
    if cc == "JP":
        m = JP_ROMAN.match(c)
        if m and re.search(r"[A-Za-z]", c): c = m.group(1)
        c = re.split(r"\s*[,、]\s*", c)[0]
        m = JP_WARD.match(c)
        if m: c = m.group(1)
        return c
    c = re.sub(r"\s*\((?:Kreis|Bezirk|Stadtbezirk) ?\d+\)$", "", c)                      # Zürich (Kreis 4)
    if "," in c: c = c.split(",")[0].strip()                                           # Vancouver, BC / Praha, Karlín / London, Greater London
    if cc in ("FR", "CA", "BE", "CH"):
        c = re.sub(r"^St-", "Saint-", c); c = re.sub(r"^Ste-", "Sainte-", c)
    if cc == "US": c = re.sub(r"^Saint\s+", "St. ", c); c = re.sub(r"^St\s+", "St. ", c)
    return c


def apply(cafes):
    """Normalise c["city"] in place. Returns a Counter of what changed."""
    stats = collections.Counter()
    key = lambda c: ((c.get("cc") or "US").upper(), (c.get("state") or "") if (c.get("cc") or "US").upper() == "US" else "")
    # pass 0 (Japan): prefecture and municipality from the postcode, see jp_places.py. The passes below then only tidy what the postcode could not settle.
    try:
        import jp_places
        stats.update(jp_places.apply(cafes))
    except ImportError:
        pass
    # pass 1: cleaning that needs no look-up
    for c in cafes:
        if not c.get("city"): continue
        n = _clean(key(c)[0], c["city"])
        if n and n != c["city"]: c["city"] = n; stats["region part or ward cut"] += 1
    # where each town is (centroid of its cafés), to keep steps 2-3 local
    def centroids():
        acc = collections.defaultdict(lambda: [0.0, 0.0, 0])
        for c in cafes:
            if c.get("city"):
                a = acc[key(c) + (_fold(c["city"]),)]; a[0] += c["lat"]; a[1] += c["lng"]; a[2] += 1
        return {k: (v[0] / v[2], v[1] / v[2], v[2]) for k, v in acc.items()}
    cen = centroids()
    def near(c, target):
        t = cen.get(key(c) + (_fold(target),))
        if not t: return (key(c)[0], target) in ALWAYS
        return math.hypot((c["lat"] - t[0]) * 111, (c["lng"] - t[1]) * 111 * math.cos(math.radians(t[0]))) <= 30
    # pass 2: districts and other-language names, only towards a town that is really there
    for c in cafes:
        if not c.get("city"): continue
        cc = key(c)[0]; city = c["city"]; target = None
        m = DISTRICT.match(city)
        if m: target = m.group(1)
        al = ALIASES.get(cc, {})
        lookup = {k.lower(): v for k, v in al.items()}
        target = lookup.get((target or city).lower(), target)
        if target and target != city and near(c, target): c["city"] = target; stats["district or other-language name folded"] += 1
    # pass 3: one spelling per town
    votes = collections.defaultdict(collections.Counter)
    for c in cafes:
        if c.get("city"): votes[key(c) + (_fold(c["city"]),)][c["city"]] += 1
    best = {}
    for k, v in votes.items():
        good = {n: x for n, x in v.items() if not _shouts(n)}
        if good: best[k] = max(good.items(), key=lambda t: (t[1], sum(ch in "àáâãäåçèéêëìíîïñòóôõöùúûüýÿøæœßčšžřěůłńśźżăâîșț." for ch in t[0].lower()), t[0]))[0]
        else: best[k] = _title(max(v.items(), key=lambda t: t[1])[0])
        dotted = [n for n in good if "." in n and n.replace(".", "") == best[k].replace(".", "")]      # "St. Albert" over "St Albert", "Mt. Pleasant" over "Mt Pleasant"
        if dotted: best[k] = dotted[0]
    for c in cafes:
        if not c.get("city"): continue
        b = best[key(c) + (_fold(c["city"]),)]
        if b != c["city"]: c["city"] = b; stats["spelling unified"] += 1
    return stats


if __name__ == "__main__":
    import glob, os
    sys.stdout.reconfigure(encoding="utf-8")
    REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    files = {f: json.load(open(f, encoding="utf-8")) for f in glob.glob(os.path.join(REPO, "data", "cafes", "*.json"))}
    cafes = [c for v in files.values() for c in v]
    before = {c["id"]: c.get("city") for c in cafes}
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    st = apply(cafes)
    changed = {c["id"]: (before[c["id"]], c["city"]) for c in cafes if before[c["id"]] != c.get("city")}
    print(dict(st), "| cafés changed:", len(changed))
    pairs = collections.Counter((c["cc"] if c.get("cc") else "US", a, b) for c in cafes for a, b in [changed.get(c["id"], (None, None))] if a)
    for (cc, a, b), n in pairs.most_common(60 if "--all" not in sys.argv else 100000): print(f"  {cc} {a!r} -> {b!r} x{n}")
    if "--apply-data" in sys.argv:
        for f, v in files.items(): json.dump(v, open(f, "w", encoding="utf8"), separators=(",", ":"), ensure_ascii=False)
        byid = {c["id"]: c["city"] for c in cafes}; n = 0
        jpst = {c["id"]: c.get("state") or "" for c in cafes if (c.get("cc") or "").upper() == "JP"}
        for f in glob.glob(os.path.join(REPO, "public", "data", "cafes-slim-*.json")):
            rows = json.load(open(f, encoding="utf-8"))
            for r in rows:
                if r[0] in byid and r[3] != byid[r[0]]: r[3] = byid[r[0]]; n += 1
                if r[0] in jpst and r[4] != jpst[r[0]]: r[4] = jpst[r[0]]
            json.dump(rows, open(f, "w", encoding="utf8"), separators=(",", ":"), ensure_ascii=False)
        print("data files written; slim rows updated:", n)
        # city pages that no longer exist forward to the page their cafés moved to (data/city-redirects.json: "CC/old-slug" -> "new-slug"; entries are only ever added)
        def slug(city, st):
            b = re.sub(r"[^\w]+", "-", "".join(ch for ch in unicodedata.normalize("NFKD", city) if not unicodedata.combining(ch)).lower(), flags=re.U).strip("-")
            return (b or "place") + ("-" + re.sub(r"[^a-z0-9]+", "", st.lower()) if st else "")
        rp = os.path.join(REPO, "data", "city-redirects.json")
        red = json.load(open(rp, encoding="utf-8")) if os.path.exists(rp) else {}
        live = set()
        for c in cafes:
            cc = (c.get("cc") or "US").upper()
            if c.get("city"): live.add(cc + "/" + slug(c["city"], c.get("state", "") if cc == "US" else ""))
        moved = collections.defaultdict(collections.Counter)
        for c in cafes:
            old = before[c["id"]]
            if not old or old == c.get("city"): continue
            cc = (c.get("cc") or "US").upper(); st = c.get("state", "") if cc == "US" else ""
            a, b = slug(old, st), slug(c["city"], st)
            if a != b: moved[cc + "/" + a][b] += 1
        for k, v in moved.items():
            if k not in live: red[k] = v.most_common(1)[0][0]
        json.dump(red, open(rp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        print("city page redirects on file:", len(red))
