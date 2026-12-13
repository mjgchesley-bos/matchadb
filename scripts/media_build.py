"""Photo library: catalogue + web copies of the owner's licensed Adobe Stock downloads.

Originals and the information read from each file (adobe-metadata.json) live OUTSIDE the repo in C:/Users/mjgch/projects/matchadb-photos/.
Writes public/images/lib/<slug>-{700,1600}.webp, data/media-library.json (every asset, used or not) and src/lib/media.json (what pages need).
  python scripts/media_build.py
Note: the "country" inside an Adobe file is the uploader's country, NOT where the picture was taken. `place` is set only when the
picture's own title names it.
"""
import json, os
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 400_000_000
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = "C:/Users/mjgch/projects/matchadb-photos"
# Adobe id: slug, our label, category, place (from the title only), vertical focus 0-100 for wide banners, homepage rank
P = {
 "494541199": ("tea-fields-fuji", "Tea fields below Mount Fuji", "tea farm", "Japan, Mount Fuji", 45, 1),
 "2234169404": ("cafe-laptop-terrace", "Woman working on a café terrace with an iced matcha", "café and people", "", 55, 2),
 "459593593": ("barista-pour-glass", "Barista pouring matcha over milk", "barista and drinks", "", 55, 3),
 "332771700": ("bowl-whisk-dark", "Bowl, whisk and powder on dark wood", "still life", "", 50, 4),
 "499827968": ("fresh-leaves-hands", "Hands holding fresh tea leaves", "tea farm", "", 60, 5),
 "719923926": ("tea-room-friends", "Three women in kimono sharing matcha", "tea ceremony", "", 45, 6),
 "293901645": ("farmhouse-terraces", "Farmhouse above tea terraces", "tea farm", "", 55, 7),
 "2222725082": ("barista-whisking", "Barista whisking behind a counter", "barista and drinks", "", 50, 8),
 "265237090": ("fuji-pagoda-blossom", "Chureito pagoda and Mount Fuji in blossom", "Japan places", "Japan, Fujiyoshida", 40, 9),
 "2082431948": ("sifting-powder", "Sifting matcha into a glass pitcher", "preparation", "", 50, 10),
 "481303825": ("tokyo-aerial", "Tokyo from the air", "Japan places", "Japan, Tokyo", 60, 0),
 "2011652684": ("uji-byodoin", "Byodo-in temple and pond in Uji", "Japan places", "Japan, Uji", 45, 0),
 "2201575815": ("uji-river-tins", "Two tea tins beside the Uji river", "Japan places", "Japan, Uji", 70, 0),
 "363455111": ("boseong-fields", "Green tea terraces in Boseong", "tea farm", "South Korea, Boseong", 60, 0),
 "109498395": ("picking-basket", "Hand picking tea into a basket", "tea farm", "Japan", 45, 0),
 "2162992103": ("cafe-smile", "Smiling woman with an iced matcha latte", "café and people", "", 45, 0),
 "2050016955": ("barista-team", "Café staff finishing an iced matcha", "barista and drinks", "", 60, 0),
 "319949723": ("barista-lids", "Barista closing lids on iced matcha drinks", "barista and drinks", "", 55, 0),
 "322716290": ("pour-counter", "Pouring matcha at a café counter", "barista and drinks", "", 45, 0),
 "286045485": ("pour-iced-latte", "Pouring whisked matcha into an iced latte", "barista and drinks", "", 45, 0),
 "2166877638": ("pour-wooden-stand", "Pouring matcha into a glass of milk", "barista and drinks", "", 55, 0),
 "164015299": ("ceremony-garden", "Tea ceremony set outdoors with blossom", "tea ceremony", "", 55, 0),
 "719930386": ("tea-room-table", "Tea ceremony in a tatami room", "tea ceremony", "", 45, 0),
 "189169784": ("scoop-into-bowl", "Scooping matcha into a bowl", "preparation", "", 55, 0),
 "266729192": ("whisking-close", "Whisking matcha in a spouted bowl", "preparation", "", 55, 0),
 "1786643644": ("scooping-gloves", "Gloved hands measuring powder through a sieve", "preparation", "", 40, 0),
 "396763410": ("open-tin", "Open tin of powder on white", "powder and tools", "", 50, 0),
 "167470446": ("tin-from-above", "Tin of matcha seen from above", "powder and tools", "", 50, 0),
 "2101933585": ("tin-on-wood", "Open tin of matcha on a wooden board", "powder and tools", "", 50, 0),
 "100743615": ("tools-flatlay", "Whisk, scoop, powder and bowl from above", "powder and tools", "", 62, 0),
 "2093990815": ("pouch-bowl", "Plain green pouch with a bowl of powder", "packaging", "", 55, 0),
 "159145290": ("spoon-powder", "Wooden spoon heaped with powder", "powder and tools", "", 50, 0),
 "283770391": ("bowl-whisk-slate", "Powder, whisk and bowl on a wooden table", "still life", "", 65, 0),
 "427073031": ("whisk-burst", "Whisk throwing powder on black", "still life", "", 50, 0),
 "448930250": ("powder-on-slate", "Wide still life of powder and tools on slate", "still life", "", 50, 0),
}
# pictures that have a place on the site today (web copies are made only for these)
USE = {
 "tea-fields-fuji": ["home rotation", "Shizuoka prefecture and region pages"], "cafe-laptop-terrace": ["home rotation", "account page", "café pages by country (some)"],
 "barista-pour-glass": ["home rotation", "café pages by country (some)"], "bowl-whisk-dark": ["home rotation", "research topics"],
 "fresh-leaves-hands": ["home rotation", "cultivars", "other Japanese prefectures"], "tea-room-friends": ["home rotation", "other Japanese prefectures"],
 "farmhouse-terraces": ["home rotation", "wholesale", "regions"], "barista-whisking": ["home rotation", "café pages by country (some)"],
 "fuji-pagoda-blossom": ["home rotation", "Japan café page", "Yamanashi", "searches for Japan"], "sifting-powder": ["home rotation"],
 "tokyo-aerial": ["Tokyo pages and searches"], "uji-byodoin": ["Uji and Kyoto prefecture pages and searches"],
 "boseong-fields": ["South Korea pages, region and searches"], "picking-basket": ["producers", "other Japanese prefectures"],
 "cafe-smile": ["café countries index", "café pages by country (some)"], "barista-team": ["For businesses", "café pages by country (some)"], "barista-lids": ["café pages by country (some)"],
 "pour-counter": ["café pages by country (some)"], "pour-iced-latte": ["café pages by country (some)"], "ceremony-garden": ["events"],
 "tea-room-table": ["Kyoto city page and searches"], "scoop-into-bowl": ["guides"], "whisking-close": ["research"], "open-tin": ["about"],
 "tools-flatlay": ["news"], "tin-on-wood": ["compare products"],
}
VIDEOS = {
 "340321101": ("Drone view of pickers in a tea field", "tea farm"), "519024450": ("Hands whisking matcha in a bowl", "preparation"),
 "769283240": ("Sifter, powder and whisk on marble (tall)", "powder and tools"), "1223155599": ("Woman with a laptop and iced matcha", "café and people"),
 "769283412": ("Iced matcha with whipped cream (tall)", "barista and drinks"), "605987864": ("Opening a tin of matcha", "powder and tools"),
 "1782038537": ("Stirring an iced matcha on a windowsill (tall)", "barista and drinks"), "769266238": ("Sifting matcha over a dish (tall)", "preparation"),
 "204464295": ("Close-up of matcha powder", "powder and tools"),
}


def main():
    meta = json.load(open(f"{SRC}/adobe-metadata.json", encoding="utf-8"))
    out = os.path.join(ROOT, "public", "images", "lib")
    os.makedirs(out, exist_ok=True)
    lib, web = [], {}
    for aid, (slug, label, cat, place, focus, rank) in P.items():
        m = meta[aid]
        rec = {"adobeId": aid, "kind": "photo", "slug": slug, "label": label, "category": cat, "place": place, "homeRank": rank or None,
               "usedOn": USE.get(slug, []), "licence": "Adobe Stock, downloaded by the owner", "file": m["file"], "downloaded": m["downloaded"],
               "width": m.get("w"), "height": m.get("h"), "adobeTitle": m.get("title", ""), "creator": m.get("creator") or m.get("artist", ""),
               "uploaderCountry": m.get("country", ""), "keywords": m.get("keywords", [])}
        lib.append(rec)
        if slug not in USE: continue
        im = ImageOps.exif_transpose(Image.open(f"{SRC}/originals/AdobeStock_{aid}.jpeg")).convert("RGB")
        if slug == "scooping-gloves": im = im.crop((0, 0, int(im.width * .72), int(im.height * .81)))
        if im.height > im.width:  # tall originals: keep a 4:3 slice around the focus point
            h = im.width * 3 // 4; top = max(0, min(im.height - h, int(im.height * focus / 100) - h // 2)); im = im.crop((0, top, im.width, top + h))
        for w in (700, 1600):
            im.resize((w, round(w * im.height / im.width)), Image.LANCZOS).save(f"{out}/{slug}-{w}.webp", "WEBP", quality=76, method=6)
        web[slug] = {"w": 1600, "h": round(1600 * im.height / im.width), "focus": focus}
    for aid, (label, cat) in VIDEOS.items():
        m = meta[aid]
        lib.append({"adobeId": aid, "kind": "video", "label": label, "category": cat, "usedOn": [], "status": "preview copy only (700 px): download the full-size file before using",
                    "file": m["file"], "downloaded": m["downloaded"], "bytes": m["bytes"]})
    json.dump(lib, open(os.path.join(ROOT, "data", "media-library.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(web, open(os.path.join(ROOT, "src", "lib", "media.json"), "w", encoding="utf-8"), indent=1)
    print(len(lib), "assets catalogued;", len(web), "photos on the site;", sum(os.path.getsize(f"{out}/{f}") for f in os.listdir(out)) // 1024, "KB")


if __name__ == "__main__":
    main()
