"""Second look at HELD cafés (2026-12-05). The owner's one-by-one review showed "unsure" cafés that serve matcha on a menu the crawler
never read: behind a "View Menu"/"Order" button, in a PDF, or posted as a picture. This follows those links and SORTS only; it changes no data.

  python -X utf8 menu_pass.py crawl [seconds]   resumable; one line per website in C:/temp/menupass/sites.jsonl
  python -X utf8 menu_pass.py report            sorts venues into buckets, writes C:/temp/menupass/report.json and render_in.json

Honest user agent, robots.txt honoured (robots_rules), a 401/403/429 stops that website. Visible page text only, never page code.
"""
import concurrent.futures as cf, collections, glob, html.parser, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import add_gate, robots_rules

sys.stdout.reconfigure(encoding="utf-8")
OUT = "C:/temp/menupass/"; os.makedirs(OUT, exist_ok=True)
UA = "Mozilla/5.0 (compatible; MatchaDBBot/1.0; +https://www.matchadb.com)"
TIERS = {"mention", "nav-only", "retail-only", "food-only", "none"}
ORDER = re.compile(r"(square\.site|squareup\.com|dripos\.com|toasttab\.com|clover\.com|chownow\.com|order\.online|spoton\.com|gotab\.io|joe\.coffee|olo\.com|square\.online|menufy\.com|slicelife\.com|popmenu\.com)", re.I)
MENUISH = re.compile(r"menu|drink|beverage|order|carte|karte|speisekarte|getr(?:ä|ae)nk|bebida|boisson|メニュー|메뉴", re.I)
NOTMENU = re.compile(r"gift|cart\b|account|login|cater|wholesale|privacy|terms|\bjob|career|blog|news|event", re.I)
IMG = re.compile(r"\.(?:png|jpe?g|webp)(?:\?|$)", re.I)


def listed():
    return {c["id"]: c for f in glob.glob(ROOT + "/data/cafes/*.json") for c in json.load(io.open(f, encoding="utf-8")) if isinstance(c, dict)}


def host(u):
    return re.sub(r"^www\.", "", urllib.parse.urlsplit(u if "//" in u else "http://" + u).netloc.lower())


def venues():
    held = json.load(io.open(HERE + "/held_new_venues.json", encoding="utf-8"))
    L = listed()
    done = set(json.load(io.open(HERE + "/manual_decisions.json", encoding="utf-8"))) | set(json.load(io.open(HERE + "/audit_ledger.json", encoding="utf-8"))["decisions"])
    here = {(host(c["url"]), (c.get("city") or "").lower()) for c in L.values() if c.get("url")}
    return [h for h in held if h.get("tier") in TIERS and h.get("url") and h["id"] not in L and h["id"] not in done
            and (host(h["url"]), (h.get("city") or "").lower()) not in here]


class Page(html.parser.HTMLParser):
    SKIP = {"script", "style", "noscript", "template", "svg", "head"}
    VOID = {"br", "img", "input", "meta", "link", "hr", "source", "area", "base", "col", "embed", "wbr", "track", "param"}

    def __init__(self):
        super().__init__(); self.text = []; self.links = []; self.images = []; self.stack = []; self.a = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "img":
            src = a.get("src") or a.get("data-src") or ""
            if MENUISH.search(src + " " + (a.get("alt") or "")): self.images.append(src)
        if tag in ("a", "iframe"):
            href = a.get("href") or a.get("src")
            if href:
                self.links.append([href, a.get("aria-label") or a.get("title") or ""])
                if tag == "a": self.a = self.links[-1]
        if tag not in self.VOID:
            hidden = tag in self.SKIP or "hidden" in a or re.search(r"display\s*:\s*none", a.get("style") or "")
            self.stack.append((tag, bool(hidden)))

    def handle_endtag(self, tag):
        if tag == "a": self.a = None
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]; break

    def handle_data(self, d):
        if any(h for t, h in self.stack if t != "head") or not d.strip(): return
        self.text.append(d.strip())
        if self.a is not None: self.a[1] += " " + d.strip()


class Stop(Exception):
    pass


def fetch(url, rules):
    o = urllib.parse.urlsplit(url)
    origin = o.scheme + "://" + o.netloc
    if origin not in rules: rules[origin] = robots_rules.load(origin, UA, timeout=8)
    if not robots_rules.allowed(rules[origin], url): return None
    safe = urllib.parse.quote(url, safe=":/?&=%#+,;@!$'()*[]~-._")
    try:
        with urllib.request.urlopen(urllib.request.Request(safe, headers={"User-Agent": UA}), timeout=12) as r:
            return r.geturl(), (r.headers.get("Content-Type") or "").lower(), r.read(6_000_000), r.headers.get_content_charset()
    except urllib.error.HTTPError as e:
        if e.code in (401, 403, 429): raise Stop(str(e.code))
        return None
    except Exception:
        return None


def pdf_text(raw):
    import logging, pypdf
    logging.getLogger("pypdf").setLevel(logging.CRITICAL)
    try:
        return " ".join((p.extract_text() or "") for p in pypdf.PdfReader(io.BytesIO(raw)).pages[:12])
    except Exception:
        return ""


def snippets(t):
    return [t[max(0, m.start() - 90): m.end() + 110] for m in list(add_gate.MATCHA.finditer(t))[:12]]


def site(item):
    h, urls, cities = item
    rec = {"host": h, "pages": [], "order": [], "images": [], "pdf_unread": [], "cities": [], "status": "ok"}
    rules, seen, queue, text_all = {}, set(), list(dict.fromkeys(urls)), []
    start = time.time()
    try:
        while queue and len(seen) < 8 and time.time() - start < 60:
            url = queue.pop(0)
            if url in seen: continue
            seen.add(url)
            got = fetch(url, rules)
            if not got: continue
            final, ctype, raw, charset = got
            if "pdf" in ctype or raw[:4] == b"%PDF":
                text = re.sub(r"\s+", " ", pdf_text(raw))
                if len(text) < 40: rec["pdf_unread"].append(final)
            elif "html" in ctype or not ctype:
                p = Page()
                try: p.feed(raw.decode(charset or "utf-8", "replace"))
                except Exception: pass
                text = re.sub(r"\s+", " ", " ".join(p.text))
                for href, label in p.links:
                    try: u = urllib.parse.urljoin(final, href.strip()).split("#")[0]
                    except ValueError: continue
                    if not u.startswith("http"): continue
                    words = label + " " + urllib.parse.urlsplit(u).path
                    if ORDER.search(host(u)): rec["order"].append(u)
                    elif IMG.search(u):
                        if MENUISH.search(words): rec["images"].append(u)
                    elif urllib.parse.urlsplit(u).path.lower().endswith(".pdf"):
                        if not NOTMENU.search(words) or MENUISH.search(words): queue.insert(0, u)
                    elif host(u) == host(final) and MENUISH.search(words) and not NOTMENU.search(words): queue.append(u)
                for src in p.images:
                    try: rec["images"].append(urllib.parse.urljoin(final, src))
                    except ValueError: pass
                if ORDER.search(host(final)): rec["order"].append(final)
            else:
                continue
            low = text.lower()
            rec["cities"] += [c for c in cities if c and c.lower() in low]
            s = snippets(text)
            rec["pages"].append({"u": final, "chars": len(text), "s": s})
    except Stop as e:
        rec["status"] = "blocked " + str(e)
    except Exception as e:
        rec["status"] = "error " + type(e).__name__
    if not rec["pages"] and rec["status"] == "ok": rec["status"] = "unreadable"
    for k in ("order", "images", "pdf_unread", "cities"): rec[k] = list(dict.fromkeys(rec[k]))[:6]
    return rec


def done_hosts():
    p = OUT + "sites.jsonl"
    if not os.path.exists(p): return {}
    out = {}
    for l in io.open(p, encoding="utf-8"):
        try: r = json.loads(l); out[r["host"]] = r
        except Exception: pass
    return out


def work():
    by = collections.defaultdict(lambda: ([], set()))
    for v in venues():
        urls, cities = by[host(v["url"])]
        urls += [u for u in (v["url"], v.get("ev")) if u and u.startswith("http")]
        cities.add(v.get("city") or "")
    return [(h, u, sorted(c)) for h, (u, c) in by.items() if u]


def crawl(budget):
    todo = [w for w in work() if w[0] not in done_hosts()]
    total = len(work()); end = time.time() + budget; n = 0
    pool = cf.ThreadPoolExecutor(12)
    with io.open(OUT + "sites.jsonl", "a", encoding="utf-8") as f:
        running = set()
        while todo or running:
            while todo and len(running) < 12 and time.time() < end:
                running.add(pool.submit(site, todo.pop()))
            if not running: break
            finished, running = cf.wait(running, return_when=cf.FIRST_COMPLETED)
            for x in finished:
                f.write(json.dumps(x.result(), ensure_ascii=False) + "\n"); f.flush(); n += 1
    print(f"this run {n}; done {len(done_hosts())}/{total}")


def report():
    S = done_hosts(); V = venues(); B = collections.defaultdict(list); render = {}
    for v in V:
        r = S.get(host(v["url"]))
        if not r: B["not crawled"].append(v); continue
        if r["status"].startswith("blocked"): B["site refused us"].append(v); continue
        hit = next(((p["u"], s) for p in r["pages"] for s in p["s"] if add_gate.may_add([s])), None)
        notserved = any(add_gate.NOT_SERVED.search(s) for p in r["pages"] for s in p["s"])
        row = dict(v, found=hit and hit[0], line=hit and hit[1].strip(), order=r["order"], images=r["images"], pdf_unread=r["pdf_unread"])
        if notserved: B["says no matcha"].append(row)
        elif hit: B["drink found" if v.get("city") in r["cities"] else "drink found, city not on site"].append(row)
        elif r["order"]:
            B["ordering page to render"].append(row); render[host(v["url"])] = {"host": host(v["url"]), "url": r["order"][0], "site": v["url"]}
        elif r["images"] or r["pdf_unread"]: B["picture menu"].append(row)
        elif r["status"] != "ok": B["site unreadable"].append(row)
        else: B["no drink seen"].append(row)
    json.dump(B, io.open(OUT + "report.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    json.dump(list(render.values()), io.open(OUT + "render_in.json", "w", encoding="utf-8"), ensure_ascii=False)
    print("venues", len(V), {k: len(x) for k, x in sorted(B.items(), key=lambda kv: -len(kv[1]))}, "render sites", len(render))


if __name__ == "__main__":
    if sys.argv[1] == "crawl": crawl(float(sys.argv[2]) if len(sys.argv) > 2 else 520)
    else: report()
