"""Find brand logos that vanish on the white logo chip (white or near-white artwork on a transparent background), the way Heapwell's did.
Lists every file where most of the visible artwork is near-white and src/lib/logos.ts doesn't already flip it. Run after adding logos:
    python scripts/check-logos.py
"""
import json, re, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.stdout.reconfigure(encoding="utf-8")
logos = json.load(open(ROOT / "src/lib/brand-logos.json", encoding="utf-8"))
ts = (ROOT / "src/lib/logos.ts").read_text(encoding="utf-8")
flipped = set(re.findall(r'"([a-z0-9-]+)"', ts[ts.index("const NEEDS_INVERT"): ts.index("]);", ts.index("const NEEDS_INVERT"))]))
# looked at by eye: white fill inside dark outlines, clear on white
SEEN_OK = {"fkro-matcha", "wakokoro-tea"}
bad = []
for slug, v in logos.items():
    f = ROOT / "public/logos" / v["file"]
    if f.suffix.lower() == ".svg" or not f.exists():
        continue
    im = Image.open(f).convert("RGBA")
    im.thumbnail((400, 400))
    px = [p for p in getattr(im, 'get_flattened_data', im.getdata)() if p[3] > 128]
    if not px:
        bad.append((slug, v["file"], "nothing visible"))
        continue
    pale = sum(1 for r, g, b, a in px if min(r, g, b) > 225) / len(px)
    see_through = 1 - len(px) / (im.width * im.height)
    # an opaque picture with a white background is fine; white artwork floating on transparency is not
    if pale > 0.55 and see_through > 0.2 and slug not in flipped and slug not in SEEN_OK:
        bad.append((slug, v["file"], f"{pale:.0%} of the artwork is near-white on a transparent background"))
for b in bad:
    print(*b, sep="  ")
print(f"checked {len(logos)} logos; {len(bad)} would be hard to see")
