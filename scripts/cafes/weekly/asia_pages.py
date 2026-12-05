"""Asia and Oceania cafés (Japan has its own readers): menu items with prices, and opening hours, from the café's own website, as written.

2026-12-05: the same job eu_pages.py does for Europe, whose rules all apply (visible text only, own website only, names and prices never
descriptions, a whole week or no hours, nothing translated). This file only teaches that reader the region's currencies, number styles,
day names and menu words. Australia is the largest audience (Source: Google Search Console, 5 Nov - 2 Dec 2026): about 5,200 searches
there asked for a menu.

  python asia_pages.py [--workers 24] [--sample N] [--ids a,b] [--max-age 60]   crawl (appends to C:/temp/asia/pages.jsonl), writes data/
  python asia_pages.py --finish                                                  only rewrite data/ap-menus.json + data/ap-hours.json
  python asia_pages.py --url https://... [--cc AU]                               read one page and print what would be kept
"""
import argparse, concurrent.futures as cf, datetime, io, json, os, random, re, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import eu_pages as E

E.LOG = "C:/temp/asia/pages.jsonl"
E.OUT_MENU, E.OUT_HOURS = f"{E.REPO}/data/ap-menus.json", f"{E.REPO}/data/ap-hours.json"
E.CC = "AUS NZL KOR THA VNM SGP PHL MYS IDN KHM HKG TWN BRN LAO".split()
E.LANG = {"AU": "en-AU", "NZ": "en-NZ", "SG": "en", "PH": "en", "MY": "en", "BN": "en", "KR": "ko", "TH": "th", "VN": "vi", "ID": "id", "KH": "en", "HK": "zh-HK", "TW": "zh-TW", "LA": "en"}

# ---------- prices ----------
SYM = r"(?:A\$|NZ\$|S\$|SG\$|HK\$|NT\$|AU\$|\$|₩|원|฿|THB|บาท|\.-|₫|VNĐ|VND|đ|RM|₱|PHP|Php|P(?=\d)|Rp\.?|IDR|KRW|MYR|SGD|AUD|NZD|USD)"
AMT = r"(?:\d{1,3}(?:[,.]\d{3})+|\d{1,6})(?:\.\d{1,2})?(?:\s?[kK](?![A-Za-z]))?"
E.PRICE = re.compile(
    rf"(?<![\w.,])(?:{SYM}\s?{AMT}(?![\d])|{AMT}\s?(?:{SYM})(?![A-Za-z])"
    r"|\d{1,3}[,.]\d{3}(?![\d.,])"                                              # 5,500 / 45.000 without a sign
    r"|\d{2,3}\s?[kK](?![A-Za-z\d])"                                            # 45k
    r"|\d{1,2}\.\d{2}(?![\d.,%:hH]|\s?(?:am|pm|l\b|ml\b|g\b|kg\b|km\b))"
    r"|(?:(?<=\s)|^)\d{1,2}\.[05](?=\s*(?:$|[/|])))"                            # 6.5
)
# Thai and Philippine menus usually write the bare number ("120"), alone on its line or at its end
BARE = re.compile(E.PRICE.pattern + r"|(?:(?<=\s)|^)(?:[4-9]\d|[1-4]\d\d)(?=\s*(?:$|[/|]))")
LIMIT = {"AU": (1.5, 90), "NZ": (1.5, 90), "SG": (1.5, 90), "BN": (1.5, 60), "MY": (2, 150), "TH": (20, 900), "PH": (30, 900), "VN": (10000, 400000),
         "ID": (5000, 300000), "KR": (1.8, 40000), "KH": (1, 40000), "HK": (10, 400), "TW": (20, 800), "LA": (1, 200000)}
E.LIMIT = LIMIT


def value(price):
    m = re.search(r"(\d{1,3}(?:[,.]\d{3})+(?!\d)|\d+(?:\.\d{1,2})?)(\s?[kK](?![A-Za-z]))?", price)
    if not m: return 0.0
    n = m.group(1)
    if re.fullmatch(r"\d{1,3}(?:[,.]\d{3})+", n): n = re.sub(r"[,.]", "", n)
    return float(n) * (1000 if m.group(2) else 1)


E.value = value

# ---------- days and hours ----------
MORE_DAYS = [  # Monday..Sunday: Korean, Thai, Vietnamese, Indonesian/Malay, Chinese
    r"월요일|월|จันทร์|วันจันทร์|จ\.|thứ 2|thứ hai|t2|senin|isnin|星期一|週一|周一",
    r"화요일|화|อังคาร|วันอังคาร|อ\.|thứ 3|thứ ba|t3|selasa|星期二|週二|周二",
    r"수요일|수|พุธ|วันพุธ|พ\.|thứ 4|thứ tư|t4|rabu|星期三|週三|周三",
    r"목요일|목|พฤหัสบดี|พฤหัส|วันพฤหัสบดี|พฤ\.|thứ 5|thứ năm|t5|kamis|khamis|星期四|週四|周四",
    r"금요일|금|ศุกร์|วันศุกร์|ศ\.|thứ 6|thứ sáu|t6|jumat|jumaat|星期五|週五|周五",
    r"토요일|토|เสาร์|วันเสาร์|ส\.|thứ 7|thứ bảy|t7|sabtu|星期六|週六|周六",
    r"일요일|일|อาทิตย์|วันอาทิตย์|อา\.|chủ nhật|cn|minggu|ahad|星期日|星期天|週日|周日",
]
ENGLISH = [r"mondays?|mon", r"tuesdays?|tues?", r"wednesdays?|weds?", r"thursdays?|thu(?:rs?)?", r"fridays?|fri", r"saturdays?|sat", r"sundays?|sun"]
# only English and the region's own languages: European two-letter day names ("do", "so", "di") are ordinary words here
E.DAYS = [f"{a}|{b}" for a, b in zip(ENGLISH, MORE_DAYS)]
E.DAY_ANY = re.compile(r"(?<![A-Za-z])(?:" + "|".join(f"(?P<d{i}>{d})" for i, d in enumerate(E.DAYS)) + r")(?![A-Za-z])\.?", re.I)
E.EVERY = re.compile(r"(?i)\b(?:every ?day|daily|7 days|setiap hari|hàng ngày|hằng ngày|tất cả các ngày)\b|매일|연중무휴|ทุกวัน|每天|每日")
E.CLOSED = re.compile(r"(?i)\b(?:closed|tutup|đóng cửa|nghỉ)\b|휴무|정기휴일|ปิด|公休|休息")
E.SEPARATOR = re.compile(r"[-–—~〜]|\bto\b|\bđến\b|\bsampai\b|\bhingga\b|ถึง|부터|至")
CLK = r"(?:[01]?\d|2[0-4])(?:\s?[:.h]\s?[0-5]\d)?(?:\s?(?:h|น\.|a\.?m\.?|p\.?m\.?))?"
E.RANGE = re.compile(rf"(?<![\d.,]){CLK}\s*(?:[-–—~〜]+|\bto\b|\btill?\b|\buntil\b|\bđến\b)\s*{CLK}(?![\d])", re.I)
E.OTHER_HOURS = re.compile(r"(?i)kitchen|deliver|brunch|breakfast|lunch|happy hour|christmas|easter|holiday|summer|winter|phone|collection|takeaway|take-away|주방|라스트 ?오더|공휴일")
E.NOTICE_LINE = re.compile(r"(?i)\b20\d\d\b|will be closed|we respond|enquir|good friday|christmas|easter|anzac|australia day|waitangi|lunar|hari raya|ramadan|songkran|\btết\b|\b\d{1,2}(?:st|nd|rd|th)\b")

# ---------- words ----------
E.MENU_LINK = re.compile(E.MENU_LINK.pattern + r"|메뉴|เมนู|thực đơn|đồ uống|minuman|菜單|餐牌", re.I)
E.INFO_LINK = re.compile(E.INFO_LINK.pattern + r"|오시는|매장|ติดต่อ|liên hệ|hubungi|lokasi|聯絡|门店|門市", re.I)
E.SHOP_PAGE = re.compile(E.SHOP_PAGE.pattern + r"|장바구니|หยิบใส่ตะกร้า|thêm vào giỏ|keranjang|加入購物車", re.I)
E.NOT_OWN = re.compile(E.NOT_OWN.pattern + r"|grab\.|foodpanda|gofood|gojek|shopee|tokopedia|lazada|naver\.|kakao|daum\.|tistory|modoo\.at|menulog|doordash|broadsheet|zomato|mryum|meandu|hungryhungry|nowbookit|wongnai|foody\.vn|chope|eatigo", re.I)
E.NOT_ITEM = re.compile(E.NOT_ITEM.pattern + r"|surcharge|weekend|public holiday|\bgst\b|\bcard\b|\bfee\b")


# ---------- lines this region's menus add ----------
# "VG GF DF 18.00": dietary codes are not a name. A codes-only line is dropped, codes before a price are dropped, so the name above is used.
CODE = r"(?:\(?(?:vg|vgo|veo|ve|v|gf|gfo|df|dfo|nf|pb|veg|vegan|n|h)\)?\*?[\s,/|]*)+"
CODES_ONLY = re.compile(rf"(?i)^{CODE}$")
CODES_PRICE = re.compile(rf"(?i)^{CODE}(?=\$?\d)")
_read, _good = E.read_items, E.good_name
# opening hours, labels and notes that are not things to order
JUNK = re.compile(r"(?i)^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?(?:\s*(?:to|&|and|-|–)\s*(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?)?$|open \d days|^origin\b|milk alternative|price range|quick buy|^cold only|^hot only|surcharge|^main only|^option \d|งดจำหน่าย")


def read_items(lines, cc):
    kept = [CODES_PRICE.sub("", l) for l in lines if not CODES_ONLY.match(l)]
    items, bad = _read(kept, cc)
    return [x for x in items if not JUNK.search(x[1]) and not JUNK.search(x[0])], bad


E.read_items = read_items
E.good_name = lambda n: "x" if JUNK.search(n) or CODES_ONLY.match(n) else _good(n)

# a page of things to take home is a shop, not a menu
SHOP_PATH = re.compile(r"(?i)/(?:collections?|products?|shop|store)(?:/|$)")
WARES = re.compile(r"(?i)\b(?:\d+\s?(?:kg|kilo|ml|l)|kilo|blend|bottle|cup|mug|coaster|plate|bowl set|flask|bag|beans|sponge|tumbler|jug|straw|tin)\b")
_finish = E.finish


def finish():
    _finish()
    menus = json.load(io.open(E.OUT_MENU, encoding="utf-8"))
    keep = {i: v for i, v in menus.items()
            if not SHOP_PATH.search(re.sub(r"^https?://[^/]+", "", v["u"])) and sum(bool(WARES.search(x[1])) for x in v["i"]) <= 0.25 * len(v["i"])}
    with io.open(E.OUT_MENU, "w", encoding="utf-8", newline="\n") as f:
        json.dump(keep, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    print(f"shop pages left out: {len(menus) - len(keep)}; menus kept: {len(keep)}")


PLAIN, _check = E.PRICE, E.check


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=24); ap.add_argument("--sample", type=int, default=0); ap.add_argument("--ids", default="")
    ap.add_argument("--max-age", type=int, default=60); ap.add_argument("--finish", action="store_true"); ap.add_argument("--url", default="")
    ap.add_argument("--cc", default="AU"); ap.add_argument("--no-bar", action="store_true")
    a = ap.parse_args()
    if a.url:
        got = E.page_data(a.url, E.LANG.get(a.cc, "en"))
        if not got: sys.exit("did not load")
        E.PRICE = BARE if a.cc in ("TH", "PH") else PLAIN
        items, bad = E.read_items(got[0], a.cc)
        print("shop page:", got[3], "| not kept:", dict(bad))
        for x in items: print("  ", x)
        print("hours:", [t for t, _ in E.hour_blocks(got[1])])
        sys.exit()
    os.makedirs(os.path.dirname(E.LOG), exist_ok=True)
    if not a.finish:
        cut = (datetime.date.today() - datetime.timedelta(days=a.max_age)).isoformat()
        done = {i for i, r in E.read_log().items() if r["d"] >= cut and not r["s"].startswith("error")}
        every = [c for c in E.cafes() if E.eligible(c)]
        todo = [c for c in every if c["id"] not in done]
        if a.ids: todo = [c for c in every if c["id"] in set(a.ids.split(","))]
        if a.sample: random.seed(5); todo = random.sample(todo, min(a.sample, len(todo)))
        random.Random(1).shuffle(todo)
        # the price pattern is a module setting, so the bare-number countries are read in their own pass
        print("to read:", len(todo), "| already read:", len(done)); n = m = h = 0
        t0 = time.time()
        with io.open(E.LOG, "a", encoding="utf-8") as log:
            for pattern, group in ((PLAIN, [c for c in todo if c["cc"] not in ("TH", "PH")]), (BARE, [c for c in todo if c["cc"] in ("TH", "PH")])):
                E.PRICE = pattern
                with cf.ThreadPoolExecutor(a.workers) as ex:
                    for r in ex.map(_check, group):
                        log.write(json.dumps(r, ensure_ascii=False) + "\n"); log.flush()
                        n += 1; m += bool(r.get("items")); h += bool(r.get("h"))
                        if n % 100 == 0:
                            print(f"{n}/{len(todo)}: {m} menus, {h} hours, {int(time.time() - t0)} s", flush=True)
                            if not a.no_bar:
                                subprocess.run([sys.executable, "-X", "utf8", "C:/temp/night2/bar.py", "ap1", "4", f"Reading cafe websites: {len(done) + n:,} of {len(every):,}; {m:,} menus, {h:,} sets of hours"], capture_output=True, timeout=20)
        print(f"done: {n} read, {m} menus, {h} hours")
    E.PRICE = PLAIN
    finish()
