"""Merge manual_decisions.json (REMOVE / KEEP) into audit_ledger.json, which is the only list the rebuild reads.
Lives in the weekly pipeline so a removal made by hand can never be lost at the next rebuild."""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))


def sync(here=HERE, verbose=True):
    lp, mp = os.path.join(here, "audit_ledger.json"), os.path.join(here, "manual_decisions.json")
    doc = json.load(open(lp, encoding="utf-8"))
    led = doc["decisions"]
    changed = 0
    for i, v in json.load(open(mp, encoding="utf-8")).items():
        old = led.get(i)
        # a hand decision wins unless the ledger holds a strictly newer one
        if old != v and (not old or str(v.get("at", "")) >= str(old.get("at", ""))):
            led[i] = v
            changed += 1
    if changed:
        json.dump(doc, open(lp, "w", encoding="utf-8"), ensure_ascii=True, separators=(",", ":"))
    if verbose:
        print(f"ledger sync: {changed} hand decisions merged; ledger {len(led)}")
    return changed


if __name__ == "__main__":
    sys.exit(0 if sync() >= 0 else 1)
