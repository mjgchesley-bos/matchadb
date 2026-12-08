"""US cafés: opening hours, read from the café's own website, as written.

2026-12-08: the US has the most Google appearances of any country and the lowest click rate, and only 8% of US café pages showed
opening hours. Hours only (no menus). Same rules as the European reader (eu_pages.py), whose reading code this uses:
  * only text a visitor can see, only the café's own website; websites used by several listings are skipped
  * a statement of the week (at least 5 weekdays, each with times or "closed"), shown in the site's own words;
    two different statements on one website give nothing; kitchen, delivery and holiday hours are ignored
Polite: jp_hours.fetch (honest user agent, robots.txt via robots_rules, 1.5 s between requests to one site, 403/429 ends that site).

  python us_hours.py [--minutes 9] [--workers 32] [--sample N]   crawl (appends to C:/temp/us/hours.jsonl), then writes data/us-hours.json
  python us_hours.py --finish                                    only rewrite data/us-hours.json
"""
import argparse, concurrent.futures as cf, datetime, glob, io, json, os, random, re, sys, time, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import eu_pages as E

LOG = "C:/temp/us/hours.jsonl"
OUT = f"{E.REPO}/data/us-hours.json"
MAX_INFO = 2
INFO = re.compile(r"contact|visit|find[ -]us|location|hours|about", re.I)


def cafes():
    out = []
    for p in glob.glob(f"{E.REPO}/data/cafes/??.json"):
        out += [c for c in json.load(io.open(p, encoding="utf-8")) if (c.get("cc") or "US") == "US"]
    return out


def check(c):
    out = {"id": c["id"], "s": "none", "d": datetime.date.today().isoformat()}
    try:
        base = c["url"]
        host = E.own_host(base)
        got = E.page_data(base.split("#")[0], "en-US")
        if not got:
            out["s"] = "unreachable"; return out
        out["s"] = "read"
        weeks = {}
        for text, _ in E.hour_blocks(got[1]): weeks.setdefault(E.hour_key(text), (text, base))
        info = []
        for href, label in got[2]:
            full = urllib.parse.urljoin(base, href).split("#")[0]
            if full.rstrip("/") == base.rstrip("/") or E.own_host(full) != host or E.NOT_MENU.search(full): continue
            if INFO.search(label) or INFO.search(urllib.parse.urlparse(full).path): info.append(full)
        if not weeks:
            for u in list(dict.fromkeys(info))[:MAX_INFO]:
                more = E.page_data(u, "en-US")
                if more:
                    for text, _ in E.hour_blocks(more[1]): weeks.setdefault(E.hour_key(text), (text, u))
                if weeks: break
        if len(weeks) == 1:
            text, u = next(iter(weeks.values()))
            out.update(h=list(text), hu=u)
        elif weeks:
            out["several"] = len(weeks)
    except PermissionError as e: out["s"] = "refused:" + str(e)
    except Exception as e: out["s"] = "error:" + type(e).__name__
    return out


def read_log():
    best = {}
    if os.path.exists(LOG):
        for line in io.open(LOG, encoding="utf-8"):
            try: r = json.loads(line)
            except ValueError: continue
            if r["s"] == "read" or r["id"] not in best: best[r["id"]] = r
    return best


# Listing and ordering sites that write pages for a café: not its own statement of the week (an ordering page gives pickup hours).
NOT_OWN_US = re.compile(r"kwickmenu|cloveronline|edan\.io|restaurants-(?:us|info)|food96|keeq\.io|s4shops|menufy|toasttab|doordash|grubhub|chownow|slicelife", re.I)
# A page listing several shops may give another shop's week.
MANY_SHOPS = re.compile(r"(?i)/(?:[a-z-]*-)?(?:locations|our-shops|our-stores|stores)(?:[-/?]|$)")
NOT_VISIT = re.compile(r"(?i)office|customer service|support|phone|drive.?thr|pick.?up|curbside|online order|happy hour|dinner|brekkie|breakfast|lunch|season")


def sound(lines):
    """The week as it can be shown, or None. A side line (drive-thru, dinner) is dropped; a day given two different times means two
    statements ran together, so nothing is shown."""
    if NOT_VISIT.search(lines[0]): return None                       # the whole statement is about something else
    out, seen, times = [], set(), {}
    for x in lines:
        if NOT_VISIT.search(x): continue
        k = re.sub(r"\W", "", x).lower()
        if k in seen: continue
        seen.add(k); out.append(x)
        t = tuple(re.sub(r"\D", "", r) for r in E.RANGE.findall(x))
        for d in E.days_in(x):
            if t and times.setdefault(d, t) != t and len(E.days_in(x)) > 1: return None
    return E.shown_hours(out) if out else None


def finish():
    live = {c["id"] for c in cafes() if E.eligible(c)}
    hours = {}
    for i, r in read_log().items():
        if i not in live or r["s"] != "read" or not r.get("h"): continue
        if NOT_OWN_US.search(r["hu"]) or MANY_SHOPS.search(urllib.parse.urlparse(r["hu"]).path): continue
        h = sound(r["h"])
        if h: hours[i] = {"h": h, "u": r["hu"], "d": r["d"]}
    with io.open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(hours, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    print(f"us-hours.json: {len(hours)} cafés")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--minutes", type=float, default=0); ap.add_argument("--workers", type=int, default=32)
    ap.add_argument("--sample", type=int, default=0); ap.add_argument("--finish", action="store_true"); ap.add_argument("--max-age", type=int, default=60)
    a = ap.parse_args()
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    if not a.finish:
        cut = (datetime.date.today() - datetime.timedelta(days=a.max_age)).isoformat()
        done = {i for i, r in read_log().items() if r["d"] >= cut and not r["s"].startswith("error")}
        every = [c for c in cafes() if E.eligible(c)]
        todo = [c for c in every if c["id"] not in done]
        random.Random(1).shuffle(todo)
        if a.sample: todo = todo[:a.sample]
        print("eligible:", len(every), "| to read:", len(todo))
        t0, n, h = time.time(), 0, 0
        with cf.ThreadPoolExecutor(a.workers) as ex, io.open(LOG, "a", encoding="utf-8") as log:
            waiting, queue = set(), iter(todo)
            while True:
                # new work stops when the time is up, so a chunk ends cleanly and the next one resumes
                while len(waiting) < a.workers * 2 and not (a.minutes and time.time() - t0 > a.minutes * 60):
                    c = next(queue, None)
                    if c is None: break
                    waiting.add(ex.submit(check, c))
                if not waiting: break
                ready, waiting = cf.wait(waiting, return_when=cf.FIRST_COMPLETED)
                for f in ready:
                    r = f.result()
                    log.write(json.dumps(r, ensure_ascii=False) + "\n"); log.flush()
                    n += 1; h += bool(r.get("h"))
                with E._plock:
                    if len(E._pages) > 600: E._pages.clear()
        print(f"read {n} this run, {h} with hours, {len(todo) - n} left")
    finish()
