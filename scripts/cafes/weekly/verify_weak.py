"""Read the café's own website, slowly and completely, for every listing whose evidence of matcha is weak.

Weak = no menu or page text on file (a name-only listing), or only a menu item buried in embedded data (st 0 or 1).
For each site: the home page, then every menu / drink / food / order / tea page it links to (up to PAGES), one request at a time
per site, GAP seconds apart. Honest user agent, robots.txt honoured (robots_rules, never urllib.robotparser), certificate checks on,
a refusal (401/403/429/503) is recorded and never retried or worked around, social-media pages are not read.

Output: C:/temp/weakverify/results.jsonl, one line per site, resumable (a site already in the file is skipped).
Result lines are in the crawler's format (host, url, status, hits[{url,kind,visible,count,snippets}]) plus:
  ids (the listings sharing the site), notice (closed / parked wording), text_len, platform, js_shell (needs a rendered read).

usage: python -I -X utf8 verify_weak.py [--workers 16] [--limit N] [--gap 2.5]
"""
import argparse, concurrent.futures as cf, glob, html, json, os, re, sys, threading, time, urllib.error, urllib.parse, urllib.request, gzip, zlib

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
sys.path.insert(0, "C:/temp/cafes/progress")
import robots_rules
from progress import Task

OUT_DIR = "C:/temp/weakverify"
OUT = OUT_DIR + "/results.jsonl"
UA = "MatchaDB-cafe-check/1.0 (+https://www.matchadb.com)"
PAGES = 8
M_RE = re.compile(r"\bmatchas?\b|\bmaccha\b|抹茶|まっちゃ|マッチャ|말차", re.I)
CLOSED = re.compile(r"permanently closed|we (have|'ve) (now )?closed (our doors|permanently)|ceased trading|has closed|閉店いたしました|閉店しました|閉店のお知らせ|dauerhaft geschlossen|définitivement fermé|cerrado permanentemente", re.I)
PARKED = re.compile(r"domain (is )?(for sale|parked)|buy this domain|this domain may be for sale|account suspended", re.I)
MENU_LINK = re.compile(r"menu|drink|beverage|food|order|tea\b|teas\b|matcha|latte|coffee|bakery|shop|store|sweets|dessert|special|seasonal|carte|karte|getr[aä]nke|boisson|bebida|men[uú]|メニュー|ドリンク|お品書|商品|喫茶|메뉴|음료|飲|饮|菜单|菜單", re.I)
MENU_PATH = re.compile(r"menu|drink|beverage|carte|karte|getr|boisson|bebida|メニュー|ドリンク|お品書|메뉴|음료|菜单|菜單|food|order", re.I)
SKIP_PATH = re.compile(r"/(cart|account|login|register|checkout|wp-admin|wp-json|feed|privacy|terms|policies|careers|jobs|press|gift-?cards?)(/|$)|add-to-cart|\.(jpe?g|png|gif|webp|svg|ico|css|js|woff2?|ttf|mp4|mov|zip|xml|json)(\?|$)", re.I)
SOCIAL = ("facebook.com", "instagram.com", "linktr.ee", "linktree.com", "tiktok.com", "twitter.com", "x.com", "yelp.com", "tripadvisor", "google.com", "goo.gl", "maps.app", "line.me", "lit.link", "beacons.ai", "youtube.com", "foursquare.com")
PLATFORMS = ("toasttab.com", "square.site", "chownow.com", "order.online", "clover.com", "olo.com", "squareup.com", "ordering.app", "bentobox.com", "popmenu.com", "menufy.com", "slicelife.com")
lock = threading.Lock()


def rows():
    out = []
    for p in sorted(glob.glob(REPO + "/data/cafes/*.json")):
        d = json.load(open(p, encoding="utf-8"))
        out += d if isinstance(d, list) else d.get("cafes") or d.get("places") or []
    return out


def best_st(r):
    return max([e.get("st", 0) for e in r.get("ev") or []] or [-1])


def host_of(u):
    h = urllib.parse.urlsplit(u if "://" in u else "http://" + u).netloc.lower()
    return re.sub(r"^www\.", "", h)


def fetch(url, rcache, refused, gap, last):
    u = urllib.parse.urlsplit(url)
    origin = f"{u.scheme}://{u.netloc}"
    if u.netloc in refused:
        return "refused", "", url
    if origin not in rcache:
        rcache[origin] = robots_rules.load(origin, UA, 12)
    if not robots_rules.allowed(rcache[origin], url):
        return "robots", "", url
    wait = last[0] + gap - time.time()
    if wait > 0:
        time.sleep(wait)
    safe = urllib.parse.quote(url, safe=":/?&=%#+,;@!$'()*[]~-._")
    try:
        req = urllib.request.Request(safe, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml", "Accept-Encoding": "gzip, deflate"})
        with urllib.request.urlopen(req, timeout=20) as r:
            last[0] = time.time()
            ct = r.headers.get("Content-Type", "text/html")
            final = r.geturl()
            if "html" not in ct and "text" not in ct:
                return "not_html", "", final
            raw = r.read(2_000_000)
            if r.headers.get("Content-Encoding") == "gzip":
                raw = gzip.decompress(raw)
            elif r.headers.get("Content-Encoding") == "deflate":
                raw = zlib.decompress(raw)
            enc = r.headers.get_content_charset()
    except urllib.error.HTTPError as e:
        last[0] = time.time()
        if e.code in (401, 403, 429, 503):
            refused.add(u.netloc)
            return "refused", "", url
        return "missing", "", url
    except Exception as e:
        last[0] = time.time()
        return ("no_such_site" if "getaddrinfo" in str(e) else "error"), "", url
    if not enc:
        m = re.search(rb'charset=["\']?([\w-]+)', raw[:4000])
        enc = m.group(1).decode() if m else "utf-8"
    try:
        return "ok", raw.decode(enc, "replace"), final
    except LookupError:
        return "ok", raw.decode("utf-8", "replace"), final


def visible(h):
    h = re.sub(r"<(script|style|noscript)\b.*?</\1>", " ", h, flags=re.S | re.I)
    h = re.sub(r"<[^>]+>", " ", h)
    return re.sub(r"\s+", " ", html.unescape(h)).strip()


def snippets(txt, n=6):
    out, last = [], -999
    for m in M_RE.finditer(txt):
        if m.start() - last < 120:
            continue
        last = m.start()
        out.append(txt[max(0, m.start() - 70): m.end() + 100].strip())
        if len(out) >= n:
            break
    return out


def read_site(host, url, ids, gap):
    rcache, refused, last = {}, set(), [0.0]
    res = {"host": host, "url": url, "at": time.strftime("%Y-%m-%d"), "v": 4, "via": "weakverify", "ids": ids, "hits": [], "pages": 0}
    st, h, final = fetch(url, rcache, refused, gap, last)
    if st != "ok" and url.startswith("http://"):
        st, h, final = fetch("https://" + url[7:], rcache, refused, gap, last)
    if st != "ok":
        res["status"] = st
        return res
    res["status"] = "ok"
    res["final"] = final
    seen = {final.rstrip("/")}
    queue = []
    texts = {}

    def take(u, html_):
        res["pages"] += 1
        t = visible(html_)
        texts[u] = t
        sn = snippets(t)
        if sn:
            path = urllib.parse.urlsplit(u).path
            kind = "menu" if MENU_PATH.search(urllib.parse.unquote(path)) else ("home" if path in ("", "/") else "other")
            res["hits"].append({"url": u, "kind": kind, "visible": True, "count": len(M_RE.findall(t)), "snippets": sn})
        for l in re.findall(r'href=["\']([^"\'#]+)', html_):
            if l.startswith(("mailto:", "tel:", "javascript:")):
                continue
            a = urllib.parse.urljoin(u, l)
            ah = urllib.parse.urlsplit(a)
            if ah.scheme not in ("http", "https"):
                continue
            if any(ah.netloc.endswith(p) or p in ah.netloc for p in PLATFORMS):
                res.setdefault("platform", a)
                continue
            if re.sub(r"^www\.", "", ah.netloc.lower()) != re.sub(r"^www\.", "", urllib.parse.urlsplit(final).netloc.lower()):
                continue
            if SKIP_PATH.search(ah.path) or a.rstrip("/") in seen:
                continue
            if MENU_LINK.search(urllib.parse.unquote(ah.path + " " + (ah.query or ""))):
                seen.add(a.rstrip("/"))
                queue.append(a)

    take(final, h)
    home_text = texts[final]
    res["notice"] = "closed" if CLOSED.search(home_text) else ("parked" if PARKED.search(home_text) else "")
    if not queue:
        for p in ("/menu", "/menus", "/drinks", "/menu/"):
            a = urllib.parse.urljoin(final, p)
            if a.rstrip("/") not in seen:
                queue.append(a)
                seen.add(a.rstrip("/"))
                if len(queue) >= 2:
                    break
    # menu-looking paths first, shorter first
    queue.sort(key=lambda a: (not MENU_PATH.search(urllib.parse.unquote(urllib.parse.urlsplit(a).path)), len(a)))
    for a in queue[: PAGES - 1]:
        st2, h2, f2 = fetch(a, rcache, refused, gap, last)
        if st2 == "ok":
            take(f2, h2)
            if not res["notice"]:
                tt = texts[f2]
                if CLOSED.search(tt[:3000]):
                    res["notice"] = "closed"
        elif st2 == "refused":
            res["refused_later"] = True
            break
    res["text_len"] = sum(len(t) for t in texts.values())
    res["matcha"] = bool(res["hits"])
    res["js_shell"] = (not res["hits"]) and (res["text_len"] < 2500 or bool(res.get("platform")))
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=16)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--gap", type=float, default=2.5)
    a = ap.parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)
    cafes = rows()
    city_n = {}
    for c in cafes:
        city_n[(c["cc"], c.get("city"))] = city_n.get((c["cc"], c.get("city")), 0) + 1
    weak = [c for c in cafes if best_st(c) <= 1 and c.get("url")]
    hosts = {}
    skipped_social = 0
    for c in weak:
        h = host_of(c["url"])
        if not h or any(s in h for s in SOCIAL):
            skipped_social += 1
            continue
        d = hosts.setdefault(h, {"url": c["url"], "ids": [], "score": 0})
        d["ids"].append(c["id"])
        d["score"] = max(d["score"], (1000 if c.get("focus") else 0) + city_n[(c["cc"], c.get("city"))])
    done = set()
    if os.path.exists(OUT):
        for l in open(OUT, encoding="utf-8"):
            try:
                done.add(json.loads(l)["host"])
            except Exception:
                pass
    todo = sorted((h for h in hosts if h not in done), key=lambda h: -hosts[h]["score"])
    if a.limit:
        todo = todo[: a.limit]
    print(f"weak listings with a site: {len(weak)} ({skipped_social} on social/map pages, not read); sites {len(hosts)}; done {len(done)}; to do {len(todo)}", flush=True)
    t = Task("weak-verify", "Reading the sites of cafés with weak matcha evidence", total=len(hosts), unit="sites", detail="own site only, one request at a time per site")
    t.update(done=len(done))
    n = len(done)
    stats = {}
    with cf.ThreadPoolExecutor(a.workers) as ex, open(OUT, "a", encoding="utf-8") as f:
        futs = {ex.submit(read_site, h, hosts[h]["url"], hosts[h]["ids"], a.gap): h for h in todo}
        for fu in cf.as_completed(futs):
            h = futs[fu]
            try:
                r = fu.result()
            except Exception as e:
                r = {"host": h, "url": hosts[h]["url"], "ids": hosts[h]["ids"], "status": "error", "err": str(e)[:120], "via": "weakverify", "at": time.strftime("%Y-%m-%d")}
            with lock:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
                f.flush()
            n += 1
            k = r["status"] + ("+matcha" if r.get("matcha") else "")
            stats[k] = stats.get(k, 0) + 1
            t.update(done=n, detail=", ".join(f"{k} {v}" for k, v in sorted(stats.items(), key=lambda x: -x[1])[:5]))
    t.finish(f"{n} sites read: {stats}")
    print(stats)


if __name__ == "__main__":
    main()
