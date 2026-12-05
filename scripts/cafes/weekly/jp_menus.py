"""Menus of Japanese cafés: item names and prices, read from the café's own website, as written.

2026-12-04: one in seven Google results we are shown for in Japan is a "店名 メニュー" search, and our café pages (whose titles say
メニュー) held only the lines that mention matcha. The owner approved a crawl for whole menus.

What is kept: the NAME of an item and its PRICE, exactly as the café's site writes them, with the heading they stand under.
What is not kept: descriptions, photos, any sentence. A name and a price are facts; the café's wording about them is the café's.
The page shows the source and the date beside the list and links to the café's own menu.

Accuracy rules:
  * only text a visitor can see (jp_hours.visible), only pages of the café's own site (the stored menu page, or pages its home page
    links to as メニュー / お品書き / ドリンク / フード ...), at most 4 pages a café
  * an item is a short name followed by a yen price (¥ or 円, 100-15,000). A name that is a sentence, a notice, a wage, a fee,
    a delivery charge or shop goods (缶, 袋, g入り ...) is dropped
  * a page that is an online shop (カートに入れる, 送料, 在庫) gives nothing: those are goods to post, not a café menu
  * fewer than 4 items is not a menu and is not shown
  * a website used by several listings is the brand's menu, not one shop's: kept, flagged "shared" so the page can say so
Polite: jp_hours.fetch (honest user agent, robots.txt via robots_rules, 1.5 s between requests to one site, 403/429 ends that site).
Each address is fetched once a run however many cafés share it. Resumable.

  python jp_menus.py [--workers 16] [--sample N] [--max-age 60] [--ids a,b]   crawl (appends to C:/temp/jp/menus.jsonl), then writes data/jp-menus.json
  python jp_menus.py --finish                                                  only rewrite data/jp-menus.json from the log
  python jp_menus.py --url https://...                                         read one page and print what would be kept
"""
import argparse, collections, concurrent.futures as cf, datetime, io, json, os, re, subprocess, sys, threading, time, unicodedata
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import jp_hours as H
from bs4 import BeautifulSoup, Comment

OUT = f"{REPO}/data/jp-menus.json"
LOG = "C:/temp/jp/menus.jsonl"
MAX_PAGES, MAX_ITEMS, MIN_ITEMS = 4, 60, 4

# Links worth following for a menu. "shop" and "store" are left out on purpose: in Japan they are the online shop or the branch list.
MENU_LINK = re.compile(r"メニュー|お品書き|品書|おしながき|ドリンク|フード|スイーツ|デザート|甘味|喫茶|ランチ|モーニング|お食事|お料理|menu|drink|food|sweets|dessert|lunch|morning|cafe", re.I)
NOT_MENU_LINK = re.compile(r"cart|basket|login|mypage|contact|recruit|news|blog|privacy|policy|law|tokushoho|特定商取引|お知らせ|採用|求人|お問い?合わせ|ブログ|通販|オンライン|online|ec\.|/item|/products?/|/category|ギフト|gift|instagram|facebook|twitter|line\.me", re.I)
# A page with these words sells goods by post. ("数量限定", "売り切れ" and "SOLD OUT" are café-menu words too and are not signs of a shop:
# with them in the rule, about 1,000 cafés were set aside as shops on the first full run.)
SHOP_PAGE = re.compile(r"カートに入れる|カートへ|買い物かご|買い物カゴ|ショッピングカート|add to cart|在庫あり|在庫切れ|在庫数|お届け日|配送料|送料無料|送料別|送料込|商品コード|商品番号|数量[:：]|個数[:：]|お気に入りに追加|レビューを", re.I)

# Addresses of shop software (Color Me Shop, BASE, Shopify, EC-CUBE ...): goods, never a café menu.
SHOP_URL = re.compile(r"[?&]mode=(?:cate|grp|srh)|[?&]pid=\d|/shopdetail/|/shopbrand/|/products/|/collections/|/onlineshop|/online-shop|/netshop|/ec/|/cart|/item/|/items/|/event/|/events/", re.I)

NUM = r"(?:\d{1,2},\d{3}|\d{3,5})"
PRICE = re.compile(rf"(?:[¥\\]\s?{NUM}(?:\s?円)?(?:\s?[-~〜]+(?!\s?[¥\d]))?|{NUM}\s?(?:円|yen|YEN|Yen))")
TAX = re.compile(r"^\s*(?:[\(（\[【]\s*(?:税込|税抜|税別|外税|内税|本体)[^\)）\]】]{0,14}[\)）\]】]|(?:税込|税抜|税別|\+税|＋税))")
# Not something a café serves: charges, wages, thresholds, notices.
BAD_NAME = re.compile(
    r"送料|配送|代引|手数料|合計|小計|以上|未満|以下|以内|割引|円引|値引|クーポン|ポイント|会員|年会費|入会|入場|入園|入館|拝観|駐車|予算|平均|時給|月給|日給|給与|賞与|交通費|資本金|売上|"
    r"税率|消費税|お支払|支払|キャンセル|予約金|席料|チャージ|サービス料|お一人様|お1人様|1名様|名様|につき|ごとに|毎に|当たり|あたり|まで|から|より|について|ください|下さい|ます|です|でした|ません|"
    r"お知らせ|ご注文|ご利用|ご購入|お買い上げ|購入|プレゼント|キャンペーン|期間|限定数|営業時間|定休|TEL|電話|〒|http|www\.|@|年\d|\d年|\d月|\d日|\d時|:\d\d|円(?!熟)")
# Goods to take home (the same idea as src/lib/cafe-snippet-ja.ts): a tin, a bag, a box, a weight, a count.
GOODS = re.compile(r"[大中小]缶|ステッカー|マグカップ|グッズ|キーホルダー|ポストカード|写経|\d\s?(?:g|ｇ|グラム|kg|ml入|本入|個入|枚入|袋入|包|p\b|P\b|パック|袋|缶|箱|ケース)|缶入|袋入|箱入|詰合|詰め合わせ|茶筅|茶碗|茶杓|茶器|急須|湯呑|Tシャツ|トートバッグ|ギフト|のし|ティーバッグ|リーフ\d|\d+g|お徳用|業務用|定期")
SIZE = re.compile(r"^(?:[SMLＳＭＬ]|小|中|大|並|特大|レギュラー|ラージ|スモール|ショート|トール|グランデ|Regular|Large|Small|Short|Tall|R|HOT|ICE|Hot|Ice|ホット|アイス|単品|セット|ハーフ|フル|グラス|ボトル|デカンタ|シングル|ダブル|1個|2個|3個|1本|2本|\d{1,2}\s?(?:個|本|枚|pc|pcs|P|ピース|カット|玉|人前|杯|パイント|貫|串|切れ?|ヶ|ケ|コ|合|号|pieces|piece)(?:\s?\([A-Za-z]+\))?|半本|半分|[·・]?\s?\d{1,2}\s?(?:pcs|pieces))(?:サイズ)?$", re.I)
LEAD = " \t:：/／】］]）)・|｜-–—>＞»●○◆◇■□▶▷★☆※＊*#.…‥~〜"
TRAIL = " \t:：/／【［[（(・|｜-–—…‥.。、,~〜→⇒"
LETTER = re.compile(r"[\u3040-\u30ff\u4e00-\u9fffA-Za-z]")
HEAD_OK = re.compile(r"[\u3040-\u30ff\u4e00-\u9fffA-Za-z]")
HEAD_GOODS = re.compile(r"グッズ|Souvenir|SOUVENIR|お土産|おみやげ|手土産|物販|販売|GOODS|Goods|お取り寄せ|通販|ギフト|GIFT|Gift|レンタル|貸切|料金|ご利用|システム")
HEAD_BAD = re.compile(r"提供時間|MENU CATEGORY|ほかにもいろいろ|テキスト|Text|お知らせ|NEWS|News|アクセス|店舗|営業|ACCESS|Access|INFORMATION|Information|インフォメーション|会社|採用|ブログ|BLOG|Blog|お問い?合わせ|CONTACT|Contact|ご予約|RESERVE|オンライン|ショップ|SHOP|Shop|商品|ギフト|送料|コンセプト|CONCEPT|ABOUT|About|について")
MARK = "§§H§§"

_pages, _plock = {}, threading.Lock()


def page_lines(url):
    """(lines a visitor can see with headings marked, links), fetched once a run. None when the page did not load."""
    with _plock:
        if url in _pages: return _pages[url]
    html = H.fetch(urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%~"))
    got = None
    if html:
        soup = BeautifulSoup(html, "html.parser")
        for t in soup(["script", "style", "noscript", "template", "head", "svg", "iframe", "nav", "footer", "form", "select", "button"]): t.decompose()
        for c in soup.find_all(string=lambda s: isinstance(s, Comment)): c.extract()
        for t in [t for t in soup.find_all(True) if t.has_attr("hidden") or re.search(r"display\s*:\s*none|visibility\s*:\s*hidden", str(t.get("style", "")), re.I)]:
            if not t.decomposed: t.decompose()
        links = [(str(a["href"]).strip(), a.get_text(" ", strip=True)) for a in BeautifulSoup(html, "html.parser").find_all("a", href=True)]
        for h in soup.find_all(["h1", "h2", "h3", "h4", "h5"]):
            txt = h.get_text(" ", strip=True)
            h.clear(); h.append("\n" + MARK + txt + "\n")
        for br in soup.find_all("br"): br.replace_with("\n")
        text = unicodedata.normalize("NFKC", soup.get_text("\n"))
        lines = [re.sub(r"[ \t\u3000]+", " ", re.sub(r"[\u200b-\u200f\u2060\ufeff]", "", l)).strip() for l in text.split("\n")]
        got = ([l for l in lines if l], links, bool(SHOP_PAGE.search(text)))
    with _plock: _pages[url] = got
    return got


def clean_name(s):
    s = s.strip(LEAD).rstrip(TRAIL).strip()
    s = re.sub(r"\s+", " ", s)
    return s + ")" * max(0, s.count("(") - s.count(")")) if s.count("(") > s.count(")") else s


# A description, not a name: it has a comma or a full stop, ends like a sentence or with a particle, or tells how the dish is made.
SENTENCE = re.compile(r"[、。!！♪]|ました|ています|ている|ております|った$|して$|(?:は|を|で|と|へ)$|使った|使用|仕上げ|仕立てた|焼き上げ|炊き上げ|包みま|のせま|添えま|相性|味わい|風味豊か|たっぷり入|をどうぞ|いかが")
# An extra charge or a label, not an item.
ADDON = re.compile(r"(?i)\+$|＋$|^[\(（\[【]|プラス|追加|変更|増量|大盛|おかわり|お替り|付き$|つき$|^(?:価格|料金|値段|お値段|オール|全品|各種|各|ALL|All|Menu|MENU|単品|セット|税込|税抜|円)$|(?:Menu|MENU|メニュー)$|[%％=＝【】]|各$|^.{0,4}限定$|^\d+\s?個|^(?:ベース|[一二三]合|ホール|カット|ロック|水割り|ソーダ割り|お湯割り|倍盛|通常|要予約|店内|イートイン|テイクアウト|持ち帰り|お持ち帰り|参加費|その他|一人前|カップ|コーン|ポット|[〈<《]?[大中小][〉>》]?|人気|テキスト|text|set|pot|hot ?/ ?ice|hot|ice|gluten-?free|most popular|popular|new|sold ?out|price|tax)$|^(?:ドリンク|フード|ランチ|ディナー|モーニング|デザート|スイーツ)(?:メニュー|セット)?$")
COURSE = re.compile(r"コース|セット|御膳|会席|懐石|プラン|飲み放題|食べ放題|ランチ|ディナー|盛り合わせ|ホール|アフタヌーン")


def good_name(n):
    """'' when the name can be shown, else why not ("x" = not a name at all, "s" = a sentence, "a" = an add-on or label, "g" = goods)."""
    if not (2 <= len(n) <= 40) or not LETTER.search(n): return "x"
    if SIZE.match(n) or PRICE.search(n) or re.search(r"\d{3,}", n): return "x"
    if GOODS.search(n): return "g"
    if ADDON.search(n): return "a"
    if BAD_NAME.search(n) or SENTENCE.search(n) or n.count(" ") > 5: return "s"
    if len(n) > 28 and not re.search(r"[A-Za-z]{4}", n): return "s"       # a long run of Japanese is a description
    return ""


def yen(price):
    m = re.search(r"\d{1,2},\d{3}|\d{3,5}", price)
    return int(m.group(0).replace(",", "")) if m else 0


def read_items(lines):
    """[[heading, name, price]] in page order. Name and price are the page's own characters."""
    items, head, prev, last, carry, skip, bad = [], "", None, None, None, False, collections.Counter()
    for raw in lines:
        if raw.startswith(MARK):
            h = raw[len(MARK):].strip(LEAD).rstrip(TRAIL).strip()
            head = h if 1 <= len(h) <= 24 and HEAD_OK.search(h) and not HEAD_BAD.search(h) and not PRICE.search(h) else ""
            skip = bool(HEAD_GOODS.search(h))
            prev, last = None, None
            continue
        if skip: continue
        ms = list(PRICE.finditer(raw))
        if not ms:
            prev = raw if len(raw) <= 40 else None
            carry = prev
            last = None
            continue
        at = 0
        for m in ms:
            if m.start() < at: continue                      # the price with tax, already taken with the price before it
            between = raw[at:m.start()]
            price = m.group(0).strip().replace("\\", "¥")
            end = m.end()
            t = TAX.match(raw[end:])
            if t: price += t.group(0).strip(); end += t.end()
            at = end
            name = clean_name(between)
            if not name and prev is not None:               # the name stands on the line above its price
                name = clean_name(prev)
            prev = None
            if last is not None and (not name or SIZE.match(name) or re.fullmatch(r"[\(（]?税込[\)）]?", name)):
                # a second price for the item just read: another size, or the price with tax
                if not name and " / " in last[2] and not re.search(r"税|[^\d,円¥\ /\-~〜]", last[2].split(" / ", 1)[1]):
                    if last in items: items.remove(last)     # a third price with no label
                    last = None
                    continue
                if last[2].count("/") < 3: last[2] += " / " + (name + " " if name else "") + price
                continue
            v = yen(price)
            if last is None and carry and SIZE.match(name) and not good_name(clean_name(carry)):
                # "3本 ¥450 / 5本 ¥600" under a name that stands alone on the line above
                last = [head, clean_name(carry), name + " " + price]
                items.append(last); carry = None
                continue
            why = good_name(name) if name else "x"
            if not why and not (100 <= v <= 15000 and (v <= 6000 or COURSE.search(name))): why = "g"
            if why: bad[why] += 1; last = None; continue
            last = [head, name, price]
            items.append(last)
        prev = None
    seen, out = set(), []
    for h, n, p in items:
        k = re.sub(r"\s", "", n)
        if k in seen: continue
        seen.add(k); out.append([h, n, p])
    return out, bad


def own(u, host):
    return urllib.parse.urlparse(u).netloc.lower().replace("www.", "") == host


def check(c):
    out = {"id": c["id"], "s": "none", "d": datetime.date.today().isoformat()}
    try:
        base = c["url"]
        host = urllib.parse.urlparse(base).netloc.lower().replace("www.", "")
        queue, seen = [], set()
        bp = urllib.parse.urlparse(base).path
        corner = bp if bp.endswith("/") else bp.rsplit("/", 1)[0] + "/"       # "/gelato" -> "/", "/cafe/index.html" -> "/cafe/"
        if corner == "/" and len(bp) > 1 and "." not in bp.rsplit("/", 1)[-1]: corner = bp.rstrip("/") + "/"   # "/gelato" is its own corner
        def add(u, stored=False):
            u = u.split("#")[0]
            k = u.rstrip("/")
            if not u.startswith("http") or k in seen or not own(u, host): return
            if corner != "/" and not (urllib.parse.urlparse(u).path + "/").startswith(corner): return
            if SHOP_URL.search(u): return
            if re.search(r"\.(pdf|jpe?g|png|gif|webp|zip)(\?|$)", u, re.I): return
            seen.add(k); queue.append(u)
        m = c.get("menu")
        # a stored menu page that is a news or blog post is a one-off (an event menu), not the café's menu
        if m and not str(m).lower().endswith(".pdf") and not re.search(r"/archives?/|/news/|/blog/|/topics/|/info/|/20\d\d/", str(m)): add(m, True)
        add(base)
        items, used, shop, loaded, bad = [], [], 0, 0, collections.Counter()
        brand = (c.get("shared") or 1) > 1                   # several listings on one website: its home page shows goods and news, not a shop's menu
        i = 0
        while i < len(queue) and i < MAX_PAGES:
            u = queue[i]; i += 1
            got = page_lines(u)
            if not got: continue
            loaded += 1
            lines, links, is_shop = got
            if is_shop: shop += 1
            elif not (brand and u.rstrip("/") == base.split("#")[0].rstrip("/")):
                found, b = read_items(lines)
                if len(found) >= 2:
                    bad += b
                    have = {re.sub(r"\s", "", x[1]) for x in items}
                    new = [x for x in found if re.sub(r"\s", "", x[1]) not in have]
                    if new: items += new; used.append(u)
            for href, label in links:
                full = urllib.parse.urljoin(u, href)
                path = urllib.parse.unquote(urllib.parse.urlparse(full).path + "?" + urllib.parse.urlparse(full).query)
                if NOT_MENU_LINK.search(full) or NOT_MENU_LINK.search(label): continue
                if MENU_LINK.search(label) or MENU_LINK.search(path): add(full)
        if not loaded: out["s"] = "unreachable"
        elif len(items) >= MIN_ITEMS: out.update(s="ok", u=used, items=items[:MAX_ITEMS], n=len(items), bad=dict(bad))
        elif shop and not items: out["s"] = "shop"
        elif items: out.update(s="few", n=len(items))
    except PermissionError as e: out["s"] = "refused:" + str(e)
    except Exception as e: out["s"] = "error:" + type(e).__name__
    return out


def same_brand(a, b):
    """True when two listings' names share a run of 3 characters (5 when it is Latin letters): branches of one brand."""
    norm = lambda x: re.sub(r"[^0-9a-z぀-ヿ一-鿿]", "", unicodedata.normalize("NFKC", x).lower())
    a, b = norm(a), norm(b)
    for n in (5, 3):
        for i in range(len(a) - n + 1):
            part = a[i:i + n]
            if part in b and (n == 5 or not part.isascii()): return True
    return False


def finish():
    best = {}
    if os.path.exists(LOG):
        for l in io.open(LOG, encoding="utf-8"):
            try: r = json.loads(l)
            except ValueError: continue
            best[r["id"]] = r
    cafes = {c["id"]: c for c in json.load(io.open(f"{REPO}/data/cafes/JPN.json", encoding="utf-8"))}
    # Listings on one website: branches of one brand share its menu page, but a museum, a mall or a resort lists differently
    # named places on one site, and the menu read there may be another venue's (2026-12-04: a museum tea house got its café's menu).
    by_host = collections.defaultdict(list)
    for c in cafes.values():
        if c.get("url"): by_host[urllib.parse.urlparse(c["url"]).netloc.lower().replace("www.", "")].append(c)
    out, untrusted, mixed = {}, 0, 0
    for k, r in sorted(best.items()):
        if r["s"] != "ok" or k not in cafes: continue
        items = [x for x in r["items"] if not good_name(x[1])]
        if len(items) < MIN_ITEMS: continue
        # Trust: when a page writes name / description / price, descriptions land where names should. If more than a quarter of what
        # stood before a price was a sentence (or more than half was goods), the reading of that page is not reliable and nothing is shown.
        c = cafes[k]
        if (c.get("shared") or 1) > 1:
            others = [o for o in by_host[urllib.parse.urlparse(c["url"]).netloc.lower().replace("www.", "")] if o["id"] != k]
            if others and sum(same_brand(c["name"], o["name"]) for o in others) < 0.5 * len(others): mixed += 1; continue
        b = r.get("bad") or {}
        if b.get("s", 0) > 0.25 * r["n"] or b.get("g", 0) > 0.5 * r["n"] or b.get("x", 0) >= 5 * r["n"]: untrusted += 1; continue
        # Headings: one heading for everything is the page title; a heading for nearly every item is the item itself.
        items = [["" if HEAD_BAD.search(x[0]) else x[0], x[1], x[2]] for x in items if not HEAD_GOODS.search(x[0])]
        if len(items) < MIN_ITEMS: continue
        # a heading that lost its closing bracket when the marks around it were trimmed gets it back
        shut = lambda h: h + ")" * max(0, h.count("(") - h.count(")"))
        items = [[shut(x[0]), x[1], x[2]] for x in items]
        heads = collections.Counter(x[0] for x in items if x[0])
        if len(heads) < 2 or len(heads) > 0.5 * len(items): items = [["", x[1], x[2]] for x in items]
        out[k] = {"i": items, "u": r["u"][0], "d": r["d"], **({"sh": 1} if (cafes[k].get("shared") or 1) > 1 else {})}
    json.dump(out, io.open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("jp-menus.json:", len(out), "cafés with a menu,", sum(len(v["i"]) for v in out.values()), "items | not trusted:", untrusted, "| shared site, other names:", mixed, "|", dict(collections.Counter(r["s"].split(":")[0] for r in best.values())))


def bar(detail, done=False):
    try: subprocess.run([sys.executable, "-X", "utf8", "C:/temp/night2/bar.py", "jpmenu", "3", detail] + (["done"] if done else []), capture_output=True, timeout=20)
    except Exception: pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=16); ap.add_argument("--sample", type=int, default=0); ap.add_argument("--max-age", type=int, default=60)
    ap.add_argument("--ids", default=""); ap.add_argument("--url", default=""); ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--finish", action="store_true"); ap.add_argument("--no-bar", action="store_true")
    a = ap.parse_args()
    if a.finish: finish(); sys.exit(0)
    if a.url:
        got = page_lines(a.url)
        if not got: print("did not load"); sys.exit(1)
        print("shop page:", got[2])
        its, bad = read_items(got[0])
        print("refused:", dict(bad))
        for x in its: print(" | ".join(x))
        sys.exit(0)
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    fresh = set()
    if os.path.exists(LOG):
        cut = (datetime.date.today() - datetime.timedelta(days=a.max_age)).isoformat()
        for l in io.open(LOG, encoding="utf-8"):
            try: r = json.loads(l)
            except ValueError: continue
            if r.get("d", "") >= cut and not r["s"].startswith("error"): fresh.add(r["id"])
    cafes = json.load(io.open(f"{REPO}/data/cafes/JPN.json", encoding="utf-8"))
    todo = [c for c in cafes if c.get("url") and not H.SHARED.search(urllib.parse.urlparse(c["url"]).netloc) and c["id"] not in fresh]
    if a.ids: want = set(a.ids.split(",")); todo = [c for c in todo if c["id"] in want]
    if a.sample: import random; random.seed(11); todo = random.sample(todo, min(a.sample, len(todo)))
    if a.limit: todo = todo[: a.limit]
    print("to read:", len(todo), "| already read:", len(fresh)); n = 0; ok = 0; t0 = time.time()
    with cf.ThreadPoolExecutor(a.workers) as ex, io.open(LOG, "a", encoding="utf-8") as log:
        for r in ex.map(check, todo):
            log.write(json.dumps(r, ensure_ascii=False) + "\n"); log.flush()
            n += 1; ok += r["s"] == "ok"
            if n % 100 == 0:
                print(f"{n}/{len(todo)} read, {ok} with a menu, {int(time.time() - t0)} s", flush=True)
                if not a.no_bar: bar(f"Reading cafés' own menu pages: {n:,} of {len(todo):,} read, {ok:,} with a menu")
    print(f"done: {n} read, {ok} with a menu")
    finish()
