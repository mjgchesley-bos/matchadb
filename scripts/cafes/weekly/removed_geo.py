"""Where every removed venue was: scripts/cafes/weekly/removed_geo.json = {id: [bare name, lat, lng, country, reason]}.

A removal is recorded by id, but place sources re-issue ids: the 2026-11-29 place refresh brought 131 audited removals back under new ids
(LESSONS 2026-11-30). build_all2.py uses this file to drop a venue with the same bare name within 150 m of a removed one, so a removal
follows the venue. Coordinates come from the current place files and, for ids no longer in them, from this file's own earlier contents
(entries are only ever added) and from older published data in git (--history, one-off).
Run after export_removed.py:  python removed_geo.py [--history]
"""
import json, glob, os, re, subprocess, sys, unicodedata
sys.stdout.reconfigure(encoding="utf-8")
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = "C:/Users/mjgch/projects/matchadb"
OUT = os.path.join(HERE, "removed_geo.json")


def bare(n):
    n = re.sub(r"[(（].*?[)）]", "", n or "")
    return re.sub(r"[\W_]+", "", "".join(ch for ch in unicodedata.normalize("NFKD", n) if not unicodedata.combining(ch)).lower(), flags=re.U)


def main():
    led = {}
    for f in (os.path.join(HERE, "audit_ledger.json"),):
        if os.path.exists(f): led.update(json.load(open(f, encoding="utf-8")).get("decisions", {}))
    md = os.path.join(HERE, "manual_decisions.json")
    if os.path.exists(md): led.update(json.load(open(md, encoding="utf-8")))
    removed = {i: (v.get("r") or "")[:90] for i, v in led.items() if isinstance(v, dict) and v.get("d") == "REMOVE"}
    geo = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    want = set(removed) - set(geo)
    # 1. current place files
    try:
        import pyarrow.parquet as pq
        for f in glob.glob("C:/temp/cafes/*.parquet"):
            names = pq.read_schema(f).names
            if "id" in names and "lat" in names:
                t = pq.read_table(f, columns=["id", "name", "lat", "lng"] + (["cc"] if "cc" in names else []))
                ids = [str(x).replace("-", "")[:10] if not str(x).startswith("fsq") else "fsq" + str(x)[3:10] for x in t.column("id").to_pylist()]
                ccs = t.column("cc").to_pylist() if "cc" in names else ["US"] * len(ids)
                rows = zip(ids, t.column("name").to_pylist(), t.column("lat").to_pylist(), t.column("lng").to_pylist(), ccs)
            elif "fsq_place_id" in names:
                t = pq.read_table(f, columns=["fsq_place_id", "name", "latitude", "longitude", "country"])
                rows = zip(["fsq" + x[:7] for x in t.column("fsq_place_id").to_pylist()], t.column("name").to_pylist(), t.column("latitude").to_pylist(), t.column("longitude").to_pylist(), t.column("country").to_pylist())
            else: continue
            for i, n, la, lo, cc in rows:
                if i in want and n and la is not None and lo is not None:
                    geo[i] = [bare(n), round(la, 5), round(lo, 5), cc or "", removed[i]]; want.discard(i)
    except Exception as e:
        print("place files not read:", e)
    # 2. older published data in git (one-off back-fill)
    if "--history" in sys.argv and want:
        commits = subprocess.run(["git", "-C", REPO, "log", "--format=%H", "--since=2026-10-01", "--", "data/cafes"], capture_output=True, text=True).stdout.split()
        for h in commits[:: max(1, len(commits) // 14)] + commits[-1:]:
            files = subprocess.run(["git", "-C", REPO, "ls-tree", "--name-only", h, "data/cafes/"], capture_output=True, text=True).stdout.split()
            for p in files:
                try: data = json.loads(subprocess.run(["git", "-C", REPO, "show", f"{h}:{p}"], capture_output=True).stdout.decode("utf-8", "replace"))
                except Exception: continue
                for c in data:
                    if c.get("id") in want and c.get("lat") is not None:
                        geo[c["id"]] = [bare(c["name"]), round(c["lat"], 5), round(c["lng"], 5), c.get("cc") or "US", removed[c["id"]]]; want.discard(c["id"])
            print(h[:7], "still without a location:", len(want), flush=True)
            if not want: break
    for i in geo:
        if i in removed: geo[i][4] = removed[i]
    json.dump(geo, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"removed venues: {len(removed)}; with a location on file: {len(geo)}; no location: {len(set(removed) - set(geo))}")


if __name__ == "__main__":
    main()
