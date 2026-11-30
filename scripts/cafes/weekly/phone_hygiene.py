"""Phone numbers we must not publish. A wrong number sends a stranger the café's calls, so a missing phone always beats a doubtful one.

apply(cafes) blanks c["phone"] when
  1. the number is on the block list (data/blocked-phones.json: someone told us it is theirs, not the café's). Applies even if the café's own website prints it.
  2. it is obviously fake (one or two repeated digits, or a counting sequence).
  3. the same number sits on businesses that look unrelated (no shared name word, not one shared website) at different street addresses.
The block list stores only SHA-256 hashes of the last 9 digits, never the numbers (they can be private people's).
To block a number:  python phone_hygiene.py block <café id carrying it> "why"
"""
import collections, datetime, hashlib, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
BLOCK_FILE = os.path.join(REPO, "data", "blocked-phones.json")
STOP = {"cafe", "café", "coffee", "the", "and", "tea", "matcha", "shop", "bar", "house", "co", "le", "la", "de", "du"}

def key(p):
    return re.sub(r"\D", "", p or "")[-9:]

def digest(p):
    return hashlib.sha256(key(p).encode()).hexdigest()

def blocked():
    if not os.path.exists(BLOCK_FILE): return set()
    return {x["sha256"] for x in json.load(open(BLOCK_FILE, encoding="utf-8"))["blocked"]}

def _core(name):
    return {w for w in re.split(r"[^\w]+", re.sub(r"\(.*?\)", "", (name or "").lower())) if len(w) > 1 and w not in STOP}

def _host(u):
    return re.sub(r"^https?://(www\.)?", "", (u or "").lower()).split("/")[0]

def _street(a):
    return re.sub(r"\W+", "", (a or "").lower())[:24]

def apply(cafes):
    deny = blocked()
    n = collections.Counter()
    groups = collections.defaultdict(list)
    for c in cafes:
        p = c.get("phone")
        if not p: continue
        k = key(p)
        if digest(p) in deny: c["phone"] = None; n["blocked"] += 1
        elif len(k) >= 7 and (len(set(k)) <= 2 or k in ("123456789", "234567890", "012345678")): c["phone"] = None; n["fake"] += 1
        elif len(k) >= 8: groups[k].append(c)
    for g in groups.values():
        if len(g) < 2: continue
        names = [_core(x["name"]) for x in g]
        related = bool(names[0]) and all(names[0] & other for other in names[1:])
        one_site = len({_host(x.get("url")) for x in g} - {""}) == 1
        same_place = len({_street(x.get("address")) for x in g}) == 1
        if not (related or one_site or same_place):
            for x in g: x["phone"] = None; n["shared by unrelated businesses"] += 1
    return dict(n)

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    import glob
    if len(sys.argv) >= 4 and sys.argv[1] == "block":
        cid, why = sys.argv[2], sys.argv[3]
        num = next((c.get("phone") for f in glob.glob(f"{REPO}/data/cafes/*.json") for c in json.load(open(f, encoding="utf-8")) if c["id"] == cid), None)
        if not num: raise SystemExit("that café has no phone to block")
        d = json.load(open(BLOCK_FILE, encoding="utf-8")) if os.path.exists(BLOCK_FILE) else {"blocked": []}
        if digest(num) not in {x["sha256"] for x in d["blocked"]}:
            d["blocked"].append({"sha256": digest(num), "added": str(datetime.date.today()), "why": why})
            json.dump(d, open(BLOCK_FILE, "w", encoding="utf-8"), indent=1)
        print("blocked")
    elif len(sys.argv) >= 2 and sys.argv[1] == "apply":
        files = {f: json.load(open(f, encoding="utf-8")) for f in glob.glob(f"{REPO}/data/cafes/*.json")}
        before = {c["id"]: c.get("phone") for L in files.values() for c in L}
        print(apply([c for L in files.values() for c in L]))
        for f, L in files.items():
            if any(c.get("phone") != before[c["id"]] for c in L):
                json.dump(L, open(f, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
    else:
        print(__doc__)
