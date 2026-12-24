import unicodedata
"""Build the café data for the site from Overture places + the menu crawls.

A café is included only when its OWN website (homepage or a menu / drinks / order page) mentions matcha
(Latin script, or 抹茶 / まっちゃ / マッチャ / 말차). Output:
  <out_dir>/{ST}.json      US states (2 letters), one file per state
  <out_dir>/{CCC}.json     every other country (ISO alpha-3), one file per country
  <slim_dir>/cafes-slim-{region}.json   the map list per region: us, ca, eu, jp, kr, au

usage: python -I build_all.py OUT_DIR SLIM_DIR
"""
import duckdb, json, re, sys, os, shutil, html, collections
from urllib.parse import urlparse
from collections import Counter

sys.stdout.reconfigure(encoding="utf-8")
OUT_DIR = sys.argv[1]
SLIM_DIR = sys.argv[2]
CRAWL_FILES = [f"C:/temp/cafes/{n}" for n in ("crawl.jsonl", "crawl_intl.jsonl", "crawl_intl_retry.jsonl", "v2_a.jsonl", "v2_a2.jsonl", "v2_b.jsonl", "v2_c.jsonl", "v2_r1.jsonl", "v2_r2.jsonl", "v2_r3.jsonl", "v2_r4.jsonl", "v2_merit.jsonl", "v2_leads.jsonl", "v2_manual.jsonl")]
import glob as _glob
for _f in sorted(_glob.glob("C:/temp/cafes/v2_*.jsonl") + _glob.glob("C:/temp/cafes/w_*.jsonl"), key=os.path.getmtime):
    if _f.replace("\\", "/") not in [x.replace("\\", "/") for x in CRAWL_FILES]: CRAWL_FILES.append(_f.replace("\\", "/"))
PLACES = ["C:/temp/cafes/us_cafes.parquet", "C:/temp/cafes/intl_cafes.parquet", "C:/temp/cafes/ext_cands.parquet", "C:/temp/cafes/fsq_cands.parquet", "C:/temp/cafes/fsq_all_cands.parquet",
          "C:/temp/cafes/au_cafes.parquet", "C:/temp/cafes/au_ext.parquet", "C:/temp/cafes/fsq_au_cafes.parquet",
          "C:/temp/cafes/nz_cafes.parquet", "C:/temp/cafes/nz_ext.parquet", "C:/temp/cafes/fsq_nz_cafes.parquet"]
LEADS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "leads_venues.json")      # venues found through web leads (not in Overture): already in café shape. The copy in git is the only one the build reads (LESSONS 2026-12-08)
# categories where "matcha" in the business name is enough to list it (the name is its own claim)
NAME_CATS = {None, "cafe", "coffee_shop", "tea_room", "bubble_tea_shop", "coffee_roastery", "dessert_shop", "ice_cream_shop", "gelato_shop", "smoothie_juice_bar",
             "juice_bar", "bakery", "donut_shop", "creperie", "breakfast_and_brunch_restaurant", "restaurant", "japanese_restaurant", "food_truck_stand", "bar",
             "health_food_restaurant", "vegan_restaurant", "hong_kong_style_cafe", "bagel_shop"}

CC3 = {"CA": "CAN", "JP": "JPN", "KR": "KOR", "AU": "AUS", "GB": "GBR", "IE": "IRL", "FR": "FRA", "DE": "DEU", "IT": "ITA", "ES": "ESP", "PT": "PRT", "NL": "NLD", "BE": "BEL",
       "LU": "LUX", "AT": "AUT", "CH": "CHE", "SE": "SWE", "NO": "NOR", "DK": "DNK", "FI": "FIN", "IS": "ISL", "PL": "POL", "CZ": "CZE", "SK": "SVK", "HU": "HUN",
       "GR": "GRC", "RO": "ROU", "BG": "BGR", "HR": "HRV", "SI": "SVN", "NZ": "NZL", "TH": "THA", "SG": "SGP", "ID": "IDN", "MY": "MYS", "VN": "VNM", "PH": "PHL", "KH": "KHM", "MM": "MMR", "LA": "LAO", "BN": "BRN", "TL": "TLS", "HK": "HKG", "TW": "TWN", "EE": "EST", "LV": "LVA", "LT": "LTU", "MT": "MLT", "CY": "CYP"}
EU = {"GB", "IE", "FR", "DE", "IT", "ES", "PT", "NL", "BE", "LU", "AT", "CH", "SE", "NO", "DK", "FI", "IS", "PL", "CZ", "SK", "HU", "GR", "RO", "BG", "HR", "SI", "EE", "LV", "LT", "MT", "CY"}

SEA = {"TH", "SG", "ID", "MY", "VN", "PH", "KH", "MM", "LA", "BN", "TL"}
HKTW = {"HK", "TW"}      # Hong Kong & Taiwan: allowlist region like SEA (2026-12-01), only outlets added from a brand's own store list

def region_of(cc):
    if cc == "US": return "us"
    if cc == "CA": return "ca"
    if cc == "JP": return "jp"
    if cc == "KR": return "kr"
    if cc == "AU": return "au"
    if cc == "NZ": return "nz"
    if cc in HKTW: return "hktw"
    if cc in SEA: return "sea"   # Southeast Asia: listed only as reviewed leads (allowlist region, LESSONS 2026-12-01)
    return "eu" if cc in EU else None

def host_of(u):
    try:
        h = urlparse(u if re.match(r'https?://', u) else 'http://' + u).netloc.lower()
    except Exception:
        return None
    return re.sub(r'^www\.', '', h) or None

M_WORD = r'(?:\bmatchas?\b|\bmaccha\b|抹茶|まっちゃ|マッチャ|말차)'
M_RE = re.compile(M_WORD, re.I)
ITEM = re.compile(r'"(?:name|title|label|item_name|altText|headerImageAlt|imageAlt|alt)"\s*:\s*"[^"]*' + M_WORD, re.I)
ITEM_NAME = re.compile(r'"(?:name|title|label|item_name|altText|headerImageAlt|imageAlt|alt)"\s*:\s*"([^"]*' + M_WORD + r'[^"]*)"', re.I)
CJK_ADDR = re.compile(r"[぀-ヿ㐀-鿿가-힯]")
NAME_FOCUS = re.compile(r'matcha|抹茶|まっちゃ|マッチャ|말차', re.I)

MOJIBAKE = re.compile("[\u00c2\u00c3][\u0080-\u00bf]")

def clean(s):
    if s is None: return ""
    s = str(s).replace("\ufffd", "").strip().encode("utf-8", "ignore").decode("utf-8")
    if MOJIBAKE.search(s):      # place data sometimes stores UTF-8 read as Latin-1 ("Caf" + two junk characters for one accented e)
        try: s = s.encode("latin-1").decode("utf-8")
        except UnicodeError: pass
    return s

def evidence(r):
    """Best evidence first. st: 3 = text on a menu page, 2 = text on another page, 1 = a menu item in embedded data."""
    out = []
    for h in r.get("hits", []):
        sn = [clean(html.unescape(s)) for s in h.get("snippets", []) if M_RE.search(s)]
        if not sn: continue
        if h["visible"] and h["kind"] == "menu": st = 3
        elif h["visible"]: st = 2
        elif any(ITEM.search(s) for s in sn):
            st = 1
            names = []
            for s in sn:
                m = ITEM_NAME.search(s)
                if m: names.append(m.group(1).replace("\\u0026", "&").replace("\\/", "/"))
            if not names: continue
            sn = names
        else: continue
        out.append({"u": h["url"], "k": h["kind"], "st": st, "n": h["count"], "s": sn[:2]})
    out.sort(key=lambda e: (-e["st"], -e["n"]))
    seen, dedup = set(), []
    for e in out:
        key = re.sub(r'[\W_]+', '', (e["s"][0] if e["s"] else e["u"]).lower())[:80]
        if key in seen: continue
        seen.add(key)
        dedup.append(e)
    return dedup

con = duckdb.connect()
cafes = []
stats = Counter()

SKIP_HIT = re.compile(r"[/_-](cart|account|login|gift|careers|jobs|privacy|terms|policies|catering|blog|press|news|wholesale|franchise|investors?)\b", re.I)
# Only the page PATH counts: a site whose domain contains 'catering' or 'blog' (paradise-catering.com, ryugetsudo-blog.com) is still the cafe's own site.
# Ordering platforms put the cafe's own name in the path (order.toasttab.com/online/cafe-a-la-cart, /press-cafe): those URLs are real menus, never filtered.
ORDER_HOSTS = ("toasttab.com", "square.site", "chownow.com", "order.online", "clover.com", "olo.com", "ubereats.com", "doordash.com", "grubhub.com", "slicelife.com", "ordering.app")
def _skip_hit(u):
    import urllib.parse as _u
    p = _u.urlparse(u)
    h = (p.netloc or "").lower()
    if any(h == o or h.endswith("." + o) for o in ORDER_HOSTS): return False
    return bool(SKIP_HIT.search(p.path + ('?' + p.query if p.query else '')))
# A recipe or cooking page says how to make matcha at home, not that the place SERVES it (home bakers' blogs, a brand's or manufacturer's
# recipe pages shared by every place that stocks the brand). It is never evidence. Menus and home pages are judged by their own text.
RECIPE_PATH = re.compile(r"recipe|receta|recette|rezept|ricett|kochidee|how-to-make|%E3%83%AC%E3%82%B7%E3%83%94", re.I)
RECIPE_SNIP = re.compile(r"(?<![\d.$])\d+(?:/\d+)?\s?(?:tbsp|tsp|tablespoons?|teaspoons?)\b|\bpreheat|レシピ|作り方", re.I)
def _recipe_hit(x):
    import urllib.parse as _u
    if x.get("kind") == "menu": return False                      # a menu page is the place's own menu, whatever it is called
    path = _u.urlparse(x["url"]).path
    if RECIPE_PATH.search(path) and "menu" not in path.lower(): return True
    if x.get("kind") == "home": return False
    sn = [s for s in x.get("snippets", []) if M_RE.search(s)]
    return bool(sn) and all(RECIPE_SNIP.search(s) for s in sn)
def usable(r):
    """Does this read give evidence the map can show? A menu that only loads in the browser gives hits with nothing to quote."""
    hits = [x for x in r.get("hits", []) if not _skip_hit(x["url"]) and not _recipe_hit(x)]
    return bool(evidence({"hits": hits}))

def merge(old, new):
    if old is None: return new
    if old.get("status") == "ok" and new.get("status") != "ok": return old
    if new.get("status") == "ok" and old.get("status") != "ok": return new
    if new.get("status") != "ok": return new
    # 2026-12-23: merging dropped the "manual" mark, so a later weekly crawl replaced a hand-read menu with a handbook line or a cake price.
    if new.get("via") == "manual" and new.get("matcha") and old.get("via") != "manual": return new
    hits = list(old.get("hits", []))
    urls = {h["url"] for h in hits}
    for h in new.get("hits", []):
        if h["url"] not in urls: hits.append(h)
    return {**old, "hits": hits, "matcha": bool(hits), "pages": old.get("pages", 0) + new.get("pages", 0),
            "platform": old.get("platform") or new.get("platform"), "pdf": old.get("pdf") or new.get("pdf"), "at": max(old["at"], new["at"])}

def merge_weekly(old, new):
    """Results from the weekly refresh. A failed fetch never removes anything. A fresh read that finds matcha replaces the old hits
    (menus change). A fresh read that finds none NEVER removes the listing (since 2026-11-19); it is only counted."""
    if old is None: return new
    if new.get("status") != "ok" or old.get("via") == "manual": return old     # hand-verified evidence is never overwritten by a crawl
    if new.get("via") != "render" and any(h.get("r") for h in old.get("hits", [])): return old      # a plain fetch cannot see a JavaScript menu, so it cannot contradict a rendered one
    if new.get("matcha") and old.get("matcha") and not usable(new) and usable(old):
        # 2026-12-13: a re-read that finds matcha but nothing to quote replaced the good menu text, and the café fell off the map (133 on 12-01)
        return {**old, "miss": old.get("miss", 0) + 1}
    if new.get("matcha"): return {**new, "miss": 0, "platform": new.get("platform") or old.get("platform"), "pdf": new.get("pdf") or old.get("pdf")}
    if old.get("status") == "ok" and old.get("matcha"):
        # OWNER RULE 2026-11-19 (category F audit): a read that finds no matcha NEVER removes a listing by itself. In the audit 5 of 6 such venues
        # really had matcha on their menu (JavaScript menus, ordering platforms, images); only a human look or other hard evidence removes a venue.
        miss = old.get("miss", 0) + 1
        return {**old, "miss": miss}
    return new

res = {}
for cf in CRAWL_FILES:
    if not os.path.exists(cf): continue
    for line in open(cf, encoding="utf8"):
        line = line.strip()
        if not line: continue
        try: r = json.loads(line)
        except Exception: continue
        if r.get("via") == "render":
            for _h in r.get("hits", []): _h["r"] = 1      # evidence read from a JavaScript-rendered ordering-platform menu
        res[r["host"]] = (merge_weekly if os.path.basename(cf).startswith("w_") else merge)(res.get(r["host"]), r)
crawled = len(res)
for _h, _r in res.items():
    if _r.get("hits"):
        _r["hits"] = [x for x in _r["hits"] if not _skip_hit(x["url"]) and not _recipe_hit(x)]
        _r["matcha"] = bool(_r["hits"])

seen_ids, rows = set(), []
for pq in PLACES:
    if not os.path.exists(pq): continue
    cols = [c[0] for c in con.execute(f"DESCRIBE SELECT * FROM '{pq}'").fetchall()]
    cc_expr = "cc" if "cc" in cols else "'US'"
    nm_expr = "name_match" if "name_match" in cols else "false"
    for r in con.execute(f"""SELECT id, name, cat, {cc_expr} AS cc, address, city, state, zip, lat, lng, website, phone, confidence, brand_wikidata, {nm_expr} AS nm
                             FROM '{pq}' WHERE name IS NOT NULL""").fetchall():
        if r[0] in seen_ids: continue
        seen_ids.add(r[0]); rows.append(r)
brand_count = Counter(r[13] for r in rows if r[13])
# ---- places that are not cafes, left off the map ----
# Websites of businesses that are not cafes (convenience stores, groceries) or small chains the owner asked to leave out. A host here drops all its places (and its subdomains).
NOT_CAFE_HOSTS = {"meniudigital.ro", "mapsu.me", "lominu.com", "esplaces.me", "clickplace.me", "usmapz.me", "mapzer.info", "layo.me", "mapra.me", "mapbon.com", "robunz.com", "yulni.com", "lomyu.net", "usmapy.com", "mapz5.com", "bizsite.link", "shop.joe.coffee", "shunan.mypl.net", "kodaira-net.jp", "renovationplanning.co.jp", "machikuru.jp", "tokyu-dept.co.jp", "loafmalta.com", "cuddlytimes.com", "coffeestrangers.com", "charlesandroncafe.com", "royalbluegrocery.com", "zabka.pl", "family.co.jp", "sej.co.jp", "circlek.ie", "lawson.co.jp", "hmart.com", "highlandparkcornerstore.com",
                  # home bakers, baking suppliers, ingredient makers, cooking classes and catering-only businesses (owner: no personal homes, no culinary use)
                  "vanessamusi.com", "homebaker.ca", "biteunite.com", "matchamakingjapan.com", "lantmannenunibake.com", "amoretti.com", "rondo-online.com", "sosa.cat",
                  "goodhartcoffeecatering.com", "wecatercoffee.com", "hovis.co.uk", "liquidline.co.uk"}
# Source categories that are not cafes: the place data lists them, and their site mentions "matcha" because they sell it or it is a name (e.g. Swedish "matcha" = to match).
NOT_CAFE_CATS = {"employment_agency", "pilates_studio", "equestrian_facility", "shopping", "warehouse_club_store", "grocery_store", "organic_grocery_store",
                 "health_food_store", "coffee_and_tea_supplies", "tea_wholesaler", "massage_therapy",
                 # businesses that are not places to drink or eat: suppliers, importers, studios, offices, classes
                 "tattoo_and_piercing", "internet_marketing_service", "mobile_phone_accessory_store", "home_improvement_store", "vitamin_and_supplement_store", "warehouse",
                 "importer", "b2b_food_products", "food_and_beverage_exporter", "food_and_beverage_consultant", "wholesale_grocer", "yoga_studio", "cooking_school"}
# Names of things that are not cafes whatever the category says.
NOT_CAFE_NAME = re.compile((r"rusta och matcha|match and move|guldjobbet|ecuries de mazan|\xe9curies de mazan|tanning salon|supermarket|food mart|ファミリーマート|セブンイレブン|ローソン|ミニストップ|\bcircle k\b|[żz]abka|a\.loacker spa|everton spa"
                           # personal homes, baking/ingredient/bakery-supply makers, wholesale-only and head-office entries, cooking classes, commissaries, meal prep
                           r"|pickup point|home ?baker(?:y|s)?\b|unibake|\brondo\b|amoretti|sosa ingredients|\bbridor\b|pastry ingredient|production facility|bakery commissary|\(commissary|meal prep"
                           r"|cooking (?:class|classes|school)|head ?office|franchising - headquarters|and catering kitchen|office coffee|coffee solutions|bar solutions|vending solutions"
                           r"|groothandel|wholesale cafe suppliers|(?:cafe|coffee) distributors|brand roast supply|bubble tea supply|boba supply|restaurant supply|bakery supply|matchasupplier"
                           r"|wholesale(?!.*(?:caf[eé]|coffee|retail))|no retail sales|online pre-?orders only|by appointment only"
                           # catering-only businesses (a café that also caters stays)
                           r"|\bhovis\b|british bakeries|zenergy matcha|yog&matcha|goodhart coffee catering|event espresso catering|creature coffee catering|mobile coffee caterer|(?:noveltea|b sweet|bee kind|instinct|manna made|mayfield ice cream) catering|^citizens \| catering|barcatering"), re.I)
def not_a_cafe(name, cat, host):
    return (cat in NOT_CAFE_CATS or bool(NOT_CAFE_NAME.search(name or "")) or bool(host and any(host == x or host.endswith("." + x) for x in NOT_CAFE_HOSTS)))
# how many distinct outlets use a website (the same café listed by two sources counts once): 25+ = a chain
host_rows = Counter(h for h, _, _ in {(host_of(r[10]), round(r[8], 3), round(r[9], 3)) for r in rows if r[10] and r[8] is not None and r[9] is not None})

# a brand with a different website in every country (starbucks.be, starbucks.ie ...) never reaches 25 outlets on one site, so also count by NAME:
# the same name at 25+ distinct outlets that share only a handful of websites is a chain (independents that share a name each have their own site).
def _chain_key(name, city):
    n = re.sub(r"[\W_]+", "", unicodedata.normalize("NFKD", (name or "").lower()).encode("ascii", "ignore").decode())
    c = re.sub(r"[\W_]+", "", unicodedata.normalize("NFKD", (city or "").lower()).encode("ascii", "ignore").decode())
    if c and n.endswith(c) and len(n) - len(c) >= 4: n = n[: -len(c)]
    for g in ("coffee", "cafe", "caf"):
        if n.endswith(g) and len(n) - len(g) >= 4: n = n[: -len(g)]
    return n
_outlets, _hosts, _site_outlets = collections.defaultdict(set), collections.defaultdict(set), collections.defaultdict(set)
for r in rows:
    if r[8] is None or r[9] is None: continue
    k = _chain_key(r[1], r[5])
    if len(k) < 4: continue
    _outlets[k].add((round(r[8], 3), round(r[9], 3)))
    if r[10]: _hosts[k].add(host_of(r[10])); _site_outlets[k].add((round(r[8], 3), round(r[9], 3)))
NAME_CHAINS = {k for k, o in _outlets.items() if len(o) >= 25 and len(_site_outlets[k]) >= 15 and len(_hosts[k]) <= max(3, 0.15 * len(_site_outlets[k]))}
CHAIN_HOSTS = {host_of(r[10]) for r in rows if r[10] and r[8] is not None and _chain_key(r[1], r[5]) in NAME_CHAINS}      # every website those chains use
print("name-based chains:", len(NAME_CHAINS), sorted(NAME_CHAINS)[:60])

AGG_HOST = re.compile(r"(yelp|facebook|instagram|tripadvisor|doordash|ubereats|grubhub|google|toasttab|clover|square\.site|linktr\.ee|tiktok|twitter|x\.com|youtube|opentable|postmates|seamless|menupix|allmenus|foursquare|zomato|tabelog|hotpepper|gnavi|retty|naver|kakao|placeweb|placestars)", re.I)
# Select chains: brands the owner wants on the map even though they have many outlets. List the website host in select_chains.json.
try: SELECT_HOSTS = {h.lower() for b in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "select_chains.json"), encoding="utf-8"))["brands"] for h in b["hosts"]}
except Exception: SELECT_HOSTS = set()
print("select chains:", sorted(SELECT_HOSTS))
SITE_OVERRIDES = {"fsq6a36b1e826853143d41f3bfe": "https://www.matchariacafe.com/"}      # Matcharia (Malta): Foursquare has no website; menu verified by hand
_PUBURL = {}
_PUBIDS = set()          # every id on the published map
# The published map (data/cafes in the repo). It used to be found relative to this file, so a copy of the script run from another folder
# (C:/temp/weekly) found nothing and the add gate switched itself off without a word: a dry run on 2026-12-03 let 3,489 held venues through.
# Now: a fixed path, and the build stops if the published map is missing unless MATCHADB_FRESH_BUILD=1 says that is expected.
PUB_DIR = "C:/Users/mjgch/projects/matchadb/data/cafes"
if len(_glob.glob(os.path.join(PUB_DIR, "*.json"))) < 20 and os.environ.get("MATCHADB_FRESH_BUILD") != "1":
    raise SystemExit("build_all2: no published map at " + PUB_DIR + " (the add gate and id-keeping need it). Set MATCHADB_FRESH_BUILD=1 only for a first-ever build.")
for _f in _glob.glob(os.path.join(PUB_DIR, "*.json")):
    try:
        for _x in json.load(open(_f, encoding="utf-8")):
            _PUBIDS.add(_x["id"])
            if _x.get("url") and not _x.get("via"): _PUBURL[_x["id"]] = _x["url"]
    except Exception: pass
# ids that already have a row whose own website shows matcha: the fallback below is only for venues that would otherwise have no evidence at all
_HAS_EV = set()
# CARRIED VENUES (2026-12-13): a listed café whose record the place data stops supplying is not thereby closed. Its published record is kept here
# and stays on the map while its own website still shows matcha. Removals (ledger, manual decisions, removed_geo, chain rules) apply as usual.
_CARRIED_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "carried_venues.json")
_CARRIED = json.load(open(_CARRIED_FILE, encoding="utf-8")) if os.path.exists(_CARRIED_FILE) else {}
for _r in rows:
    if _r[10]:
        _rr0 = res.get(host_of(_r[10]))
        if _rr0 and _rr0.get("status") == "ok" and _rr0.get("matcha"): _HAS_EV.add(_r[0].replace("-", "")[:10])
for (id_, name, cat, cc, address, city, state, zip_, lat, lng, website, phone, conf, wd, nm) in rows:
    website = SITE_OVERRIDES.get(id_, website)
    if cat == "internet_cafe": continue
    if lat is None or lng is None: continue
    if cc == "US" and not state: continue
    if cc == "US" and re.match(r"(?i)US-[A-Z]{2}$", state.strip()): state = state.strip()[3:]      # place data refreshed 2026-11-29 writes regions as "US-CA": without this every state file splits in two (LESSONS 2026-11-30)
    if cc in HKTW: stats["hktw_not_allowlisted"] += 1; continue      # Hong Kong & Taiwan: allowlist region, only outlets from a brand's own store list (2026-12-01)
    if cc in SEA: stats["sea_not_allowlisted"] += 1; continue      # Southeast Asia is an allowlist region: only reviewed leads are listed, never raw place rows (LESSONS 2026-11-30)
    if region_of(cc) is None: continue
    if conf is not None and conf < 0.3 and id_.replace("-", "")[:10] not in _PUBIDS and id_.replace("-", "")[:10] not in _CARRIED: continue
    name = clean(name)
    if not name: continue
    # a street address written in Japanese / Korean / Chinese script outside Japan and Korea = the place data put the wrong country on it
    if cc not in ("JP", "KR") and (CJK_ADDR.search(clean(address)) or (cc == "AU" and CJK_ADDR.search(clean(city) + clean(state)))):
        stats["wrong_country"] += 1; continue
    h = host_of(website) if website else None
    _sel = bool(h) and h in SELECT_HOSTS                            # owner-chosen "select chain": exempt from the chain filters below, still needs matcha evidence
    if wd and brand_count[wd] >= 15 and not _sel: continue          # big chains are handled separately
    if h and host_rows[h] >= 25 and not _sel: continue              # one site shared by 25+ places = a chain
    if h and not _sel and (h in CHAIN_HOSTS or _chain_key(name, city) in NAME_CHAINS): stats['name_chain'] += 1; continue   # same name at 25+ outlets with few websites = a chain
    if not_a_cafe(name, cat, h): stats['not_a_cafe'] += 1; continue      # shops, agencies, studios and convenience chains that are not cafes
    r = res.get(h) if h else None
    if not (r and r.get("status") == "ok" and r.get("matcha")):
        # The place source dropped or changed this venue's website (2026-11-29 refresh: 335 listed cafés would have lost their own-menu evidence
        # and left the map for that reason alone). A listed café keeps the website it was verified on while that site still shows matcha.
        _pu = _PUBURL.get(id_.replace("-", "")[:10]) if id_.replace("-", "")[:10] not in _HAS_EV else None
        _ph = host_of(_pu) if _pu else None
        _pr = res.get(_ph) if _ph else None
        if _pr and _pr.get("status") == "ok" and _pr.get("matcha") and host_rows[_ph] < 25 and _ph not in CHAIN_HOSTS:
            h, r, website = _ph, _pr, _pu; stats["kept the website it was verified on"] += 1
    ev = evidence(r) if r and r.get("status") == "ok" and r.get("matcha") else []
    via = None
    if not ev:
        # matcha in the business's own name is enough
        if nm and NAME_FOCUS.search(name) and cat in NAME_CATS and not (r and r.get("status") == "robots"): via = "name"
        else: continue
    focus = bool(NAME_FOCUS.search(name)) or any(e["st"] >= 2 and e["n"] >= 12 for e in ev)
    us = cc == "US"
    cafes.append({
        "id": id_.replace("-", "")[:10], "name": name, "cat": cat, "cc": cc,
        "address": clean(address), "city": clean(city), "state": (re.sub(r"[^A-Za-z]", "", clean(state)).upper() if len(re.sub(r"[^A-Za-z]", "", clean(state))) == 2 else clean(state)) if us else "", "zip": clean(zip_)[:5] if us else clean(zip_)[:12],
        "lat": round(lat, 5), "lng": round(lng, 5),
        "url": (None if (via and h and AGG_HOST.search(h)) else (website.split("?")[0] if website else None)), "phone": clean(phone) or None,
        "focus": focus, "ev": [{**e, "s": [x for x in e["s"] if "MatchaDBBot" not in x and "matchadb.com" not in x.lower()][: (3 if i == 0 else 1)]} for i, e in enumerate(ev[:2])],
        "menu": next((e["u"] for e in ev if e["k"] == "menu"), None),
        "platform": (r or {}).get("platform"), "pdf": (r or {}).get("pdf"), "checked": (r or {}).get("at") or "2026-11-06", "conf": round(conf or 0, 2), "shared": 0,
        **({"via": via} if via else {}),
    })
    stats["name" if via else "site"] += 1

if os.path.exists(LEADS_FILE):
    leads = json.load(open(LEADS_FILE, encoding="utf-8"))
    for _l in leads:  # a lead with no ZIP/phone must show blank, never the text "null"
        for _k in ("zip", "address", "city", "state"):
            if _l.get(_k) is None: _l[_k] = ""
    # Leads the OpenStreetMap pass found by itself (via "osm") have had no person look at them, so they get the same chain test as place
    # rows: a single outlet of a chain is never listed on its own (owner rule: a brand is listed with every location or none).
    # Hand-reviewed leads and the owner's select chains are untouched. 2026-12-03: Paris Baguette and Sunright Tea Studio outlets arrived this way.
    _osm_chain = [_l for _l in leads if _l.get("via") == "osm" and host_of(_l.get("url")) not in SELECT_HOSTS
                  and (host_of(_l.get("url")) in CHAIN_HOSTS or _chain_key(_l["name"], _l.get("city")) in NAME_CHAINS)]
    if _osm_chain:
        _drop = {_l["id"] for _l in _osm_chain}
        leads = [_l for _l in leads if _l["id"] not in _drop]
    print("OpenStreetMap leads dropped as chain outlets:", len(_osm_chain), [(_l["name"], _l.get("city")) for _l in _osm_chain][:20])
    cafes.extend(leads)
    stats["leads"] = len(leads)

_SRC_IDS = {r[0].replace("-", "")[:10] for r in rows}
_have = {c["id"] for c in cafes} | {l["id"] for l in leads} if os.path.exists(LEADS_FILE) else {c["id"] for c in cafes}
for _f in _glob.glob(os.path.join(PUB_DIR, "*.json")):
    for _x in json.load(open(_f, encoding="utf-8")):
        if _x["id"] not in _SRC_IDS and _x["id"] not in _have and not _x.get("via"): _CARRIED[_x["id"]] = _x
json.dump(_CARRIED, open(_CARRIED_FILE, "w", encoding="utf-8"), ensure_ascii=False, sort_keys=True, separators=(",", ":"))
for _i, _x in _CARRIED.items():
    if _i in _SRC_IDS or _i in _have or not _x.get("url"): continue
    _h = host_of(_x["url"])
    _r = res.get(_h)
    if not (_r and _r.get("status") == "ok" and _r.get("matcha")): continue
    if _h not in SELECT_HOSTS and (host_rows[_h] >= 25 or _h in CHAIN_HOSTS or _chain_key(_x["name"], _x.get("city")) in NAME_CHAINS): continue
    if not_a_cafe(_x["name"], _x.get("cat"), _h): continue
    _ev = evidence(_r)
    if not _ev: continue
    cafes.append({**{k: v for k, v in _x.items() if k != "shared"}, "shared": 0, "checked": _r.get("at") or _x.get("checked"),
                  "ev": [{**e, "s": [q for q in e["s"] if "MatchaDBBot" not in q and "matchadb.com" not in q.lower()][: (3 if n == 0 else 1)]} for n, e in enumerate(_ev[:2])],
                  "menu": next((e["u"] for e in _ev if e["k"] == "menu"), None)})
    stats["carried: source dropped the record"] += 1

# A lead is a venue we added on purpose (its own site / the brand's location page). A venue the audit rejected must not shadow it in the
# near-duplicate check below (same name within ~165 m is dropped as a duplicate; the rejected one is removed later, so both vanished: La La Land West 3rd St).
_LEADIDS = {l["id"] for l in leads}
_HERE0 = os.path.dirname(os.path.abspath(__file__))
_REJ0 = {i for i, v in (json.load(open(os.path.join(_HERE0, "audit_ledger.json"), encoding="utf-8")).get("decisions", {}) if os.path.exists(os.path.join(_HERE0, "audit_ledger.json")) else {}).items() if v.get("d") == "REMOVE"}

# a website shared by several places can be a wrong link in the place data (e.g. a London café listing Merit Coffee's site).
# When one site clearly belongs to a group of places that carry its name, drop the ones that do not: other country, or a different name.
GENERIC = {"coffee", "cafe", "caf", "co", "tea", "roasters", "roastery", "roasting", "the", "and", "company", "bar", "shop", "house", "kitchen", "bakery", "local"}
def _label(h): return re.sub(r"[^a-z0-9]", "", h.lower().replace("www.", "").rsplit(".", 1)[0]) if h else ""
def _core_label(lbl):
    for g in sorted(GENERIC, key=len, reverse=True):
        if len(lbl) - len(g) >= 4: lbl = lbl.replace(g, "")
    return lbl
def _matches(c, lbl):
    core = _core_label(lbl)
    nm = norm_name(c["name"])
    return bool(core) and (core in nm or any(len(t) >= 4 and t in lbl for t in re.findall(r"[a-z0-9]+", c["name"].lower()) if t not in GENERIC))
def norm_name(s): return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKD", s.lower()).encode("ascii", "ignore").decode())
_hg = {}
for c in cafes:
    if c.get("via") or not c["url"]: continue
    hh = host_of(c["url"])
    if hh and not AGG_HOST.search(hh): _hg.setdefault(hh, []).append(c)
_drop = set()
for hh, cs in _hg.items():
    if len(cs) < 3: continue
    lbl = _label(hh)
    modal = Counter(c["cc"] for c in cs).most_common(1)[0][0]
    core = [c for c in cs if _matches(c, lbl)]
    for c in cs:
        if c in core or len(core) < 3: continue
        latin = all(ord(ch) < 0x250 for ch in c["name"])
        on_core = any(abs(o["lat"] - c["lat"]) < 0.00008 and abs(o["lng"] - c["lng"]) < 0.00008 for o in core)
        if (latin and c["cc"] != modal) or on_core: _drop.add(c["id"])
if _drop:
    print("dropped by shared-site check:", len(_drop))
    cafes = [c for c in cafes if c["id"] not in _drop]

# near-duplicates: same name within ~150 m
# Hand-reviewed removals (2026-11-11, Romania audit): clinics, gas stations, equipment/tea wholesalers, venues whose only matcha mention is a whisk, a blog post, an ingredient or a
# clothing colour, and a name-only listing that nothing on the web confirms.
DROP_IDS = {"e954a130b5", "ec78dcf276", "fsq4e5aac6", "d0672fc10f", "da0d167240", "ea2070aacc", "e9aebff31e", "16f2713516", "90d942707d", "9b938ab915", "fsq60f95cb", "fsq5856a4b", "fsq5decb16", "a1ad906ac1", "fsq5f0fee6", "b2d640b355", "ae24767709", "fsq57f0d49", "fsq4e00995", "db322ea80f", "89fd16c765", "37ee2cb22d", "9a169454ea", "3df1f02497", "f2293958a4", "0cb79a48c2", "1336dd1b90", "fsq4e90c1d", "95741c9c15"}
cafes = [c for c in cafes if c["id"] not in DROP_IDS]
def norm(s): return re.sub(r'[\W_]+', '', s.lower())
cafes.sort(key=lambda c: -c["conf"])
kept, seen, seen2, seen3, _twins = [], {}, {}, {}, []
_MEM0_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "member_cafes.json")
_MEM0 = set(json.load(open(_MEM0_FILE))) if os.path.exists(_MEM0_FILE) else set()   # a café members rated or saved is never the twin that gets dropped
for c in cafes:
    key = norm(c["name"]) or c["id"]
    def _near(o):
        wide = c.get("via") or o.get("via")          # a name-only listing (e.g. Foursquare) can be ~1 km off the same café's other record
        # two hand-verified leads with different street numbers are different branches of one brand, however near (La La Land The Grove vs West 3rd St)
        if wide and c["id"] in _LEADIDS and o["id"] in _LEADIDS and c.get("address") and o.get("address"):
            _na, _no = re.findall(r"\d+", c["address"]), re.findall(r"\d+", o["address"])
            if _na and _no and _na[0] != _no[0]: wide = False
        return abs(o["lat"] - c["lat"]) < (0.012 if wide else 0.0015) and abs(o["lng"] - c["lng"]) < (0.016 if wide else 0.002)
    # An outlet added from a brand's own store list (lead with "chain") replaces a never-listed source record of the same shop. Before, the
    # source record won this check and was then held back by the add gate or dropped as a chain, so the shop was on the map under neither id
    # (2026-12-01: Matcha Cafe Maiko New York / Philadelphia / Tysons / Richmond, nana's green tea Bellevue). A listed or member-rated record stays.
    if c.get("chain"):
        _k2 = norm(re.sub(r"[(（].*?[)）]|\s[-–]\s.*$", "", c["name"]))
        for _o in [o for o in seen.get(key, []) if _near(o)] + [o for o in seen2.get(_k2, []) if abs(o["lat"] - c["lat"]) < 0.0011 and abs(o["lng"] - c["lng"]) < 0.0015]:
            if _o["id"] in _LEADIDS or _o["id"] in _PUBIDS or _o["id"] in _MEM0 or _o not in kept: continue
            kept.remove(_o); stats["source record replaced by brand-list outlet"] += 1
            for _d in (seen, seen2):
                for _v in _d.values():
                    if _o in _v: _v.remove(_o)
            for _k3 in [k for k, v in seen3.items() if v is _o]: del seen3[_k3]
    if any(_near(o) for o in seen.get(key, []) if not (c["id"] in _LEADIDS and o["id"] in _REJ0)): continue
    # the same venue from two sources, one name carrying a bracketed reading or branch: "カフェヒンメル" / "カフェヒンメル (Cafe Himmel)",
    # "Eat Sprout - Annapolis" / "Eat Sprout (Annapolis)". Same bare name within ~120 m is one café (pin audit 2026-11-30: 10 such twins).
    key2 = norm(re.sub(r"[(（].*?[)）]|\s[-–]\s.*$", "", c["name"])) or key
    _tw = next((o for o in seen2.get(key2, []) if abs(o["lat"] - c["lat"]) < 0.0011 and abs(o["lng"] - c["lng"]) < 0.0015 and not (c["id"] in _LEADIDS and (o["id"] in _LEADIDS or o["id"] in _REJ0))), None) if len(key2) >= 4 else None   # a rejected record must not shadow a lead here either (2026-12-01: 5 chain outlets added from the brand's own list vanished with the rejected record)
    if _tw is not None and c["id"] not in _MEM0:
        stats["bracket-name twin within 120 m"] += 1; _twins.append((c["cc"], c["name"], _tw["name"], c.get("address"), _tw.get("address"))); continue
    # the same name at the same street address in the same town, however far apart the two pins are: one café listed twice, one pin wrong
    # (pin audit 2026-11-30: 77 such pairs, pins up to 1,100 km apart). The higher-confidence record stays; a member-rated one is never dropped.
    _a3 = re.sub(r"\b(suite|ste|unit|apt|#)\s*[\w-]+", "", (c.get("address") or "").lower())
    _a3 = norm(re.sub(r"\b(street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|highway|hwy|north|south|east|west|n|s|e|w)\b\.?", "", _a3))
    key3 = (c["cc"], norm(c.get("city") or ""), key2, _a3) if len(key2) >= 4 and len(_a3) >= 5 and re.search(r"\d", c.get("address") or "") else None
    if key3 and key3 in seen3 and c["id"] not in _MEM0 and not (c["id"] in _LEADIDS and (seen3[key3]["id"] in _LEADIDS or seen3[key3]["id"] in _REJ0)):
        stats["same name and street address, pins apart"] += 1; continue
    if key3: seen3.setdefault(key3, c)
    seen.setdefault(key, []).append(c)
    seen2.setdefault(key2, []).append(c)
    kept.append(c)
cafes = kept
print('bracket-name twins dropped:', len(_twins), json.dumps(_twins[:25], ensure_ascii=False))
import difflib
_CJK = re.compile(r"[぀-ヿ㐀-鿿가-힯]")
def _nn(x): return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKD", x.lower()).encode("ascii", "ignore").decode()) or re.sub(r"[\W_]+", "", x.lower())
def _same_place(a, b):
    """Two records on the same website at the same spot are one café when their names agree: one contains the other, are close in spelling,
    or are the same name written in different scripts (Japanese vs romaji). Two different venues that share a building and a site stay separate."""
    na, nb = _nn(a), _nn(b)
    if not na or not nb: return True
    if na in nb or nb in na: return True
    if bool(_CJK.search(a)) != bool(_CJK.search(b)): return True
    return difflib.SequenceMatcher(None, na, nb).ratio() >= 0.6

_hseen, _kept2, _hdrop = {}, [], []
for c in cafes:
    hh = host_of(c["url"]) if c.get("url") else None
    if hh and not AGG_HOST.search(hh) and not c.get("via"):
        _m = next((o for o in _hseen.get(hh, []) if abs(o["lat"] - c["lat"]) < 0.001 and abs(o["lng"] - c["lng"]) < 0.0013 and _same_place(o["name"], c["name"])), None)
        if _m is not None:
            _hdrop.append((c["cc"], c["name"], _m["name"], hh)); continue
        _hseen.setdefault(hh, []).append(c)
    _kept2.append(c)
cafes = _kept2
print('same-site-same-spot duplicates dropped:', len(_hdrop))
import random as _r; _r.seed(5)
for _x in _r.sample(_hdrop, min(25, len(_hdrop))): print('   DUP', _x)

by_host = {}
# A social or link page is one café's own page, not one shared website: count it by account, not by "instagram.com" (2026-12-10, Leche Coffee).
def _site_key(u):
    h = host_of(u)
    if h in ("instagram.com", "facebook.com", "m.facebook.com", "tiktok.com", "linktr.ee"):
        return h + "/" + urlparse(u if "//" in u else "http://" + u).path.strip("/").split("/")[0].lower()
    return h
for c in cafes: by_host.setdefault(_site_key(c["url"]) if c["url"] else c["id"], []).append(c)
for cs in by_host.values():
    for c in cs: c["shared"] = len(cs)

ids = [c["id"] for c in cafes]
dups = [i for i, n in Counter(ids).items() if n > 1]
if dups:
    # extremely unlikely: drop later duplicates rather than break the site's id rule
    seen_ids, uniq = set(), []
    for c in cafes:
        if c["id"] in seen_ids: continue
        seen_ids.add(c["id"]); uniq.append(c)
    cafes = uniq
    print("dropped duplicate ids:", len(dups))

for c in cafes: c["_key"] = c["state"] if c["cc"] == "US" else CC3[c["cc"]]
# Audit ledger (audit_ledger.json): every venue a reviewer decided REMOVE stays off the map for good, whichever source re-supplies it.
# Venues with no decision yet are written to unaudited_ids.json; the weekly task must review them before they are trusted.
# Hand decisions (manual_decisions.json) are merged into the ledger first, so a removal made by hand can never come back.
import sys as _ls_sys
_ls_sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ledger_sync as _ls
_ls.sync()
_LEDGER_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "audit_ledger.json")
_LEDGER = json.load(open(_LEDGER_FILE, encoding="utf-8")).get("decisions", {}) if os.path.exists(_LEDGER_FILE) else {}
_before = len(cafes)
EV_BAD_HOSTS = {"altafoodcraft.com", "bigcatcoffees.com", "localcraft.app", "menupages.com", "joinoko.com", "bizsite.link", "seedsheets.com", "emmidesserts.com", "ircagroup.com", "liquidline.co.uk", "inspiration-thes.com", "thecateredaffair.com", "marriott.com"}   # evidence that is a directory/blog/supplier/hotel-group page, never the venue's own menu
def _evhost(c):
    u = (c.get("ev") or [{}])[0].get("u", ""); h = urlparse(u).netloc.lower().replace("www.", ""); return h
_MEMBER_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "member_cafes.json")
_MEMBER = set(json.load(open(_MEMBER_FILE))) if os.path.exists(_MEMBER_FILE) else set()  # cafés members rated/commented/favorited: never removed by an audit
cafes = [c for c in cafes if (c["id"] in _MEMBER or _LEDGER.get(c["id"], {}).get("d") != "REMOVE") and not (not c.get("via") and any(_evhost(c) == x or _evhost(c).endswith("." + x) for x in EV_BAD_HOSTS))]
print("audit ledger removed", _before - len(cafes), "venues")
# A removal follows the venue, not its id (removed_geo.json, written by removed_geo.py). Place sources re-issue ids: the 2026-11-29 place refresh
# brought 131 audited removals back under new ids. A venue the ledger has never seen, with the same bare name within 150 m of a removed venue,
# is that venue. Not applied to duplicate removals (the twin that stayed has the same name and spot), hand-verified leads, owner pages,
# owner-selected chains or cafés members rated.
try: _RGEO = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "removed_geo.json"), encoding="utf-8"))
except Exception: _RGEO = {}
_rgrid = collections.defaultdict(list)
for _i, (_n, _la, _lo, _cc, _why) in _RGEO.items():
    if len(_n) >= 4 and not re.search(r"duplicate|second copy|same venue", _why, re.I): _rgrid[(round(_la, 2), round(_lo, 2))].append((_n, _la, _lo, _i, _why))
def _bare0(n): return re.sub(r"[\W_]+", "", "".join(ch for ch in unicodedata.normalize("NFKD", re.sub(r"[(（].*?[)）]", "", n or "")) if not unicodedata.combining(ch)).lower())
def _removed_before(c):
    if c["id"] in _LEDGER or c["id"] in _MEMBER or c["id"] in _LEADIDS or c.get("via") == "owner": return None
    _h = host_of(c["url"]) if c.get("url") else ""
    if _h and _h.lower() in SELECT_HOSTS: return None
    k = _bare0(c["name"])
    if len(k) < 4: return None
    for dx in (-0.01, 0, 0.01):
        for dy in (-0.01, 0, 0.01):
            for n, la, lo, i, why in _rgrid.get((round(c["lat"] + dx, 2), round(c["lng"] + dy, 2)), ()):
                if n == k and abs(la - c["lat"]) < 0.00135 and abs(lo - c["lng"]) < 0.0019: return (i, why)
    return None
_ret = [(c, _removed_before(c)) for c in cafes]
_retids = {c["id"] for c, r in _ret if r}
print("removed venues returning under a new id, dropped:", len(_retids), json.dumps([(c["name"], c.get("city"), r[0], r[1][:60]) for c, r in _ret if r][:15], ensure_ascii=False))
cafes = [c for c in cafes if c["id"] not in _retids]
json.dump(sorted(c["id"] for c in cafes if c["id"] not in _LEDGER), open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "unaudited_ids.json"), "w"))
# Restaurant rule (owner, 2026-11-12): a restaurant/bar is listed only if it serves matcha TEA or LATTES (drinks), not just matcha-flavoured food, desserts or cocktails.
# Venues already judged are in restaurant_ok.json (pass) or the ledger (removed); a restaurant not yet judged needs drink evidence in its own matcha snippets.
import importlib.util as _iu
_spec = _iu.spec_from_file_location("restaurant_rule", os.path.join(os.path.dirname(os.path.abspath(__file__)), "restaurant_rule.py"))
_rr = _iu.module_from_spec(_spec); _spec.loader.exec_module(_rr)
_ROK = set(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "restaurant_ok.json")))) if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), "restaurant_ok.json")) else set()
def _rest_ok(c):
    if not _rr.RESTAURANT(c.get("cat")) or c.get("focus") or c.get("via") or c["id"] in _ROK: return True
    return any(_rr.drink_ctx(x) for e in (c.get("ev") or []) for x in (e.get("s") or []))
_b4 = len(cafes)
cafes = [c for c in cafes if _rest_ok(c)]
print("restaurant rule removed", _b4 - len(cafes), "venues")
# A listed café keeps its id when its place source re-issues one (2026-11-29 refresh: 470 listed cafés would have changed id, breaking their
# page address, their ratings and their audit record). A café on the published map that is missing from this build, with a not-yet-published
# venue of the same name within 150 m, is that venue: it takes the published id back.
def _idkeep():
    _pub_dir = PUB_DIR
    pub = {}
    for _f in _glob.glob(os.path.join(_pub_dir, "*.json")):
        try:
            for x in json.load(open(_f, encoding="utf-8")): pub[x["id"]] = x
        except Exception: pass
    if not pub: return 0
    have = {c["id"] for c in cafes}
    grid = collections.defaultdict(list)
    for c in cafes:
        if c["id"] not in pub: grid[(round(c["lat"], 2), round(c["lng"], 2))].append(c)
    n = 0
    for i, o in pub.items():
        if i in have or _LEDGER.get(i, {}).get("d") == "REMOVE": continue
        k = _bare0(o["name"])
        if len(k) < 4: continue
        hit = None
        for dx in (-0.01, 0, 0.01):
            for dy in (-0.01, 0, 0.01):
                for c in grid.get((round(o["lat"] + dx, 2), round(o["lng"] + dy, 2)), ()):
                    kc = _bare0(c["name"])
                    if c.get("_kept_id") or abs(c["lat"] - o["lat"]) >= 0.00135 or abs(c["lng"] - o["lng"]) >= 0.0019: continue
                    if kc == k or (len(k) >= 5 and len(kc) >= 5 and (k in kc or kc in k)): hit = c
        if hit is not None and hit["id"] not in _LEADIDS:
            hit["_kept_id"] = True; hit["id"] = i; have.add(i); n += 1
    for c in cafes: c.pop("_kept_id", None)
    return n
print("listed cafés that kept their id through a source id change:", _idkeep())
# ADD GATE (owner standard 2026-11-18: "only add venues we can see serve matcha"). A venue that has never been on the published map and has no
# audit decision is added only when its own site shows a matcha DRINK (add_gate.classify == definitive-drink). Everything else waits in
# held_new_venues.json: nothing is removed, and a held venue is added by itself as soon as a later read of its site shows a drink.
# Hand-reviewed leads (name / reported / owner / audit), member-rated cafés and already-listed cafés are not gated.
import add_gate as _AG
def _gate():
    _pub_dir = PUB_DIR
    pub = set()
    for _f in _glob.glob(os.path.join(_pub_dir, "*.json")):
        try: pub |= {x["id"] for x in json.load(open(_f, encoding="utf-8"))}
        except Exception: pass
    if len(pub) < 1000: return cafes, []            # no published map to compare with (fresh checkout): do not gate
    keep, held = [], []
    for c in cafes:
        # Leads the OpenStreetMap pass found by itself (via "osm") are machine finds, not hand-reviewed, so they meet the same standard as any
        # other new venue (2026-12-03: a clothing shop with a "matcha green" sweater and two tea retailers arrived as osm leads).
        _hand = (c.get("via") and c.get("via") != "osm") or (c["id"] in _LEADIDS and c.get("via") != "osm")
        if c["id"] in pub or c["id"] in _LEDGER or _hand or c["id"] in _MEMBER: keep.append(c); continue
        _sn = [x for e in (c.get("ev") or []) for x in (e.get("s") or [])]
        t, q = _AG.classify(_sn)
        if _AG.may_add(_sn): keep.append(c)          # a made matcha drink, no shop wording or shop-sized price around it
        else: held.append({"id": c["id"], "name": c["name"], "cc": c["cc"], "city": c.get("city"), "tier": t, "url": c.get("url"), "ev": (c.get("ev") or [{}])[0].get("u"), "quote": (q or "")[:200]})
    return keep, held
cafes, _held = _gate()
json.dump(_held, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "held_new_venues.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print("add gate: new venues held for lack of a matcha drink on their own site:", len(_held), dict(collections.Counter(h["tier"] for h in _held)))
# Auto-generated directory pages (directory_hosts.py, 2026-12-13) are neither a website nor evidence. A venue with nothing else behind it
# is dropped unless matcha is in its name, a member rated or saved it, or it is an owner's or a matcha specialist's listing.
from directory_hosts import is_directory as _isdir, borrowed_page as _borrowed
def _no_directory(c):
    ev = c.get("ev") or []
    bad = lambda e: _isdir(e.get("u")) or _borrowed(c["name"], e.get("u"))
    if not (_isdir(c.get("url")) or any(bad(e) for e in ev)): return True
    c["ev"] = [e for e in ev if not bad(e)]
    if _isdir(c.get("url")): c["url"] = None
    if _isdir(c.get("menu")): c["menu"] = None
    return bool(c["ev"] or c.get("focus") or c["id"] in _MEMBER or re.search("matcha|抹茶|말차", c["name"], re.I))
_b4d = len(cafes)
cafes = [c for c in cafes if _no_directory(c)]
print("directory-only venues removed:", _b4d - len(cafes))
# Confirmed chain brands (chain_brands.json): 25+ outlets, dropped whichever source supplies them, so a chain removed once cannot return outlet by outlet.
# Kept: brands the owner selected (select_chains.json hosts), owner-claimed leads, and any café a member rated or saved.
try: _CB = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "chain_brands.json"), encoding="utf-8"))["brands"]
except Exception: _CB = []
def _cb_bare(n): return re.sub(r"[\W_]+", "", "".join(ch for ch in unicodedata.normalize("NFKD", re.sub(r"[(（].*?[)）]|\s[-–|]\s.*$", "", n or "")) if not unicodedata.combining(ch)).lower())
def _cb_hit(c):
    k = _cb_bare(c["name"])
    if not any(k in b.get("eq", []) or any(k.startswith(p) for p in b.get("pre", [])) for b in _CB): return False
    if c.get("via") == "owner" or c["id"] in _MEMBER: return False
    h = host_of(c["url"]) if c.get("url") else ""
    return not (h and h.lower() in SELECT_HOSTS)
_n0 = len(cafes); cafes = [c for c in cafes if not _cb_hit(c)]
print("confirmed chain brands dropped:", _n0 - len(cafes))
# One town, one name, one city page (city_hygiene.py; LESSONS 2026-11-30). Runs before corrections so a verified correction always wins.
import sys as _sys0
_sys0.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import city_hygiene as _ch
print("city names:", dict(_ch.apply(cafes)))
# Verified corrections (corrections.json, keyed by the venue's output id): renames, new website/phone/address confirmed by us. They survive every rebuild.
_CORR_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "corrections.json")
_CORR = json.load(open(_CORR_FILE, encoding="utf-8")).get("corrections", {}) if os.path.exists(_CORR_FILE) else {}
for c in cafes:
    for k, v in (_CORR.get(c["id"], {}).get("set") or {}).items():
        if k in ("name", "url", "phone", "address", "city", "zip", "lat", "lng", "focus", "menu", "platform", "ev", "checked"): c[k] = v
# Menu or page text read on the venue's own site by verify_weak.py (verified_evidence.json, keyed by output id). It only ever replaces WEAK evidence
# (name-only, a report, or a menu item in embedded data), never a stronger read, and it clears the "name-only"/"reported" tag the weak evidence carried.
_VE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "verified_evidence.json")
_VE = json.load(open(_VE_FILE, encoding="utf-8")) if os.path.exists(_VE_FILE) else {}
for c in cafes:
    _v = _VE.get(c["id"])
    if not _v or max([e.get("st", 0) for e in c.get("ev") or []] or [-1]) > 1: continue
    c["ev"] = _v["ev"]; c["menu"] = _v.get("menu") or c.get("menu"); c["platform"] = c.get("platform") or _v.get("platform"); c["checked"] = _v["checked"]
    if c.get("via") in ("name", "reported"): c.pop("via", None)
    stats["weak evidence replaced by a verified read"] += 1
# "Order online" must be an ordering page: gift-card, rewards and sign-up links found on a site are dropped (LESSONS 2026-11-30). A missing link beats a wrong one.
_NOT_ORDER = re.compile(r"(?i)gift-?cards?|rewards|sign-?up|loyalty")
for c in cafes:
    if c.get("platform") and _NOT_ORDER.search(c["platform"].split("?")[0]): c["platform"] = None; stats["order link was not an ordering page"] += 1
# Vienna spelling: one city name, and no ALL-CAPS addresses or branch names from place data.
for c in cafes:
    if c.get("cc") == "AT" and 48.11 <= c["lat"] <= 48.33 and 16.18 <= c["lng"] <= 16.58:
        if str(c.get("city", "")).strip().lower() in ("wien", "vienna", ""): c["city"] = "Wien"
        if len(c.get("address") or "") > 4 and c["address"].replace("ß", "").isupper(): c["address"] = c["address"].title()
# Phone numbers we must not publish (blocked by their holder, fake, or shared by unrelated businesses). Runs last so no source can bring one back.
import sys as _sys
_sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import phone_hygiene as _ph
print("phones blanked:", _ph.apply(cafes))
cafes.sort(key=lambda c: (c["_key"], c["city"], c["name"]))
if os.path.isdir(OUT_DIR): shutil.rmtree(OUT_DIR)
os.makedirs(OUT_DIR)
os.makedirs(SLIM_DIR, exist_ok=True)
files = {}
for c in cafes:
    k = c.pop("_key")
    files.setdefault(k, []).append(c)
for k, cs in files.items():
    json.dump(cs, open(os.path.join(OUT_DIR, f"{k}.json"), "w", encoding="utf8"), separators=(",", ":"), ensure_ascii=False)
slims = {}
for c in cafes:
    slims.setdefault(region_of(c["cc"]), []).append([c["id"], c["name"], c["address"], c["city"], c["state"], c["zip"], c["lat"], c["lng"], 2 if c.get("via") == "name" else (3 if c.get("via") == "reported" else (4 if c.get("via") == "owner" else (1 if c["focus"] else 0))), c["cc"]])
for reg in ("us", "ca", "eu", "jp", "kr", "au", "nz", "sea", "hktw"):
    json.dump(slims.get(reg, []), open(os.path.join(SLIM_DIR, f"cafes-slim-{reg}.json"), "w", encoding="utf8"), separators=(",", ":"), ensure_ascii=False)

print(stats); print(f"hosts crawled {crawled}; cafés with matcha on their own site: {len(cafes)} (matcha-focused {sum(c['focus'] for c in cafes)})")
print("by region", {k: len(v) for k, v in slims.items()})
print("by country", Counter(c["cc"] for c in cafes).most_common(14))
print("evidence strength", Counter(max((e["st"] for e in c["ev"]), default=0) for c in cafes))
print("files", len(files), "full KB", sum(os.path.getsize(os.path.join(OUT_DIR, f)) for f in os.listdir(OUT_DIR)) // 1024,
      "slim KB", {k: os.path.getsize(os.path.join(SLIM_DIR, f"cafes-slim-{k}.json")) // 1024 for k in ("us", "ca", "eu", "jp", "kr", "au", "nz", "sea", "hktw")})
