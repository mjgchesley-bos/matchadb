"""Which matcha does a café say it uses? (2026-12-06, owner: "any time a café says the type of matcha we use, we should have it on our site and link it").
Reads the visible text of every listed café's own website (home page, the evidence pages the map already holds, and menu / about / matcha / story pages
they link to) and keeps only the text around the word "matcha", so brand statements ("Matcha from Ippodo", "sourced from Mizuba") can be found.

  python -X utf8 brand_scan.py crawl [seconds]    resumable, one line per website in C:/temp/brandscan/sites.jsonl
  python -X utf8 brand_scan.py status

Honest user agent, robots.txt honoured (robots_rules), a 401/403/429 answer stops that website and it is never retried.
Visible text only, never page code. Reuses the page reader of menu_pass.py."""
import concurrent.futures as cf, glob, io, json, os, re, sys, time, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import menu_pass as mp

sys.stdout.reconfigure(encoding="utf-8")
OUT = "C:/temp/brandscan/"; os.makedirs(OUT, exist_ok=True)
SHARED = re.compile(r"instagram|facebook|toasttab|squareup|square\.site|foodora|chownow|onelink|linktr|ubereats|doordash|grubhub|google|yelp|wixsite|weebly|business\.site|godaddysites|shopinfo|jimdo|fc2|ameblo|tabelog|hotpepper|gnavi|retty|ocnk|base\.shop|thebase|stores\.jp|studio\.site|peraichi|wordpress\.com|blogspot", re.I)
FOLLOW = re.compile(r"matcha|抹茶|about|story|our[-_ ]tea|\btea\b|menu|drinks?|beverage|ingredient|sourc|supplier|partner|farm|ceremonial|carte|karte|私たち|こだわり|メニュー|メニュ", re.I)
AVOID = re.compile(r"gift|cart\b|account|login|privacy|terms|\bjob|career|cater|wholesale|blog/|news|event|policy|refund|shipping|contact|faq|cookie", re.I)
MATCHA = re.compile(r"matcha|抹茶|말차|maccha|まっちゃ|マッチャ", re.I)


def windows(text):
    out, last = [], -999
    for m in MATCHA.finditer(text):
        if m.start() - last < 150: continue
        last = m.start()
        out.append(text[max(0, m.start() - 160): m.end() + 200].strip())
        if len(out) >= 14: break
    return out


def site(item):
    h, urls = item
    rec = {"host": h, "w": [], "pages": [], "status": "ok"}
    rules, seen, queue = {}, set(), list(dict.fromkeys(urls))
    start = time.time()
    try:
        while queue and len(seen) < 7 and time.time() - start < 45:
            url = queue.pop(0)
            if url in seen: continue
            seen.add(url)
            got = mp.fetch(url, rules)
            if not got: continue
            final, ctype, raw, charset = got
            if "pdf" in ctype or raw[:4] == b"%PDF":
                text = re.sub(r"\s+", " ", mp.pdf_text(raw))
            elif "html" in ctype or not ctype:
                p = mp.Page()
                try: p.feed(raw.decode(charset or "utf-8", "replace"))
                except Exception: pass
                text = re.sub(r"\s+", " ", " ".join(p.text))
                if len(seen) < 4:
                    for href, label in p.links:
                        try: u = urllib.parse.urljoin(final, href.strip()).split("#")[0]
                        except ValueError: continue
                        if not u.startswith("http") or mp.host(u) != mp.host(final): continue
                        words = label + " " + urllib.parse.urlsplit(u).path
                        if FOLLOW.search(words) and not AVOID.search(words) and u not in seen and u not in queue and not mp.IMG.search(u):
                            queue.append(u)
            else:
                continue
            w = windows(text)
            rec["pages"].append([final, len(text), len(w)])
            rec["w"] += [[final, x] for x in w]
    except mp.Stop as e:
        rec["status"] = "blocked " + str(e)
    except Exception as e:
        rec["status"] = "error " + type(e).__name__
    if not rec["pages"] and rec["status"] == "ok": rec["status"] = "unreadable"
    seen_w, keep = set(), []
    for u, x in rec["w"]:
        k = x[:80]
        if k not in seen_w: seen_w.add(k); keep.append([u, x])
    rec["w"] = keep[:30]
    return rec


def work():
    by = {}
    for f in glob.glob(ROOT + "/data/cafes/*.json"):
        for c in json.load(io.open(f, encoding="utf-8")):
            if not isinstance(c, dict) or not c.get("url"): continue
            h = mp.host(c["url"])
            if not h or SHARED.search(h): continue
            u = by.setdefault(h, [])
            for x in [c["url"]] + [e["u"] for e in (c.get("ev") or []) if e.get("u") and mp.host(e["u"]) == h]:
                if x.startswith("http") and x not in u: u.append(x)
    return [(h, u[:4]) for h, u in by.items()]


def done():
    out = set()
    p = OUT + "sites.jsonl"
    if os.path.exists(p):
        for l in io.open(p, encoding="utf-8"):
            try: out.add(json.loads(l)["host"])
            except Exception: pass
    return out


def crawl(budget):
    W = work(); d = done(); todo = [w for w in W if w[0] not in d]
    end = time.time() + budget; n = 0
    pool = cf.ThreadPoolExecutor(14)
    with io.open(OUT + "sites.jsonl", "a", encoding="utf-8") as f:
        running = set()
        while todo or running:
            while todo and len(running) < 14 and time.time() < end:
                running.add(pool.submit(site, todo.pop()))
            if not running: break
            fin, running = cf.wait(running, return_when=cf.FIRST_COMPLETED)
            for x in fin:
                f.write(json.dumps(x.result(), ensure_ascii=False) + "\n"); f.flush(); n += 1
    print(f"this run {n}; done {len(done())}/{len(W)}")


if __name__ == "__main__":
    if sys.argv[1] == "crawl": crawl(float(sys.argv[2]) if len(sys.argv) > 2 else 520)
    else: print(len(done()), "of", len(work()))
