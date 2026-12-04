"""Homepage photo loop: turn the licensed originals into the sizes the site serves.

The ten photos are Adobe Stock standard-licence downloads (owner's account, 2026-12-04; licence history is in that account).
Originals stay OUT of the repo, in C:/Users/mjgch/projects/matchadb-photos/originals. This writes public/images/hero-loop/<name>-1200.webp
and <name>-700.webp, cropped to the hero box's 4:3 shape. `box` is the part kept, as fractions of the original (left, top, right, bottom);
None = centred. Photo 2 is cropped to leave out a café's logo on a tray at the bottom right.
  python scripts/hero_photos.py [--sheet]     --sheet also writes C:/temp/adobe/crops.jpg to check the crops by eye
"""
import os, sys
from PIL import Image, ImageDraw

SRC = "C:/Users/mjgch/projects/matchadb-photos/originals"
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(REPO, "public", "images", "hero-loop")
# name on the site, Adobe Stock id, crop box
PHOTOS = [
    ("bowl-whisk", 332771700, None),
    ("farmhouse-terraces", 293901645, None),
    ("pour-iced-latte", 286045485, None),
    ("picking-basket", 109498395, None),
    ("sifting-powder", 2082431948, None),
    ("fuji-tea-rows", 494541199, None),
    ("pour-whisks-counter", 322716290, None),
    ("open-tin", 396763410, None),
    ("scooping-gloves", 1786643644, (0.0, 0.0, 0.72, 0.81)),
]


def crop(im, box):
    w, h = im.size
    if box:
        l, t, r, b = box
        im = im.crop((int(l * w), int(t * h), int(r * w), int(b * h)))
        w, h = im.size
    want = 4 / 3
    if w / h > want:
        nw = int(h * want); x = (w - nw) // 2
        return im.crop((x, 0, x + nw, h))
    nh = int(w / want); y = (h - nh) // 2
    return im.crop((0, y, w, y + nh))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    thumbs = []
    for name, sid, box in PHOTOS:
        im = crop(Image.open(f"{SRC}/AdobeStock_{sid}.jpeg").convert("RGB"), box)
        for wpx in (1200, 700):
            out = im.resize((wpx, wpx * 3 // 4), Image.LANCZOS)
            p = os.path.join(OUT, f"{name}-{wpx}.webp")
            out.save(p, "WEBP", quality=78, method=6)
            print(f"{name}-{wpx}.webp", os.path.getsize(p) // 1024, "KB")
        thumbs.append((name, im.resize((400, 300))))
    # the one wide photo, uncropped, as the homepage banner under the numbers bar
    wide = Image.open(f"{SRC}/AdobeStock_448930250.jpeg").convert("RGB")
    for wpx in (1800, 900):
        p = os.path.join(OUT, f"banner-powder-on-slate-{wpx}.webp")
        wide.resize((wpx, round(wpx * wide.height / wide.width)), Image.LANCZOS).save(p, "WEBP", quality=78, method=6)
        print(os.path.basename(p), os.path.getsize(p) // 1024, "KB")
    if "--sheet" in sys.argv:
        sheet = Image.new("RGB", (400 * 5, 320 * 2), "white"); d = ImageDraw.Draw(sheet)
        for i, (name, t) in enumerate(thumbs):
            x, y = (i % 5) * 400, (i // 5) * 320
            sheet.paste(t, (x, y + 20)); d.text((x + 4, y + 4), f"{i + 1}. {name}", fill="black")
        sheet.save("C:/temp/adobe/crops.jpg", quality=80)
