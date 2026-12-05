"""Opening hours for Japanese cafés, read from the café's own website, as written.

2026-12-04: Japan is the site's largest audience by search clicks and 0 of ~7,000 Japanese cafés showed opening hours. The shared hours
source reads structured data, which small Japanese sites rarely carry; they write "営業時間 10:00〜18:00 (L.O. 17:30)　定休日 水曜日" as text.

OWNER RULE 2026-11-30 applies: only what the café shows its customers. This reads the text a visitor can see (no page code, no hidden
elements) on the home page and, when needed, up to two pages its own menu links to (営業案内 / アクセス / 店舗情報). It keeps the words after
"営業時間" only when they hold a clock range, and the words after "定休日". Nothing is translated or reworded.

Accuracy rules:
  * a café whose website is shared by several listings is skipped (the hours could be another branch's)
  * a page that states two different sets of hours is skipped (several branches, or a seasonal notice beside the normal hours)
  * "年末年始の営業時間", "営業時間変更のお知らせ" and the like are notices, not the normal hours, and are ignored
  * hours given per season or month ("11月~2月 11:00~19:00") are skipped: one season's line shown alone would mislead
Polite: honest user agent, robots.txt honoured (robots_rules), 1.5 s between requests to one site, 403/429 ends that site. Resumable.

  python jp_hours.py [--workers 16] [--sample N] [--max-age 60]      crawl (appends to C:/temp/jp/hours.jsonl), then writes data/jp-hours.json
  python jp_hours.py --finish                                         only rewrite data/jp-hours.json from the log
"""
import argparse, collections, concurrent.futures as cf, datetime, io, json, os, re, subprocess, sys, threading, time, unicodedata
import urllib.error, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import robots_rules
from bs4 import BeautifulSoup, Comment

sys.stdout.reconfigure(encoding="utf-8")
UA = "MatchaDB-cafe-check/1.0 (+https://www.matchadb.com)"
OUT = f"{REPO}/data/jp-hours.json"
LOG = "C:/temp/jp/hours.jsonl"
# Websites shared by unrelated places (social pages, listing sites, shop builders): never a café's own page of hours.
SHARED = re.compile(r"instagram|facebook|twitter|x\.com|line\.me|tabelog|hotpepper|gnavi|retty|google|yelp|tripadvisor|ubereats|demae-can|wixsite|jimdo|fc2|ameblo|ocnk|base\.shop|thebase|stores\.jp|studio\.site|peraichi|wordpress\.com|blogspot|note\.com|linktr|lit\.link|youtube", re.I)
MORE = re.compile(r"営業|アクセス|店舗|ご案内|概要|shop|store|access|info|about", re.I)
CLOCK = r"\d{1,2}\s*(?::\s*\d{2}|時(?:\s*\d{1,2}\s*分|半)?)"
RANGE = re.compile(CLOCK + r"\s*[~〜\-–—ー―]\s*(?:翌|深夜)?\s*" + CLOCK)
NOTICE = re.compile(r"年末|年始|正月|臨時|特別|お盆|夏季|夏期|冬季|冬期|GW|ゴールデン|短縮|変更|お知らせ|について|延長|期間中")
# hours that hold only for named months ("11月~2月 11:00~19:00") are one season of several: showing one line of them would mislead
SEASON = re.compile(r"\d\s*月|[春夏秋冬]季|シーズン")
STOP = re.compile(r"定休日|休業日|店休日|TEL|Tel|電話|住所|所在地|アクセス|〒|駐車場|席数|座席|カード|予約|支払|URL|E-?mail|メール|FAX")
STOP_C = re.compile(r"営業時間|TEL|Tel|電話|住所|所在地|アクセス|〒|駐車場|席数|座席|カード|予約|支払|URL|E-?mail|メール|FAX")
LEAD = " \t:：/／】］]）)・|｜-–—>＞»"

_hosts = collections.defaultdict(threading.Lock)
_last, _robots = {}, {}
_lock = threading.Lock()


def fetch(url, lang="ja"):
    """HTML of a page, or None. Raises PermissionError when the site refuses us."""
    o = urllib.parse.urlparse(url)
    k = o.netloc.lower()
    with _hosts[k]:
        if k not in _robots: _robots[k] = robots_rules.load(f"{o.scheme}://{o.netloc}", UA)
        if not robots_rules.allowed(_robots[k], url): raise PermissionError("robots")
        wait = 1.5 - (time.time() - _last.get(k, 0))
        if wait > 0: time.sleep(wait)
        _last[k] = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html", "Accept-Language": lang}), timeout=15) as r:
                if "html" not in r.headers.get("Content-Type", "html"): return None
                raw = r.read(1500000)
                enc = r.headers.get_content_charset()
        except urllib.error.HTTPError as e:
            if e.code in (403, 429): raise PermissionError(str(e.code))
            return None
        if not enc:
            m = re.search(rb"charset=[\"']?([A-Za-z0-9_\-]+)", raw[:3000])
            enc = m.group(1).decode("ascii", "replace") if m else "utf-8"
        try: return raw.decode(enc, "replace")
        except LookupError: return raw.decode("utf-8", "replace")


def visible(page):
    """(lines of text a visitor can see, links on the page)"""
    soup = BeautifulSoup(page, "html.parser")
    for t in soup(["script", "style", "noscript", "template", "head", "svg", "iframe"]): t.decompose()
    for c in soup.find_all(string=lambda s: isinstance(s, Comment)): c.extract()
    hidden = [t for t in soup.find_all(True) if t.has_attr("hidden") or re.search(r"display\s*:\s*none|visibility\s*:\s*hidden", str(t.get("style", "")), re.I)]
    for t in hidden:
        if not t.decomposed: t.decompose()
    links = [(str(a["href"]).strip(), a.get_text(" ", strip=True)) for a in soup.find_all("a", href=True)]
    for br in soup.find_all("br"): br.replace_with("\n")
    text = unicodedata.normalize("NFKC", soup.get_text("\n"))
    lines = [re.sub(r"[ \t\u3000]+", " ", l).strip() for l in text.split("\n")]
    return [l for l in lines if l], links


def _after(lines, i, at, want_range):
    """The words that follow a label at lines[i][at:]: the rest of that line, else the next line(s)."""
    rest = lines[i][at:].lstrip(LEAD).strip()
    got = []
    if rest: got.append(rest)
    j = i + 1
    while j < len(lines) and len(got) < 3 and j <= i + 4:
        l = lines[j]
        if len(l) > 60: break
        if want_range:
            if RANGE.search(l) and not NOTICE.search(l): got.append(l)
            elif got and RANGE.search(" ".join(got)): break
            elif got: got.append(l)
        else:
            if got: break
            got.append(l)
        j += 1
    return got


# A line that starts mid-clock ("00~19:00 ...") was cut by the page layout; closed-day words that start with a particle are the tail of a sentence.
BROKEN = re.compile(r"^[0-9]{1,2}[ ]*[~〜-]")
TAIL = re.compile(r"^[のはをがにもでと※・]")
CUT = re.compile(r"(?:[のはをがにと、]|(?<!ま)で)$")      # "…まで" is a whole phrase, not a cut
MID = re.compile(r"^[のはをがにもでと]")                 # an hours line that starts with a particle is the tail of a sentence
TEMP = re.compile(r"再開|未定|当面|しばらく|当分")       # temporary hours are a notice, not the normal hours
def sound(h, c):
    """(hours lines, closed-day words) with malformed parts taken out; hours None when a line is broken."""
    if any(BROKEN.search(x) or MID.search(x) or TEMP.search(x) for x in h): return None, None      # starts mid-clock or mid-sentence
    fixed = []
    for x in h:
        x = x.replace("()", "").strip().lstrip("》〉>】").rstrip("[(【「『").strip()
        if CUT.search(x):                                   # ends mid-sentence ("... / 百貨店の"): keep what stands before the last slash
            x = x.rsplit("/", 1)[0].strip() if "/" in x else ""
        if not x or not RANGE.search(x):
            if not fixed: return None, None
            continue
        fixed.append(x)
    return fixed, (None if not c or TAIL.search(c) or SEASON.search(c) else c)


def tidy(g):
    """Leading label marks and trailing commas go; a bracket the cut left open is closed. The words themselves are untouched."""
    g = g.lstrip(LEAD).rstrip(" ,、。:・|/").strip()
    g = g[4:].lstrip(LEAD).strip() if g.startswith("営業時間") else g
    return g + ")" * max(0, g.count("(") - g.count(")"))


def read_hours(lines):
    """(hours lines or None, closed-day words or None, why)"""
    hours, closed = set(), set()
    for i, l in enumerate(lines):
        for m in re.finditer(r"営業時間", l):
            if NOTICE.search(l[max(0, m.start() - 10): m.start()]) or NOTICE.search(l[m.end(): m.end() + 10]): continue
            got = _after(lines, i, m.end(), True)
            parts = []
            for g in got:
                s = STOP.search(g)
                g = tidy(g[: s.start()] if s else g)
                if g and RANGE.search(g) and len(g) <= 60 and not NOTICE.search(g): parts.append(g)
                if s: break
            if parts: hours.add(tuple(parts[:3]))
        for m in re.finditer(r"定休日", l):
            got = _after(lines, i, m.end(), False)
            if not got: continue
            g = got[0]
            s = STOP_C.search(g)
            g = tidy(g[: s.start()] if s else g)
            if 1 <= len(g) <= 30 and not RANGE.search(g): closed.add(g)
    # the same hours written twice (header and footer) are one statement; one written as part of another too
    def one(vals):
        vals = sorted(vals, key=lambda v: -len("".join(v)))
        keep = [v for k, v in enumerate(vals) if not any(re.sub(r"\s", "", "".join(v)) in re.sub(r"\s", "", "".join(w)) for w in vals[:k])]
        return keep
    h = one(hours)
    if not h: return None, None, "none"
    if len(h) > 1: return None, None, "several"
    if any(SEASON.search(x) for x in h[0]): return None, None, "seasonal"
    c = one({(x,) for x in closed})
    return list(h[0]), (c[0][0] if len(c) == 1 else None), "ok"


def check(c):
    base = c["url"]
    out = {"id": c["id"], "s": "none", "d": datetime.date.today().isoformat()}
    try:
        page = fetch(base)
        if not page: out["s"] = "unreachable"; return out
        lines, links = visible(page)
        h, cl, why = read_hours(lines)
        src = base
        if why == "none":
            host = urllib.parse.urlparse(base).netloc.lower()
            seen, queue = {base.rstrip("/")}, []
            for href, label in links:
                u = urllib.parse.urljoin(base, href).split("#")[0]
                if urllib.parse.urlparse(u).netloc.lower() != host or u.rstrip("/") in seen or not u.startswith("http"): continue
                if re.search(r"\.(pdf|jpe?g|png|gif|zip)$", u, re.I): continue
                if MORE.search(label) or MORE.search(urllib.parse.unquote(urllib.parse.urlparse(u).path)): seen.add(u.rstrip("/")); queue.append(u)
            for u in queue[:2]:
                page = fetch(u)
                if not page: continue
                h, cl, why = read_hours(visible(page)[0])
                if why != "none": src = u; break
        out["s"] = why
        if why == "ok": out.update(h=h, c=cl, u=src)
    except PermissionError as e: out["s"] = "refused:" + str(e)
    except Exception as e: out["s"] = "error:" + type(e).__name__
    return out


def finish():
    best = {}
    if os.path.exists(LOG):
        for l in io.open(LOG, encoding="utf-8"):
            try: r = json.loads(l)
            except ValueError: continue
            best[r["id"]] = r
    live = {c["id"] for c in json.load(io.open(f"{REPO}/data/cafes/JPN.json", encoding="utf-8")) if (c.get("shared") or 1) <= 1}
    out = {}
    for k, r in sorted(best.items()):
        if r["s"] != "ok" or k not in live or any(SEASON.search(x) for x in r["h"]): continue
        h, c = sound(r["h"], r.get("c"))
        if h: out[k] = {"h": h, **({"c": c} if c else {}), "u": r["u"], "d": r["d"]}
    # Branches of a brand (a website shared by several listings): jp_hours_branches.py ties hours to a shop by its phone number.
    br, n_br = "C:/temp/jp/hours_br.jsonl", 0
    shared = {c["id"] for c in json.load(io.open(f"{REPO}/data/cafes/JPN.json", encoding="utf-8")) if (c.get("shared") or 1) > 1}
    if os.path.exists(br):
        last = {}
        for l in io.open(br, encoding="utf-8"):
            try: r = json.loads(l)
            except ValueError: continue
            last[r["id"]] = r
        for k, r in sorted(last.items()):
            if r["s"] != "ok" or k not in shared or not r.get("h"): continue
            h, c = sound(r["h"], r.get("c"))
            if h: out[k] = {"h": h, **({"c": c} if c else {}), "u": r["u"], "d": r["d"]}; n_br += 1
    json.dump(out, io.open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("jp-hours.json:", len(out), "cafés with hours (", n_br, "branches by phone) |", dict(collections.Counter(r["s"].split(":")[0] for r in best.values())))


def bar(detail, done=False):
    try: subprocess.run([sys.executable, "-X", "utf8", "C:/temp/night2/bar.py", "japan2", "4", detail] + (["done"] if done else []), capture_output=True, timeout=20)
    except Exception: pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=16); ap.add_argument("--sample", type=int, default=0); ap.add_argument("--max-age", type=int, default=60)
    ap.add_argument("--finish", action="store_true"); ap.add_argument("--no-bar", action="store_true")
    a = ap.parse_args()
    if a.finish: finish(); sys.exit(0)
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    fresh = set()
    if os.path.exists(LOG):
        cut = (datetime.date.today() - datetime.timedelta(days=a.max_age)).isoformat()
        for l in io.open(LOG, encoding="utf-8"):
            try: r = json.loads(l)
            except ValueError: continue
            if r.get("d", "") >= cut and not r["s"].startswith("error"): fresh.add(r["id"])
    cafes = json.load(io.open(f"{REPO}/data/cafes/JPN.json", encoding="utf-8"))
    todo = [c for c in cafes if c.get("url") and (c.get("shared") or 1) <= 1 and not SHARED.search(urllib.parse.urlparse(c["url"]).netloc) and c["id"] not in fresh]
    if a.sample: import random; random.seed(11); todo = random.sample(todo, min(a.sample, len(todo)))
    print("to read:", len(todo), "| already read:", len(fresh)); n = 0; ok = 0; t0 = time.time()
    with cf.ThreadPoolExecutor(a.workers) as ex, io.open(LOG, "a", encoding="utf-8") as log:
        for r in ex.map(check, todo):
            with _lock:
                log.write(json.dumps(r, ensure_ascii=False) + "\n"); log.flush()
                n += 1; ok += r["s"] == "ok"
                if a.sample and r["s"] == "ok": print(r)
                if n % 100 == 0:
                    print(f"{n}/{len(todo)} read, {ok} with hours, {int(time.time() - t0)} s", flush=True)
                    if not a.no_bar: bar(f"Reading cafés' own sites for opening hours: {n:,} of {len(todo):,} read, {ok:,} with hours")
    print(f"done: {n} read, {ok} with hours")
    finish()
