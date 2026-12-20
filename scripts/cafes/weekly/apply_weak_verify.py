"""Turn verify_weak.py / verify_weak_render.py results into crawl-format evidence the weekly build reads (C:/temp/cafes/v2_weakverify.jsonl).

A site counts as evidence only when matcha appears on a page beyond the venue's own name: a menu-kind page with one mention outside the name,
or two or more mentions outside the name, or four or more on one page. Name-only matches stay name-only.
Also writes C:/temp/weakverify/review.json: closed/parked notices and dead sites for a person to look at (nothing is removed from here).
usage: python -I -X utf8 apply_weak_verify.py [--write]
"""
import glob, json, os, re, sys, collections

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
M = re.compile(r"\bmatchas?\b|\bmaccha\b|抹茶|まっちゃ|マッチャ|말차", re.I)
RECIPE = re.compile(r"(?<![\d.$])\d+(?:/\d+)?\s?(?:tbsp|tsp|tablespoons?|teaspoons?)\b|\bpreheat|レシピ|作り方", re.I)
OUTV2 = "C:/temp/cafes/v2_weakverify.jsonl"


def main():
    rows = {}
    for p in glob.glob(REPO + "/data/cafes/*.json"):
        d = json.load(open(p, encoding="utf-8"))
        for r in (d if isinstance(d, list) else d.get("cafes") or d.get("places")):
            rows[r["id"]] = r
    recs = {}
    for f in ("C:/temp/weakverify/results.jsonl", "C:/temp/weakverify/render.jsonl"):
        if not os.path.exists(f):
            continue
        for l in open(f, encoding="utf-8"):
            try:
                r = json.loads(l)
            except Exception:
                continue
            old = recs.get(r["host"])
            if old is None or (r.get("matcha") and not old.get("matcha")) or (r["status"] == "ok" and old["status"] != "ok"):
                if old and old.get("matcha") and not r.get("matcha"):
                    continue
                recs[r["host"]] = r
    keep, review, stat, sidecar = [], [], collections.Counter(), {}
    for h, r in recs.items():
        ids = [i for i in r.get("ids", []) if i in rows]
        if not ids:
            continue
        if r["status"] == "ok" and r.get("notice") in ("closed", "parked"):
            review.append({"host": h, "why": r["notice"], "ids": ids, "names": [rows[i]["name"] for i in ids], "url": r["url"]})
        if r["status"] in ("no_such_site", "missing"):
            review.append({"host": h, "why": r["status"], "ids": ids, "names": [rows[i]["name"] for i in ids], "url": r["url"]})
        if not (r["status"] == "ok" and r.get("hits")):
            stat["no evidence: " + r["status"]] += len(ids)
            continue
        names = " ".join(rows[i]["name"] for i in ids)
        good = []
        for hit in r["hits"]:
            sn = [s for s in hit["snippets"] if not RECIPE.search(s)]
            outside = sum(len(M.findall(s.replace(names, "").replace(rows[ids[0]]["name"], ""))) for s in sn)
            if (hit["kind"] == "menu" and outside >= 1) or outside >= 2 or hit["count"] >= 4:
                good.append({**hit, "snippets": sn})
        if not good:
            stat["matcha only as the name"] += len(ids)
            continue
        stat["evidence found"] += len(ids)
        good.sort(key=lambda x: (x["kind"] != "menu", -x["count"]))
        evs = []
        for k, x in enumerate(good[:2]):
            evs.append({"u": x["url"], "k": x["kind"], "st": 3 if x["kind"] == "menu" else 2, "n": x["count"], "s": [t[:170] for t in x["snippets"][: (3 if k == 0 else 1)]]})
        for i in ids:
            if max([e.get("st", 0) for e in rows[i].get("ev") or []] or [-1]) <= 1:
                sidecar[i] = {"ev": evs, "menu": next((e["u"] for e in evs if e["k"] == "menu"), None), "platform": r.get("platform"), "checked": r["at"]}
        keep.append({"host": h, "url": r["url"], "at": r["at"], "v": 2, "status": "ok", "pages": r.get("pages", 1), "matcha": True, "hits": good,
                     "platform": r.get("platform"), "pdf": None, "via": "weakverify"})
    print(dict(stat), "sites kept", len(keep), "review items", len(review))
    if "--write" in sys.argv:
        json.dump(sidecar, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "verified_evidence.json"), "w", encoding="utf-8"), ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        print("verified_evidence.json:", len(sidecar), "listings")
        json.dump(review, open("C:/temp/weakverify/review.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)


main()
