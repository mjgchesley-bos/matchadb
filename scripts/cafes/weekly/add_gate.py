"""The standard for ADDING a venue to the map (owner, 2026-11-18): only add venues we can see serve matcha: a matcha DRINK or a priced
matcha item on the café's own site. "Mentions matcha somewhere" is not enough to add (it is also never enough to remove).

`classify(snippets)` is the classifier the owner's examples were judged with (C:/temp/qc/analyze2.py, unchanged), now part of the pipeline so the
weekly build applies it to every venue it has never listed before. Without it the 2026-11-29 place refresh would have put about 4,500
unreviewed venues on the map in one publish (LESSONS 2026-11-30).
Tiers: notserved, definitive-drink, definitive-price, food-only, retail-only, nav-only, mention, none.
"""
import re

MATCHA = re.compile(r"matcha|抹茶|말차|抹茶|マッチャ|мatча|мача|маття", re.I)
# a matcha DRINK (the strongest evidence a café serves matcha)
DRINK = re.compile(
    r"matcha\s+(?:latte|tea|green tea|lemonade|frapp[eé]|frappuccino|smoothie|shake|milk tea|affogato|cold foam|espresso|soda|spritz|refresher|float|cappuccino|americano|mocha|chai|boba|slush|limonata|cappuccino|latte macchiato)"
    r"|(?:iced|hot|ceremonial|strawberry|coconut|vanilla|oat|blueberry|pink|blue|ube|lavender|rose|honey|cloud|dirty|salted|sea salt|mango|peach|lemon|orange|cherry|brown sugar|caramel|banana)\s+matcha"
    r"|whisked\s+matcha|usucha|koicha|matcha\s*\(\s*(?:hot|iced|ice)|matcha\s*(?:12|16|8)\s?oz|(?:cappuccino|latte|té|the|thé|tè|tee|te)\s+(?:al\s+|de\s+|di\s+)?matcha"
    r"|抹茶\s?(?:ラテ|オレ|ミルク|ティー|フラペチーノ|フラッペ|ソーダ|スムージー|ラッテ|ドリンク|ジュース|シェイク)|(?:濃厚|宇治|西尾|京都)?抹茶[ ]?(?:¥|￥|\d{3})|말차\s*(?:라떼|프라페|스무디|에이드|티|크림)|抹茶拿铁|抹茶奶茶|抹茶(?:星冰乐|牛奶)", re.I)
PRICED = re.compile(r"matcha[^$€£¥]{0,24}[$€£¥]\s?\d|[$€£¥]\s?\d[\d.,]*\s*(?:\|\s*)?[^$]{0,10}matcha", re.I)
# matcha as FOOD (dessert/baked)
FOOD = re.compile(r"matcha\s+(?:ice cream|gelato|cake|cookie|tart|cheesecake|donut|doughnut|brownie|mochi|dessert|croissant|muffin|scone|roll|parfait|pudding|tiramisu|waffle|pancake|crepe|macaron|bun|babka)|抹茶(?:の|ケーキ|アイス|パフェ|クッキー|タルト|プリン|チーズケーキ|ティラミス|ロール|大福|わらび|ソフト|だんご|団子|餅|もち|あんみつ|ぜんざい)|말차\s*(?:케이크|아이스|스콘|쿠키|티라미수)", re.I)
# real shop signals only
RETAIL = re.compile(r"add to (?:cart|bag|basket)|buy now|view cart|\bshipping\b|subscribe & save|\bpowder\b\s*[$€£¥]|[$€£¥]\s?\d[\d.,]*\s*(?:/|per)\s*(?:tin|bag|pouch|jar)|\b(?:frappe|latte|drink)\s+mix\b|\d+\s?(?:oz|ounce|g|gram)s?\s+(?:tin|bag|pouch|jar)|カートに入れる|장바구니", re.I)
NAV = re.compile(r"(?:merch|gift cards?|accessories|loose leaf|tea bags?|capsules|bundles|tasting kits|my account|log in|sign in|checkout|weegschalen|filters|tampers|waterkokers)", re.I)
NOT_SERVED = re.compile(r"(?:don't|do not|doesn't|does not|no longer|never) (?:serve|have|offer|sell) (?:any )?matcha|matcha (?:has been |is )?(?:discontinued|removed from (?:our|the) menu)|we (?:are|have) no matcha|no longer (?:serving|offering) matcha", re.I)


def classify(snips):
    """Returns (tier, matched_text)."""
    best = ("none", None); rank = {"none": 0, "mention": 1, "nav-only": 2, "retail-only": 3, "food-only": 4, "definitive-price": 5, "definitive-drink": 6}
    for s in snips:
        m = NOT_SERVED.search(s)
        if m:
            return "notserved", s[max(0, m.start() - 60): m.end() + 60]
        if not MATCHA.search(s):
            continue
        retail = bool(RETAIL.search(s))
        d = DRINK.search(s); p = PRICED.search(s); f = FOOD.search(s)
        if d and not retail: t, mm = "definitive-drink", d
        elif p and not retail: t, mm = "definitive-price", p
        elif retail and (d or p) and re.search(r"\biced\b|\bhot\b|\b\d+\s?oz\b|syrup|\bmilk\b|latte|espresso", s, re.I): t, mm = "definitive-drink", (d or p)
        elif retail and (d or p): t, mm = "retail-only", (d or p)
        elif f: t, mm = "food-only", f
        elif NAV.search(s) and len(NAV.findall(s)) >= 2: t, mm = "nav-only", None
        else: t, mm = "mention", MATCHA.search(s)
        if rank[t] > rank[best[0]]:
            best = (t, s[max(0, (mm.start() if mm else 0) - 70): (mm.end() if mm else 150) + 90])
    return best


def may_add(snips):
    """True when a never-listed venue's own-site evidence meets the owner's standard for adding."""
    return classify(snips)[0] in ("definitive-drink", "definitive-price")
