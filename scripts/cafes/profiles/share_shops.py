"""One website, one online shop (2026-12-06, owner: Medici Roasting's matcha shop showed on 2 of its 5 Austin pages).
A café's own online shop belongs to the whole business, so every listed location on the same website shows it. Copies `shop` from a researched profile
to the other listed cafés on the same website (a shared platform such as Instagram or Square is never treated as one website) and adds them to the
"take home" list the Matcha map's Shop filter reads. Safe to re-run; a location's own `shop` is never replaced."""
import glob, io, json, os, re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
SHARED = re.compile(r"instagram|facebook|toasttab|squareup|square\.site|foodora|chownow|onelink|linktr|ubereats|doordash|grubhub|google|yelp|wixsite|weebly|business\.site|godaddysites|shopinfo|jimdo|fc2|ameblo|tabelog|hotpepper|gnavi|retty|ocnk|base\.shop|thebase|stores\.jp|studio\.site|peraichi|wordpress\.com|blogspot", re.I)
host = lambda u: re.sub(r"^www\.", "", re.sub(r"^https?://", "", str(u or "").lower()).split("/")[0])
C = {c["id"]: c for f in glob.glob(ROOT + "/data/cafes/*.json") for c in json.load(io.open(f, encoding="utf-8")) if isinstance(c, dict)}
by = {}
for i, c in C.items():
    h = host(c.get("url"))
    if h and not SHARED.search(h): by.setdefault(h, []).append(i)
pf = ROOT + "/data/cafe-profiles.json"; tf = ROOT + "/public/data/take-home.json"
P = json.load(io.open(pf, encoding="utf-8")); T = json.load(io.open(tf, encoding="utf-8")); T0 = set(T)
n = 0
for i, p in list(P.items()):
    if not p.get("shop") or i not in C or p.get("shopFrom"): continue
    h = host(C[i].get("url"))
    for s in by.get(h, []):
        if s == i or P.get(s, {}).get("shop"): continue
        P.setdefault(s, {})["shop"] = p["shop"]; P[s]["shopFrom"] = h; n += 1
        if s not in T0: T.append(s)
json.dump(P, io.open(pf, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
json.dump(T, io.open(tf, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("shops copied to", n, "more locations; take-home list", len(T0), "->", len(T))
