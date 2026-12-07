"""Fill public.business_contacts: which sign-in addresses prove someone belongs to a business (see supabase/claim_auto_approve.sql).

  python scripts/sync_business_contacts.py            # report only (writes C:/temp/business_contacts.json)
  python scripts/sync_business_contacts.py apply      # replace the 'auto' rows in the database (manual rows are never touched)
  python scripts/sync_business_contacts.py allow cafe|wholesale <id or slug> <email>   # approve one specific address by hand

Rules (deliberately narrow: anything not proven here waits for a person in /admin):
  * website domain: the business's own website domain, never a shared mail provider or a platform (Facebook, Wix, Linktree, delivery apps...);
    for cafés the site must also be where our matcha evidence came from, the domain must resemble the café's name, and at most 3 listings
    of the same name may share it (chains are approved by a person).
  * cafés: also an address the café SHOWS on its own website (a Gmail is fine), under the same site rules. Pages are read once and the
    result (hashes only) is remembered in ~/.matchadb-contacts, so a run only reads new or month-old sites:
        python scripts/sync_business_contacts.py cafe-emails [minutes]     # read more sites, resumable
  * wholesalers: also the exact addresses shown on their own site (stored as hashes), and the domain of such an address when it resembles the
    company's name (RIKYU Matcha publishes @teamfriends.co.jp, its operator FRIENDS CORP.).
Needs SUPABASE_SECRET_KEY in .env.local (never printed). Honest user agent, robots.txt honoured, 1.5 s between requests to one site."""
import concurrent.futures as cf, glob, hashlib, json, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts/cafes/weekly"))
import robots_rules
from bs4 import BeautifulSoup, Comment

sys.stdout.reconfigure(encoding="utf-8")
UA = "MatchaDB-contact-check/1.0 (+https://www.matchadb.com)"
FREE = re.compile(r"^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|mac|aol|proton|protonmail|gmx|mail|naver|daum|hanmail|qq|163|126|yandex|web|zoho|t-online|orange|wanadoo|free|laposte|libero|comcast|verizon|att|btinternet|sky|docomo|ezweb|softbank|seznam|wp|o2|onet)\.")
PLATFORM = {"facebook", "fb", "instagram", "tiktok", "twitter", "x", "youtube", "linktr", "linktree", "beacons", "bio", "lnk", "linkin", "campsite", "taplink", "solo", "msha", "stan", "carrd",
            "wix", "wixsite", "squarespace", "weebly", "wordpress", "blogspot", "godaddysites", "square", "squareup", "myshopify", "shopify", "google", "business", "toasttab", "toast", "clover",
            "order", "doordash", "ubereats", "grubhub", "yelp", "tripadvisor", "opentable", "wolt", "deliveroo", "foodora", "lieferando", "jimdo", "jimdofree", "jimdosite", "webnode", "canva",
            "github", "netlify", "vercel", "webflow", "framer", "ueniweb", "eatbu", "mystrikingly", "strikingly", "naver", "kakao", "tabelog", "hotpepper", "gnavi", "amazon", "ebay", "etsy",
            "alibaba", "rakuten", "sentry", "example", "domain", "yoursite", "email", "marriott", "hilton", "hyatt", "accor", "ihg", "mailchimp", "squarespace-mail", "ameblo", "amebaownd",
            "thebase", "base", "stores", "peatix", "line", "site", "page", "shop", "store", "menu", "pos", "chownow", "slice", "spoton", "popmenu", "owner", "flipdish", "sumup"}
GENERIC = {"cafe", "coffee", "matcha", "tea", "teas", "the", "house", "shop", "store", "bakery", "bar", "kitchen", "roasters", "roastery", "japan", "japanese", "green", "company", "corp", "inc",
           "ltd", "llc", "gmbh", "and", "co", "trading", "international", "global", "foods", "food", "organic", "premium", "wholesale", "supply", "tokyo", "kyoto", "uji", "boba", "bubble", "milk"}

def registrable(host):
    p = host.lower().strip(".").split(".")
    if len(p) >= 3 and len(p[-1]) == 2 and p[-2] in ("co", "com", "org", "net", "or", "ne", "ac", "gov", "edu"):
        return ".".join(p[-3:])
    return ".".join(p[-2:])

def host_of(u):
    try:
        return (urllib.parse.urlsplit(u if "//" in u else "http://" + u).hostname or "").removeprefix("www.")
    except ValueError:
        return ""

def usable(domain):
    return bool(domain) and "." in domain and not FREE.match(domain) and not (set(domain.split(".")[:-1]) - {"co", "com", "or", "ne"}) & PLATFORM

def words(s):
    t = unicodedata.normalize("NFKD", s.replace("ß", "ss")).encode("ascii", "ignore").decode().lower()
    return [w for w in re.split(r"[^a-z0-9]+", t) if len(w) >= 4 and w not in GENERIC]

def resembles(domain, *names):
    label = domain.split(".")[0].replace("-", "")
    return any(w in label for n in names for w in words(n or ""))

digest = lambda mail: hashlib.sha256(mail.strip().lower().encode()).hexdigest()

# ------------------------------------------------------------------ cafés
def cafe_rows():
    by_domain = {}
    for f in glob.glob(str(ROOT / "data/cafes/*.json")):
        for c in json.load(open(f, encoding="utf-8")):
            d = registrable(host_of(c.get("url") or "")) if c.get("url") else ""
            if usable(d): by_domain.setdefault(d, []).append(c)
    rows = []
    for d, cs in by_domain.items():
        stems = {" ".join(words(re.sub(r"\(.*?\)", "", c["name"]))[:1]) for c in cs}
        if len(cs) > 3 or len(stems) != 1: continue
        for c in cs:
            if not resembles(d, re.sub(r"\(.*?\)", "", c["name"])): continue
            if not any(registrable(host_of(e.get("u", ""))) == d for e in c.get("ev") or []): continue
            rows.append({"kind": "cafe_owner", "key": c["id"], "type": "domain", "value": d, "source": "auto"})
    return rows

# ------------------------------------------------------------------ the addresses cafés show on their own sites
CACHE = Path.home() / ".matchadb-contacts" / "cafe_emails.json"      # domain -> {"at": day, "h": [hashes]}; kept off the repository

def load_cache():
    try: return json.loads(CACHE.read_text(encoding="utf-8"))
    except (OSError, ValueError): return {}

def save_cache(c):
    CACHE.parent.mkdir(exist_ok=True)
    tmp = CACHE.with_suffix(".tmp")
    tmp.write_text(json.dumps(c, separators=(",", ":")), encoding="utf-8")
    tmp.replace(CACHE)

def own_sites():
    """domain -> (a page on it, the café ids): sites that are clearly that café's own."""
    by_domain = {}
    for f in glob.glob(str(ROOT / "data/cafes/*.json")):
        for c in json.load(open(f, encoding="utf-8")):
            d = registrable(host_of(c.get("url") or "")) if c.get("url") else ""
            if usable(d): by_domain.setdefault(d, []).append(c)
    out = {}
    for d, cs in by_domain.items():
        names = [re.sub(r"\(.*?\)", "", c["name"]) for c in cs]
        if len(cs) > 3 or len({" ".join(words(n)[:1]) for n in names}) != 1 or not resembles(d, *names): continue
        u = cs[0]["url"]
        out[d] = (u if "//" in u else "https://" + u, [c["id"] for c in cs])
    return out

def cafe_site(domain, url):
    """Hashes of the addresses a visitor sees on the café's home and contact pages: a shared-provider address, or one at its own domain."""
    rules, mails, seen = {}, set(), set()
    o = urllib.parse.urlsplit(url)
    queue = [f"{o.scheme}://{o.netloc}/", url]
    while queue and len(seen) < 3:
        u = queue.pop(0)
        if u in seen: continue
        seen.add(u)
        page = get(u, rules)
        if not page: continue
        found, links = shown_emails(page)
        mails |= found
        for href, label in links:
            full = urllib.parse.urljoin(u, href).split("#")[0]
            if registrable(host_of(full)) == domain and re.search(r"contact|about|kontakt|contacto|お問|問い合わせ", urllib.parse.unquote(full) + " " + label, re.I): queue.append(full)
    keep = [m for m in mails if not NEVER.match(m) and (FREE.match(m.split("@")[1]) or registrable(m.split("@")[1]) == domain)]
    return [digest(m) for m in sorted(keep)[:5]] if len(keep) <= 5 else []        # a page full of addresses is a directory, not one café

def read_cafe_sites(minutes):
    sites, cache = own_sites(), load_cache()
    old = time.strftime("%Y-%m-%d", time.gmtime(time.time() - 30 * 86400))
    todo = [d for d in sites if d not in cache or cache[d]["at"] < old]
    stop, today, n = time.time() + minutes * 60, time.strftime("%Y-%m-%d", time.gmtime()), 0
    with cf.ThreadPoolExecutor(24) as pool:
        for i in range(0, len(todo), 96):
            if time.time() > stop: break
            batch = todo[i:i + 96]
            futures = {pool.submit(cafe_site, d, sites[d][0]): d for d in batch}
            for f in cf.as_completed(futures):
                try: hashes = f.result()
                except Exception: hashes = []
                cache[futures[f]] = {"at": today, "h": hashes}
                n += 1
            save_cache(cache)
    print(f"café sites: {len(sites):,} | read now: {n:,} | still to read: {len(todo) - n:,} | showing an address: {sum(1 for d in sites if cache.get(d, {}).get('h')):,}")

def cafe_email_rows():
    sites, cache = own_sites(), load_cache()
    seen = {}
    for v in cache.values():
        for h in v["h"]: seen[h] = seen.get(h, 0) + 1
    # one address on 3 or more unrelated sites is a template's or a web designer's, never an owner's
    return [{"kind": "cafe_owner", "key": k, "type": "email", "value": h, "source": "auto"}
            for d, (_, ids) in sites.items() for h in cache.get(d, {}).get("h", []) if seen[h] < 3 for k in ids]

# ------------------------------------------------------------------ wholesalers
_last = {}
def get(url, rules):
    o = urllib.parse.urlsplit(url)
    origin = f"{o.scheme}://{o.netloc}"
    if origin not in rules: rules[origin] = robots_rules.load(origin, UA)
    if not robots_rules.allowed(rules[origin], url): return None
    time.sleep(max(0, 1.5 - (time.time() - _last.get(origin, 0))))
    _last[origin] = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=20) as r:
            return r.read(1500000).decode(r.headers.get_content_charset() or "utf-8", "replace") if "html" in r.headers.get("Content-Type", "html") else None
    except Exception:
        return None

MAIL = re.compile(r"[a-z0-9][a-z0-9._%+\-]{0,60}@[a-z0-9\-]+(?:\.[a-z0-9\-]+)+", re.I)
def shown_emails(page):
    """Addresses a visitor can see or tap (never ones hidden in page code)."""
    soup = BeautifulSoup(page, "html.parser")
    for t in soup(["script", "style", "noscript", "template", "head", "svg", "iframe"]): t.decompose()
    for c in soup.find_all(string=lambda s: isinstance(s, Comment)): c.extract()
    for t in [t for t in soup.find_all(True) if t.has_attr("hidden") or re.search(r"display\s*:\s*none|visibility\s*:\s*hidden", str(t.get("style", "")), re.I)]:
        if not t.decomposed: t.decompose()
    found = set(MAIL.findall(soup.get_text(" ")))
    for a in soup.find_all("a", href=True):
        if str(a["href"]).lower().startswith("mailto:"): found |= set(MAIL.findall(urllib.parse.unquote(str(a["href"])[7:].split("?")[0])))
    links = [(str(a["href"]), a.get_text(" ", strip=True)) for a in soup.find_all("a", href=True)]
    return {m.lower().rstrip(".") for m in found if not re.search(r"\.(png|jpe?g|gif|webp|svg)$", m, re.I)}, links

def supplier(s):
    rows, rules, mails, read = [], {}, set(), 0
    site = registrable(host_of(s["website"]))
    if usable(site): rows.append(("domain", site))
    queue, seen = [s["website"], s.get("url")], set()
    while queue and len(seen) < 6:
        u = queue.pop(0)
        if not u or u in seen: continue
        seen.add(u)
        page = get(u, rules)
        if not page: continue
        read += 1
        found, links = shown_emails(page)
        mails |= found
        for href, label in links:
            full = urllib.parse.urljoin(u, href).split("#")[0]
            if registrable(host_of(full)) == site and re.search(r"contact|wholesale|inquir|enquir|trade|b2b|お問|問い合わせ|卸", urllib.parse.unquote(full) + " " + label, re.I): queue.append(full)
    company = re.findall(r"\(([^)]*)\)", s.get("hq") or "")
    own = []          # addresses that are the business's own, for the request email (see trade_address)
    for m in mails:
        d = registrable(m.split("@")[1])
        if set(d.split(".")[:-1]) & PLATFORM: continue                        # a platform's own address, not the business's
        if usable(d) and d != site and not resembles(d, s["name"], *company): continue   # somebody else's company (web designer, agency)
        rows.append(("email", digest(m)))
        own.append(m)
        if usable(d): rows.append(("domain", d))
    out = [{"kind": "wholesaler", "key": s["slug"], "type": t, "value": v, "source": "auto"} for t, v in dict.fromkeys(rows)]
    # a site only partly read today must not cost it addresses found earlier
    return out, read == len(seen), trade_address(own)

# The one address a café's request is announced to: the most trade-like of the addresses the wholesaler shows on its own site.
# Personal-looking mailboxes are passed over when a role address exists; "no-reply" and privacy/legal/press mailboxes are never used.
NEVER = re.compile(r"^(no-?reply|do-?not-?reply|privacy|legal|dpo|gdpr|abuse|press|media|pr|careers?|jobs|hr|recruit\w*|billing|invoices?|accounts?|webmaster|postmaster)@")
ROLES = ["wholesale", "b2b", "trade", "bulk", "sales", "business", "partner", "order", "info", "hello", "contact", "enquir", "inquir", "support", "office", "mail", "shop", "team"]
def trade_address(mails):
    ok = sorted(m for m in set(mails) if not NEVER.match(m) and len(m) <= 120)
    if not ok: return None
    def rank(m):
        local = m.split("@")[0]
        return next((i for i, w in enumerate(ROLES) if w in local), len(ROLES))
    return min(ok, key=lambda m: (rank(m), len(m), m))

# ------------------------------------------------------------------ database
def env():
    out = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1); out[k.strip()] = v.strip().strip('"').strip("'")
    return out

def api(method, path, body=None, prefer=None):
    e = env(); key = e["SUPABASE_SECRET_KEY"]
    h = {"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"}
    if prefer: h["Prefer"] = prefer
    base = e.get("NEXT_PUBLIC_SUPABASE_URL", "https://gropvtwigbddfikcujhz.supabase.co")
    with urllib.request.urlopen(urllib.request.Request(f"{base}/rest/v1/{path}", data=None if body is None else json.dumps(body).encode(), headers=h, method=method), timeout=120) as r:
        return r.read()

def main():
    if sys.argv[1:2] == ["allow"]:
        kind, key, mail = sys.argv[2:5]
        api("POST", "business_contacts", [{"kind": "cafe_owner" if kind == "cafe" else "wholesaler", "key": key, "type": "email", "value": digest(mail), "source": "manual"}],
            "resolution=merge-duplicates,return=minimal")
        print("that address is now approved automatically for", key); return
    if sys.argv[1:2] == ["contact"]:          # contact <wholesale slug> <email>: the address requests are announced to, set by hand
        slug, mail = sys.argv[2:4]
        api("POST", "supplier_contact_emails?on_conflict=slug", [{"slug": slug, "email": mail.strip().lower(), "source": "manual"}], "resolution=merge-duplicates,return=minimal")
        print("requests for", slug, "are now announced to that address"); return
    if sys.argv[1:2] == ["cafe-emails"]:
        read_cafe_sites(float(sys.argv[2]) if len(sys.argv) > 2 else 9); return
    if "apply" in sys.argv: read_cafe_sites(15)          # new cafés since the last run
    cafes = cafe_rows() + cafe_email_rows()
    suppliers = json.load(open(ROOT / "data/suppliers.json", encoding="utf-8"))
    with cf.ThreadPoolExecutor(6) as pool:
        results = list(pool.map(supplier, suppliers))
    wholesale = [r for rows, _, _ in results for r in rows]
    complete = [s["slug"] for s, (_, ok, _) in zip(suppliers, results) if ok]
    trade = [{"slug": s["slug"], "email": m, "source": "auto"} for s, (_, _, m) in zip(suppliers, results) if m]
    rows = cafes + wholesale
    json.dump(rows, open("C:/temp/business_contacts.json", "w", encoding="utf-8"))
    print(f"cafés with a provable domain: {len({r['key'] for r in cafes}):,} | wholesalers: {len({r['key'] for r in wholesale})} of {len(suppliers)} "
          f"({sum(r['type'] == 'domain' for r in wholesale)} domains, {sum(r['type'] == 'email' for r in wholesale)} published addresses) | "
          f"wholesalers with a trade address for request emails: {len(trade)}")
    if "apply" in sys.argv:
        # cafés are worked out from our own files, so they are replaced whole; a wholesaler is replaced only if all its pages were read
        api("DELETE", "business_contacts?source=eq.auto&kind=eq.cafe_owner", prefer="return=minimal")
        if complete: api("DELETE", f"business_contacts?source=eq.auto&kind=eq.wholesaler&key=in.({','.join(complete)})", prefer="return=minimal")
        for i in range(0, len(rows), 2000):
            api("POST", "business_contacts?on_conflict=kind,key,type,value", rows[i:i + 2000], "resolution=ignore-duplicates,return=minimal")
        print(f"database updated: {len(rows):,} rows")
        try:    # hand-set addresses are never replaced; the stop-emails switch and its link stay as they are
            manual = {r["slug"] for r in json.loads(api("GET", "supplier_contact_emails?select=slug&source=eq.manual"))}
            send = [r for r in trade if r["slug"] not in manual]
            if send: api("POST", "supplier_contact_emails?on_conflict=slug", send, "resolution=merge-duplicates,return=minimal")
            print(f"trade addresses stored: {len(send)}")
        except urllib.error.HTTPError as e:
            print("trade addresses not stored (run supabase/supplier_requests.sql first):", e.code)

if __name__ == "__main__":
    main()
