"""Second pass of verify_weak.py: sites whose pages build their menu in the browser (little text in a plain read, or an ordering-platform link).

Renders the home page and up to PAGES-1 menu / drink / order pages in headless Chromium and reads the visible text.
Honest user agent, robots.txt honoured (robots_rules), a short delay per site, any bot-verification page (Cloudflare, CAPTCHA, "just a moment") is
recorded as blocked and is NEVER bypassed. Resumable. Input = js_shell sites in C:/temp/weakverify/results.jsonl, output C:/temp/weakverify/render.jsonl.

usage: python -I -X utf8 verify_weak_render.py [--conc 4] [--limit N]
"""
import argparse, asyncio, json, os, re, sys, time, urllib.parse
from playwright.async_api import async_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, "C:/temp/cafes/progress")
import robots_rules
from progress import Task
import verify_weak as vw

IN = "C:/temp/weakverify/results.jsonl"
OUT = "C:/temp/weakverify/render.jsonl"
UA = "Mozilla/5.0 (compatible; MatchaDBBot/1.0; +https://www.matchadb.com)"
CHALLENGE = re.compile(r"performing security verification|just a moment|verify (that )?you are (a )?human|are you a robot|captcha|access denied|attention required|checking your browser", re.I)
PAGES = 4
GAP = 3.0


async def read_site(ctx, rec, robots):
    host, url = rec["host"], rec.get("final") or rec["url"]
    out = {"host": host, "url": rec["url"], "at": time.strftime("%Y-%m-%d"), "v": 4, "via": "render", "ids": rec["ids"], "hits": [], "pages": 0}
    origin = f'{urllib.parse.urlsplit(url).scheme}://{urllib.parse.urlsplit(url).netloc}'
    if origin not in robots:
        robots[origin] = robots_rules.load(origin, UA, 8)
    if not robots_rules.allowed(robots[origin], url):
        out["status"] = "robots"
        return out
    seen, queue, texts = set(), [url], {}
    pg = await ctx.new_page()
    try:
        while queue and out["pages"] < PAGES:
            u = queue.pop(0)
            if u.rstrip("/") in seen:
                continue
            seen.add(u.rstrip("/"))
            if not robots_rules.allowed(robots[origin], u):
                continue
            try:
                r = await pg.goto(u, wait_until="domcontentloaded", timeout=30000)
                await pg.wait_for_timeout(5500)
                txt = re.sub(r"\s+", " ", await pg.inner_text("body"))
                status = r.status if r else 0
            except Exception as e:
                if out["pages"] == 0:
                    out["status"] = "fail:" + type(e).__name__
                    return out
                continue
            if status in (401, 403, 429, 503) or (CHALLENGE.search(txt[:600]) and len(txt) < 1500):
                out["status"] = "blocked" if out["pages"] == 0 else out.get("status", "ok")
                if out["pages"] == 0:
                    return out
                break
            out["status"] = "ok"
            out["pages"] += 1
            texts[u] = txt
            sn = vw.snippets(txt)
            if sn:
                path = urllib.parse.unquote(urllib.parse.urlsplit(u).path)
                kind = "menu" if vw.MENU_PATH.search(path) else ("home" if path in ("", "/") else "other")
                out["hits"].append({"url": u, "kind": kind, "visible": True, "count": len(vw.M_RE.findall(txt)), "snippets": sn})
            if out["pages"] == 1:
                out["notice"] = "closed" if vw.CLOSED.search(txt) else ("parked" if vw.PARKED.search(txt) else "")
                try:
                    links = await pg.eval_on_selector_all("a[href]", "els => els.map(e => e.href)")
                except Exception:
                    links = []
                base = re.sub(r"^www\.", "", urllib.parse.urlsplit(url).netloc.lower())
                cand = []
                for a in links:
                    ah = urllib.parse.urlsplit(a)
                    if ah.scheme not in ("http", "https"):
                        continue
                    if any(p in ah.netloc for p in vw.PLATFORMS):
                        out.setdefault("platform", a)
                        cand.append(a)
                        continue
                    if re.sub(r"^www\.", "", ah.netloc.lower()) != base or vw.SKIP_PATH.search(ah.path):
                        continue
                    if vw.MENU_LINK.search(urllib.parse.unquote(ah.path)):
                        cand.append(a)
                cand = list(dict.fromkeys(cand))
                cand.sort(key=lambda a: (not vw.MENU_PATH.search(urllib.parse.unquote(urllib.parse.urlsplit(a).path)), len(a)))
                queue += cand[: PAGES + 2]
            await asyncio.sleep(GAP)
    finally:
        await pg.close()
    out["text_len"] = sum(len(t) for t in texts.values())
    out["matcha"] = bool(out["hits"])
    return out


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--conc", type=int, default=4)
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    items = [json.loads(l) for l in open(IN, encoding="utf-8")]
    items = [r for r in items if r.get("status") == "ok" and r.get("js_shell") and r.get("notice") == ""]
    done = set()
    if os.path.exists(OUT):
        for l in open(OUT, encoding="utf-8"):
            try:
                done.add(json.loads(l)["host"])
            except Exception:
                pass
    todo = [r for r in items if r["host"] not in done]
    if a.limit:
        todo = todo[: a.limit]
    print("js-shell sites", len(items), "done", len(done), "to do", len(todo), flush=True)
    t = Task("weak-render", "Rendering menus that only load in the browser", total=len(items), unit="sites")
    t.update(done=len(done))
    sem = asyncio.Semaphore(a.conc)
    robots, n, stats = {}, len(done), {}
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        ctx = await b.new_context(user_agent=UA, viewport={"width": 1280, "height": 900})
        with open(OUT, "a", encoding="utf-8") as f:
            async def run(rec):
                nonlocal n
                async with sem:
                    try:
                        r = await asyncio.wait_for(read_site(ctx, rec, robots), 240)
                    except Exception as e:
                        r = {"host": rec["host"], "url": rec["url"], "ids": rec["ids"], "status": "fail:" + type(e).__name__, "via": "render", "at": time.strftime("%Y-%m-%d")}
                    f.write(json.dumps(r, ensure_ascii=False) + "\n")
                    f.flush()
                    n += 1
                    k = r["status"] + ("+matcha" if r.get("matcha") else "")
                    stats[k] = stats.get(k, 0) + 1
                    t.update(done=n, detail=", ".join(f"{k} {v}" for k, v in sorted(stats.items(), key=lambda x: -x[1])[:5]))
            await asyncio.gather(*(run(r) for r in todo))
        await b.close()
    t.finish(f"{n} sites rendered: {stats}")
    print(stats)


if __name__ == "__main__":
    asyncio.run(main())
