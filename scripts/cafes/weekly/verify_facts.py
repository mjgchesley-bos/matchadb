"""OWNER RULE 2026-11-30: we publish a fact copied from a café's website (phone, opening hours, description, social link) only if the café shows it to
its customers, i.e. it is visible on its own site. Page code (settings, schema.org data, meta descriptions, scripts, comments, hidden elements) does not count.

Reads each listing's own site (home page plus contact / visit / hours / location pages), keeps what a visitor could see, and records which of the
listing's facts appear there. Writes data/verified-facts.json = {café id: {"h": [phone hashes], "o": hours shown, "x": description shown,
"s": [social networks linked], "d": date}}; the site shows only those. Polite: honest user agent, robots.txt honoured, 1.5 s between requests to one
site, 403/429 ends that site. Resumable.
usage: python verify_facts.py [--data DIR] [--workers 12] [--max-age 42] [--sample N]
"""
import argparse, collections, concurrent.futures as cf, datetime, glob, html, json, os, random, re, sys, threading, time, unicodedata
import urllib.error, urllib.parse, urllib.request, urllib.robotparser

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
sys.path.insert(0, "C:/temp/cafes/progress")
import phone_hygiene as H
from bs4 import BeautifulSoup, Comment

sys.stdout.reconfigure(encoding="utf-8")
UA = "MatchaDB-cafe-check/1.0 (+https://www.matchadb.com)"
OUT = f"{REPO}/data/verified-facts.json"
LOG = "C:/temp/cafes/facts_verify.jsonl"
MORE = re.compile(r"contact|about|visit|find|location|info|hours|horaire|öffnung|orari|horario|営業|kontakt|contatt|contacto|nous|acces|アクセス|店舗|お問|매장|오시는", re.I)
PHONE = re.compile(r"\+?\d[\d \u00a0().\-/‐–−ー]{5,20}\d")

_lock = threading.Lock()
_hosts = collections.defaultdict(threading.Lock)
_last, _robots, _pages = {}, {}, {}

def fetch(url):
    """HTML of a page, or None. Raises PermissionError when the site refuses us."""
    o = urllib.parse.urlparse(url)
    k = o.netloc.lower()
    with _hosts[k]:
        if url in _pages: return _pages[url]
        if k not in _robots:
            rp = urllib.robotparser.RobotFileParser()
            try:
                with urllib.request.urlopen(urllib.request.Request(f"{o.scheme}://{o.netloc}/robots.txt", headers={"User-Agent": UA}), timeout=15) as r:
                    rp.parse(r.read(200000).decode("utf-8", "replace").splitlines())
            except Exception:
                rp.parse([])
            _robots[k] = rp
        if not _robots[k].can_fetch(UA, url): raise PermissionError("robots")
        wait = 1.5 - (time.time() - _last.get(k, 0))
        if wait > 0: time.sleep(wait)
        _last[k] = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html"}), timeout=20) as r:
                if "html" not in r.headers.get("Content-Type", "html"): body = None
                else: body = r.read(1500000).decode(r.headers.get_content_charset() or "utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code in (403, 429): raise PermissionError(str(e.code))
            body = None
        if len(_pages) > 4000: _pages.clear()
        _pages[url] = body
        return body

def visible(page):
    """(numbers a visitor can see or tap, other links on the page, the visible text)"""
    soup = BeautifulSoup(page, "html.parser")
    for t in soup(["script", "style", "noscript", "template", "head", "svg", "iframe"]): t.decompose()
    for c in soup.find_all(string=lambda s: isinstance(s, Comment)): c.extract()
    hidden = [t for t in soup.find_all(True) if t.has_attr("hidden") or re.search(r"display\s*:\s*none|visibility\s*:\s*hidden", str(t.get("style", "")), re.I)]
    for t in hidden:
        if not t.decomposed: t.decompose()
    text = unicodedata.normalize("NFKC", soup.get_text(" "))
    nums = [re.sub(r"\D", "", m) for m in PHONE.findall(text)]
    links = []
    for a in soup.find_all("a", href=True):
        href = str(a["href"]).strip()
        if href.lower().startswith("tel:"): nums.append(re.sub(r"\D", "", urllib.parse.unquote(href)))
        else: links.append((href, a.get_text(" ", strip=True)))
    return [n for n in nums if len(n) >= 7], links, text

def squash(t):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", t).lower()).replace("a.m.", "am").replace("p.m.", "pm")

def time_forms(h, m):
    h12, half = h % 12 or 12, "am" if h % 24 < 12 else "pm"
    forms = {f"{h:02d}:{m:02d}", f"{h}:{m:02d}", f"{h12}:{m:02d}{half}", f"{h}h{m:02d}", f"{h:02d}h{m:02d}", f"{h}.{m:02d}", f"{h12}.{m:02d}{half}", f"{h}時{m:02d}分"}
    if m == 0: forms |= {f"{h12}{half}", f"{h}h", f"{h}時", f"{h}uhr"}
    return forms

def hours_shown(hours, text):
    """Every opening and closing time we hold must be readable on the site."""
    times = set()
    for line in hours:
        for h, m, half in re.findall(r"(?<!\d)(\d{1,2})[:.h](\d{2})\s*([ap]\.?m\.?)?", str(line), re.I) + [(h, "0", a) for h, a in re.findall(r"(?<![\d:.])(\d{1,2})\s*([ap]\.?m\.?)", str(line), re.I)]:
            h, m = int(h), int(m)
            if half: h = h % 12 + (12 if half.lower().startswith("p") else 0)
            if h <= 24 and m < 60: times.add((h, m))
    times.discard((0, 0))
    return bool(times) and all(any(f in text for f in time_forms(h, m)) for h, m in times)

def words(t):
    return re.sub(r"\W+", "", unicodedata.normalize("NFKC", t or "").lower())

def social_key(u):
    o = urllib.parse.urlparse(u)
    return o.netloc.lower().removeprefix("www.").removeprefix("m.") + "/" + o.path.strip("/").lower()

def check(c, phones, extra):
    """phones: the listing's candidate numbers. Returns the hashes of those the café shows on its own site."""
    base = c["url"] if re.match(r"https?://", c["url"]) else "http://" + c["url"]
    want = {p: re.sub(r"\D", "", p)[-8:] for p in phones}
    found, seen, queue = set(), set(), [base]
    status = "not shown"
    all_text, linked = "", set()
    hours, desc, social = extra.get("hours"), extra.get("desc"), extra.get("social") or {}
    ok_hours = ok_desc = False
    ok_social = set()
    while queue and len(seen) < 4 and (len(found) < len(want) or (hours and not ok_hours) or (desc and not ok_desc) or len(ok_social) < len(social)):
        u = queue.pop(0)
        if u in seen: continue
        seen.add(u)
        try: page = fetch(u)
        except PermissionError as e: status = f"refused ({e})"; break
        except Exception: page = None
        if not page:
            if len(seen) == 1: status = "unreadable"
            continue
        nums, links, text = visible(page)
        for p, k in want.items():
            if any(n.endswith(k) for n in nums): found.add(H.digest(p))
        all_text += " " + text
        linked |= {social_key(urllib.parse.urljoin(u, html.unescape(href))) for href, _ in links}
        if hours and not ok_hours: ok_hours = hours_shown(hours, squash(all_text))
        if desc and not ok_desc: ok_desc = len(words(desc)) >= 20 and words(desc)[:80] in words(all_text)
        ok_social = {k for k, v in social.items() if social_key(v) in linked}
        if len(seen) == 1:
            host = urllib.parse.urlparse(u).netloc.lower().removeprefix("www.")
            for href, label in links:
                full = urllib.parse.urljoin(u, html.unescape(href)).split("#")[0]
                if urllib.parse.urlparse(full).netloc.lower().removeprefix("www.") == host and (MORE.search(urllib.parse.unquote(full)) or MORE.search(label)):
                    if full not in queue: queue.append(full)
    out = {"id": c["id"], "h": sorted(found), "o": int(ok_hours), "x": int(ok_desc), "n": sorted(ok_social)}
    out["s"] = "shown" if (found or ok_hours or ok_desc or ok_social) else status
    return out

def save(results):
    keep = {}
    for r in results.values():
        e = {k: v for k, v in (("h", r.get("h")), ("o", r.get("o")), ("x", r.get("x")), ("s", r.get("n"))) if v}
        if e: keep[r["id"]] = {**e, "d": r["d"]}
    json.dump(keep, open(OUT, "w", encoding="utf-8"), separators=(",", ":"), sort_keys=True)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=f"{REPO}/data/cafes"); ap.add_argument("--workers", type=int, default=12); ap.add_argument("--max-age", type=int, default=42); ap.add_argument("--sample", type=int, default=0)
    a = ap.parse_args()
    extras = json.load(open(f"{REPO}/data/cafe-extras.json", encoding="utf-8"))
    results = {}
    if os.path.exists(LOG):
        for line in open(LOG, encoding="utf-8"):
            try: r = json.loads(line); results[r["id"]] = r
            except Exception: pass
    fresh = str(datetime.date.today() - datetime.timedelta(days=a.max_age))
    todo, ids = [], set()
    for f in glob.glob(f"{a.data}/*.json"):
        for c in json.load(open(f, encoding="utf-8")):
            ids.add(c["id"])
            extra = extras.get(c["id"], {})
            phones = [p for p in (c.get("phone"), extra.get("phone")) if p]
            if not c.get("url") or not (phones or extra.get("hours") or extra.get("desc") or extra.get("social")): continue
            old = results.get(c["id"])
            if old and old["d"] >= fresh and set(old.get("tried", [])) >= {H.digest(p) for p in phones}: continue
            todo.append((c, phones, extra))
    random.Random(1).shuffle(todo)                 # spread the load across many sites
    if a.sample: todo = todo[:a.sample]
    from progress import Task
    t = Task("verify-facts", "Checking phones, hours, descriptions and socials are shown on the café's own site", total=len(todo), unit="cafés")
    tally = collections.Counter()
    with cf.ThreadPoolExecutor(a.workers) as pool, open(LOG, "a", encoding="utf-8") as log:
        futs = {pool.submit(check, c, p, e): (c, p) for c, p, e in todo}
        for n, fu in enumerate(cf.as_completed(futs), 1):
            c, phones = futs[fu]
            try: r = fu.result()
            except Exception as e: r = {"id": c["id"], "h": [], "s": "error " + type(e).__name__}
            r["d"] = str(datetime.date.today()); r["tried"] = [H.digest(p) for p in phones]
            tally[r["s"].split(" (")[0]] += 1
            results[r["id"]] = r
            log.write(json.dumps(r) + "\n"); log.flush()
            t.update(done=n, detail=f"{tally['shown']:,} cafés with facts shown on their own site so far")
            if n % 500 == 0 and not a.sample: save({k: v for k, v in results.items() if k in ids})
    if not a.sample: save({k: v for k, v in results.items() if k in ids})
    t.finish(", ".join(f"{k}: {v:,}" for k, v in tally.most_common()))
    print(dict(tally))

if __name__ == "__main__":
    main()
