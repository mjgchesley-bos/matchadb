"""Opening hours for Japanese cafés whose website is shared by several listings (branches of one brand), as written.

2026-12-04: jp_hours.py skips these (about 3,300 listings) because the hours on a brand's home page could be any branch's.
This reads them one website at a time, and gives a listing hours only when the page ties them to THAT shop:

  key   the listing's own phone number, found on a page of its website (digits compared, +81 and 0 treated alike)
  A     the page names one phone number only (a branch's own page): the hours read by jp_hours.read_hours are its hours
  B     the page lists several shops: phone numbers and 営業時間 statements must alternate one for one, in one steady order
        (every shop "hours then phone" or every shop "phone then hours"); the pair that holds the listing's number is taken
  anything else (hours without a phone beside them, two statements for one phone, an unsteady order) gives nothing

Pages read per website: the home page, up to 5 pages it links to as 店舗 / shop / store / access, and from those up to 3 pages a
listing whose link text shares a run of 3 characters with the listing's name or town. Nothing is translated or reworded.
Polite: jp_hours.fetch (honest user agent, robots.txt via robots_rules, 1.5 s between requests to one site, 403/429 ends that site).

  python jp_hours_branches.py [--workers 16] [--limit N]     crawl (appends to C:/temp/jp/hours_br.jsonl); resumable
  then: python jp_hours.py --finish                          writes data/jp-hours.json from both logs
"""
import argparse, collections, concurrent.futures as cf, datetime, io, json, os, re, subprocess, sys, threading, time, unicodedata
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import jp_hours as H

LOG = "C:/temp/jp/hours_br.jsonl"
STORE_LINK = re.compile(r"店舗|ショップ|お店|アクセス|営業|shop|store|access|location|tenpo|about|info", re.I)
SKIP_LINK = re.compile(r"cart|login|mypage|contact|recruit|news|blog|privacy|policy|online|通販|オンライン|採用|求人|お問い?合わせ|instagram|facebook|twitter|line\.me|\.(pdf|jpe?g|png|gif|zip)(\?|$)", re.I)
PHONE = re.compile(r"(?:\+81[-\s(]*\d{1,4}|\(?0\d{1,4}\)?)[-\s‐－ー―)]{0,2}\d{1,4}[-\s‐－ー―]{0,2}\d{3,4}")
MAX_STORE_PAGES, MAX_DETAIL = 5, 3


def digits(p):
    d = re.sub(r"\D", "", p or "")
    if d.startswith("81") and len(d) >= 11: d = "0" + d[2:]
    return d if 9 <= len(d) <= 11 else ""


def norm(x):
    return re.sub(r"[^0-9a-z\u3040-\u30ff\u4e00-\u9fff]", "", unicodedata.normalize("NFKC", x or "").lower())


def shares(a, b, n=3):
    a, b = norm(a), norm(b)
    return any(a[i:i + n] in b for i in range(len(a) - n + 1)) if len(a) >= n else False


def statements(lines):
    """[(line number, hours lines, closed words)] for each 営業時間 statement on the page, notices left out."""
    out = []
    for i, l in enumerate(lines):
        for m in re.finditer(r"営業時間", l):
            if H.NOTICE.search(l[max(0, m.start() - 10): m.start()]) or H.NOTICE.search(l[m.end(): m.end() + 10]): continue
            parts = []
            for g in H._after(lines, i, m.end(), True):
                s = H.STOP.search(g)
                g = H.tidy(g[: s.start()] if s else g)
                if g and H.RANGE.search(g) and len(g) <= 60 and not H.NOTICE.search(g): parts.append(g)
                if s: break
            if parts and not any(H.SEASON.search(x) for x in parts): out.append((i, parts[:3]))
    return out


def phones(lines):
    """[(line number, digits)] in page order, one entry per line and number."""
    out = []
    for i, l in enumerate(lines):
        if re.search(r"FAX|fax|Fax", l) and not re.search(r"TEL|Tel|tel|電話", l): continue
        for m in PHONE.finditer(l):
            if re.search(r"FAX|fax|Fax", l[max(0, m.start() - 6): m.start()]): continue
            d = digits(m.group(0))
            if d and (not out or out[-1][1] != d): out.append((i, d))
    return out


def closed_near(lines, lo, hi):
    got = set()
    for i in range(max(0, lo), min(len(lines), hi + 1)):
        for m in re.finditer(r"定休日", lines[i]):
            a = H._after(lines, i, m.end(), False)
            if not a: continue
            s = H.STOP_C.search(a[0])
            g = H.tidy(a[0][: s.start()] if s else a[0])
            if 1 <= len(g) <= 30 and not H.RANGE.search(g): got.add(g)
    return got.pop() if len(got) == 1 else None


def read_page(lines, want):
    """{phone digits: (hours lines, closed or None, 'A'|'B')} for the wanted numbers this page settles."""
    ph = phones(lines)
    nums = [d for _, d in ph]
    distinct = list(dict.fromkeys(nums))
    hits = [d for d in distinct if d in want]
    if not hits: return {}
    st = statements(lines)
    if not st: return {}
    if len(distinct) == 1:
        h, c, why = H.read_hours(lines)
        return {distinct[0]: (h, c, "A")} if why == "ok" else {}
    # several shops on the page: each number must stand with exactly one statement, in one steady order
    first = {}
    for i, d in ph: first.setdefault(d, i)
    if len(st) != len(first): return {}
    ev = sorted([(i, "p", d) for d, i in first.items()] + [(i, "h", k) for k, (i, _) in enumerate(st)])
    kinds = "".join(e[1] for e in ev)
    if kinds not in ("ph" * len(first), "hp" * len(first)): return {}
    out = {}
    for j in range(0, len(ev), 2):
        a, b = ev[j], ev[j + 1]
        p, hh = (a, b) if a[1] == "p" else (b, a)
        if p[2] not in want: continue
        lo = ev[j][0]; hi = ev[j + 2][0] - 1 if j + 2 < len(ev) else ev[j + 1][0] + 4
        out[p[2]] = (st[hh[2]][1], closed_near(lines, lo, hi), "B")
    return out


def site(group):
    """All listings of one website -> one result row per listing."""
    today = datetime.date.today().isoformat()
    rows = {c["id"]: {"id": c["id"], "s": "none", "d": today} for c in group}
    want = {}
    for c in group:
        d = digits(c.get("phone"))
        if d: want.setdefault(d, []).append(c)
        else: rows[c["id"]]["s"] = "nophone"
    if not want: return list(rows.values())
    try:
        base = group[0]["url"]
        host = urllib.parse.urlparse(base).netloc.lower().replace("www.", "")
        seen, found = set(), {}
        def get(u):
            k = u.split("#")[0].rstrip("/")
            if k in seen or not u.startswith("http"): return None
            if urllib.parse.urlparse(u).netloc.lower().replace("www.", "") != host or SKIP_LINK.search(u): return None
            seen.add(k)
            page = H.fetch(urllib.parse.quote(u.split("#")[0], safe=":/?#[]@!$&'()*+,;=%~"))
            if not page: return None
            lines, links = H.visible(page)
            for d, v in read_page(lines, want).items():
                if d not in found: found[d] = (v, u)
            return [(urllib.parse.urljoin(u, h), t) for h, t in links]
        todo = []
        for u in dict.fromkeys([c["url"] for c in group] + [base]):
            links = get(u)
            if links: todo += links
            if len(seen) >= 4: break
        store_pages, detail = [], collections.defaultdict(list)
        names = [norm(c["name"]) for c in group]
        common = os.path.commonprefix(names) if len(names) > 1 else ""
        tail = {c["id"]: norm(c["name"])[len(common):] for c in group}
        def sort_links(links):
            for u, t in links:
                path = urllib.parse.unquote(urllib.parse.urlparse(u).path)
                for d, cs in want.items():
                    if d in found: continue
                    for c in cs:
                        # the part of the name the branches do not share ("八王子南大沢店"), or the town, in the link's words
                        if len(detail[c["id"]]) < MAX_DETAIL and t and (shares(tail[c["id"]], t, 3) or shares(re.sub(r"[市区町村郡]$", "", c.get("city") or ""), t, 2) and len(t) <= 30):
                            if u not in detail[c["id"]]: detail[c["id"]].append(u)
                if STORE_LINK.search(t) or STORE_LINK.search(path): store_pages.append(u)
        sort_links(todo)
        n = 0
        for u in dict.fromkeys(store_pages):
            if n >= MAX_STORE_PAGES or len(found) == len(want): break
            links = get(u)
            if links is not None: n += 1; sort_links(links)
        for cid, us in detail.items():
            c = next(x for x in group if x["id"] == cid)
            if digits(c.get("phone")) in found: continue
            for u in us:
                get(u)
                if digits(c.get("phone")) in found: break
        for d, cs in want.items():
            if d in found and len(cs) == 1:                    # one number claimed by two listings settles neither
                (h, cl, how), u = found[d]
                rows[cs[0]["id"]].update(s="ok", h=h, c=cl, u=u, how=how)
            elif d in found:
                for c in cs: rows[c["id"]]["s"] = "samephone"
    except PermissionError as e:
        for r in rows.values():
            if r["s"] == "none": r["s"] = "refused:" + str(e)
    except Exception as e:
        for r in rows.values():
            if r["s"] == "none": r["s"] = "error:" + type(e).__name__
    return list(rows.values())


def bar(detail):
    try: subprocess.run([sys.executable, "-X", "utf8", "C:/temp/night2/bar.py", "jp7", "3", detail], capture_output=True, timeout=20)
    except Exception: pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=16); ap.add_argument("--limit", type=int, default=0); ap.add_argument("--no-bar", action="store_true")
    ap.add_argument("--host", default="")
    a = ap.parse_args()
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    done = set()
    if os.path.exists(LOG) and not a.host:
        for l in io.open(LOG, encoding="utf-8"):
            try: r = json.loads(l)
            except ValueError: continue
            if not r["s"].startswith("error"): done.add(r["id"])
    cafes = json.load(io.open(f"{REPO}/data/cafes/JPN.json", encoding="utf-8"))
    groups = collections.defaultdict(list)
    for c in cafes:
        if c.get("url") and (c.get("shared") or 1) > 1 and not H.SHARED.search(urllib.parse.urlparse(c["url"]).netloc) and c["id"] not in done:
            groups[urllib.parse.urlparse(c["url"]).netloc.lower().replace("www.", "")].append(c)
    todo = [g for h, g in sorted(groups.items()) if not a.host or h == a.host]
    if a.limit: import random; random.seed(5); todo = random.sample(todo, min(a.limit, len(todo)))
    total = sum(len(g) for g in todo)
    print("websites:", len(todo), "| listings:", total, "| already read:", len(done)); n = ok = 0; t0 = time.time()
    with cf.ThreadPoolExecutor(a.workers) as ex, (io.open(LOG, "a", encoding="utf-8") if not a.host else io.open(os.devnull, "w")) as log:
        for rows in ex.map(site, todo):
            for r in rows:
                log.write(json.dumps(r, ensure_ascii=False) + "\n"); n += 1; ok += r["s"] == "ok"
                if a.host: print(r)
            log.flush()
            if n // 200 != (n - len(rows)) // 200:
                print(f"{n}/{total} listings, {ok} with hours, {int(time.time() - t0)} s", flush=True)
                if not a.no_bar: bar(f"Reading brand websites for each branch's hours: {n:,} of {total:,} listings, {ok:,} with hours")
    print(f"done: {n} listings, {ok} with hours")
