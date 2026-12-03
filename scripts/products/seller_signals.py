"""Seller signals for the product database: the rating a seller publishes on its own product page, and the date the seller listed the product.

Why: /browse sorts by "highest rated", "most reviewed" and "newest", and product cards show a star rating. MatchaDB does not hold
that data itself, so it is read from the seller's own product page (the page we already link to as the source):
  - rating + number of ratings: the page's schema.org structured data (aggregateRating), i.e. what the seller tells search engines
  - listing date: Shopify's public product record (<product url>.js, field published_at)

Rules: honest user agent, robots.txt respected through robots_rules (never urllib.robotparser), no retry past a 403/429,
one request per site every DELAY seconds, sites visited in turn. Resumable: run again and it continues.

Usage: python -X utf8 scripts/products/seller_signals.py [minutes] [--refresh]
Output: data/seller-signals.json  { "<product id>": {"r": 4.7, "n": 159, "d": "2025-10-08", "at": "2026-12-03"} }
"""
import sys, os, io, json, re, time, sqlite3, datetime, urllib.request, urllib.parse, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "scripts", "cafes", "weekly"))
import robots_rules  # noqa: E402

UA = "MatchaDBBot/1.0 (+https://matchadb.com/about)"
OUT = os.path.join(ROOT, "data", "seller-signals.json")
STATE = os.path.join(ROOT, "data", "seller-signals.state.json")
DELAY = 2.5
TODAY = datetime.date.today().isoformat()


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/json;q=0.9"})
    with urllib.request.urlopen(req, timeout=20) as f:
        return f.read(4_000_000).decode("utf-8", "replace")


def walk(node, found, ids):
    if isinstance(node, dict):
        if "@id" in node and len(node) > 1: ids[node["@id"]] = node
        if "aggregateRating" in node: found.append(node["aggregateRating"])
        for v in node.values(): walk(v, found, ids)
    elif isinstance(node, list):
        for v in node: walk(v, found, ids)


def num(v):
    try: return float(str(v).replace(",", ".").strip())
    except Exception: return None


def rating_from_html(html):
    """(average out of 5, count) from schema.org structured data, or None."""
    found, ids = [], {}
    for m in re.finditer(r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', html, re.S | re.I):
        try: walk(json.loads(m.group(1).strip(), strict=False), found, ids)
        except Exception: continue
    best = None
    for a in found:
        if isinstance(a, dict) and "ratingValue" not in a and a.get("@id") in ids: a = ids[a["@id"]]
        if not isinstance(a, dict): continue
        r = num(a.get("ratingValue")); n = num(a.get("reviewCount") if a.get("reviewCount") is not None else a.get("ratingCount"))
        top = num(a.get("bestRating")) or 5.0
        if r is None or n is None or n < 1 or top <= 0: continue
        r = r * 5.0 / top
        if not (1.0 <= r <= 5.0): continue
        if best is None or n > best[1]: best = (round(r, 2), int(n))
    return best


def main():
    minutes = float(next((a for a in sys.argv[1:] if not a.startswith("--")), "8"))
    refresh = "--refresh" in sys.argv
    deadline = time.time() + minutes * 60
    out = json.load(io.open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    state = json.load(io.open(STATE, encoding="utf-8")) if os.path.exists(STATE) and not refresh else {"done": {}, "blocked": {}}
    db = sqlite3.connect(os.path.join(ROOT, "data", "matcha.db"))
    rows = db.execute("select id, source_url from products where source_url like 'http%' and coalesce(not_found,0)=0 order by id").fetchall()
    queues = {}
    for pid, url in rows:
        if str(pid) in state["done"]: continue
        host = urllib.parse.urlsplit(url).netloc
        if host in state["blocked"]: continue
        queues.setdefault(host, []).append((pid, url))
    robots, last = {}, {}

    def save():
        for path, obj in ((OUT, out), (STATE, state)):
            io.open(path + ".tmp", "w", encoding="utf-8", newline="\n").write(json.dumps(obj, indent=0, sort_keys=True, ensure_ascii=False))
            os.replace(path + ".tmp", path)

    def fetch(host, url):
        """Returns text, or None. Marks the whole site blocked on 403/429 (we do not push past a refusal)."""
        if host not in robots:
            try: robots[host] = robots_rules.load("https://" + host, UA)
            except Exception: robots[host] = None
        if robots[host] is not None and not robots_rules.allowed(robots[host], url): return None
        wait = DELAY - (time.time() - last.get(host, 0))
        if wait > 0: time.sleep(wait)
        last[host] = time.time()
        try: return get(url)
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 429, 503): state["blocked"][host] = e.code
            return None
        except Exception: return None

    n = 0
    while queues and time.time() < deadline:
        for host in list(queues):
            if time.time() > deadline: break
            if host in state["blocked"] or not queues[host]:
                queues.pop(host, None); continue
            pid, url = queues[host].pop(0)
            rec = {}
            html = fetch(host, url)
            if html:
                r = rating_from_html(html)
                if r: rec["r"], rec["n"] = r
                if "/products/" in url and host not in state["blocked"]:
                    js = fetch(host, url.split("?")[0].split("#")[0].rstrip("/") + ".js")
                    if js:
                        try:
                            d = json.loads(js).get("published_at") or ""
                            if re.match(r"\d{4}-\d\d-\d\d", d): rec["d"] = d[:10]
                        except Exception: pass
            if host in state["blocked"]: continue
            state["done"][str(pid)] = 1 if html else 0
            if rec:
                rec["at"] = TODAY; out[str(pid)] = rec
            n += 1
            if n % 25 == 0: save()
    # A rating has to be about the product. When three or more different products of one seller carry the identical average and
    # count (5+ ratings), the seller is showing one pooled or store-wide figure on every page, so it is dropped from all of them.
    host_of = {str(pid): urllib.parse.urlsplit(url).netloc for pid, url in rows}
    groups = {}
    for pid, rec in out.items():
        if "r" in rec and rec["n"] >= 5: groups.setdefault((host_of.get(pid), rec["r"], rec["n"]), []).append(pid)
    dropped = 0
    for pids in groups.values():
        if len(pids) >= 3:
            for pid in pids:
                out[pid].pop("r", None); out[pid].pop("n", None); dropped += 1
    for pid in [p for p, rec in out.items() if "r" not in rec and "d" not in rec]: out.pop(pid)
    if dropped: print("dropped pooled ratings:", dropped)
    save()
    left =sum(len(q) for h, q in queues.items() if h not in state["blocked"])
    print("this run", n, "| done", len(state["done"]), "| with data", len(out), "| rated", sum(1 for v in out.values() if "r" in v),
          "| dated", sum(1 for v in out.values() if "d" in v), "| left", left, "| blocked sites", len(state["blocked"]))


if __name__ == "__main__":
    main()
