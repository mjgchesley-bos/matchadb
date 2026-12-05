"""European cafés: menu items with prices, and opening hours, read from the café's own website, as written.

2026-12-04: Europe together brings more search clicks than Japan (Source: Google Search Console, 4 Nov - 1 Dec 2026), almost all to
single café pages, 95% on phones. About 8% of European café pages showed opening hours and none showed a menu beyond the matcha lines.

Same rules as the Japanese readers (jp_menus.py, jp_hours.py):
  * only text a visitor can see (owner rule 2026-11-30), only the café's own website; websites used by several listings are skipped
  * a menu keeps item NAMES and PRICES with their headings, never descriptions; online-shop pages give nothing; under 4 items is no menu
  * hours are kept only as a statement of the week (at least 5 weekdays named, each with times or "closed"), shown in the site's own
    words; two different statements on one website give nothing; kitchen, delivery and holiday hours are ignored
  * nothing is translated or reworded
Polite: jp_hours.fetch (honest user agent, robots.txt via robots_rules, 1.5 s between requests to one site, 403/429 ends that site).

  python eu_pages.py [--workers 24] [--sample N] [--ids a,b] [--max-age 60]   crawl (appends to C:/temp/eu/pages.jsonl), then writes data/
  python eu_pages.py --finish                                                  only rewrite data/eu-menus.json + data/eu-hours.json
  python eu_pages.py --url https://... [--cc GB]                               read one page and print what would be kept
"""
import argparse, collections, concurrent.futures as cf, datetime, io, json, os, random, re, subprocess, sys, threading, time, unicodedata
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import jp_hours as H
from bs4 import BeautifulSoup, Comment

LOG = "C:/temp/eu/pages.jsonl"
OUT_MENU, OUT_HOURS = f"{REPO}/data/eu-menus.json", f"{REPO}/data/eu-hours.json"
CC = "GBR DEU FRA NLD ESP ITA BEL CHE AUT SWE NOR DNK FIN IRL PRT POL CZE HUN GRC ROU BGR HRV SVK SVN EST LVA LTU LUX MLT CYP ISL".split()
LANG = {"GB": "en", "IE": "en", "MT": "en", "CY": "el", "DE": "de", "AT": "de", "CH": "de", "FR": "fr", "BE": "nl", "LU": "fr", "NL": "nl", "ES": "es", "IT": "it",
        "PT": "pt", "SE": "sv", "NO": "no", "DK": "da", "FI": "fi", "PL": "pl", "CZ": "cs", "SK": "sk", "HU": "hu", "GR": "el", "RO": "ro", "BG": "bg",
        "HR": "hr", "SI": "sl", "EE": "et", "LV": "lv", "LT": "lt", "IS": "is"}
MAX_PAGES, MAX_ITEMS, MIN_ITEMS = 5, 60, 4
NOT_OWN = re.compile(H.SHARED.pattern + r"|deliveroo|just-?eat|lieferando|thuisbezorgd|glovo|wolt\.|thefork|lafourchette|opentable|booking\.|square\.site|sumup|restaurantguru|pagesjaunes|paginegialle|yellow", re.I)

MENU_LINK = re.compile(r"menu|menü|speise|getränk|karte|carte|boisson|carta|bebidas|drink|food|brunch|kaart|dranken|bevande|listino|meny|jídel|nápoj|ital|étlap|jadłospis|napoje|ementa|lunch|breakfast|coffee|matcha|café|cafe", re.I)
INFO_LINK = re.compile(r"contact|kontakt|visit|find|location|about|hours|öffnung|besuch|anfahrt|horaire|nous trouver|venir|horario|dónde|donde|contatt|orari|dove|bezoek|openingstijd|contacto|kontakty", re.I)
NOT_MENU = re.compile(r"cart|basket|checkout|login|account|recruit|job|career|news|blog|privacy|policy|terms|agb|impressum|datenschutz|mentions|/product|/shop|/collections|wholesale|gift|voucher|gutschein|instagram|facebook|twitter|tiktok|\.(pdf|jpe?g|png|gif|webp|zip)(\?|$)", re.I)
SHOP_PAGE = re.compile(r"add to (?:cart|basket|bag)|in den warenkorb|ajouter au panier|añadir al carrito|aggiungi al carrello|in winkelwagen|dodaj do koszyka|přidat do košíku|do košíku|adicionar ao carrinho|winkelmand|panier d|mon panier|warenkorb|lägg i varukorg|læg i kurv|legg i handlekurv|kosárba", re.I)

# ---------- prices ----------
SYM = r"(?:€|£|CHF|Fr\.|SFr\.|zł|Kč|Ft|kr|lei|лв|EUR|GBP|PLN|CZK|SEK|NOK|DKK|HUF|RON)"
AMT = r"\d{1,3}(?:[ .]\d{3})?(?:[.,](?:\d{1,2}|-|–))?"
PRICE = re.compile(rf"(?<![\w.,])(?:{SYM}\s?{AMT}|{AMT}\s?{SYM}(?![A-Za-z])|\d{{1,2}}[.,]\d{{2}}(?![\d.,%:hH]|\s?(?:Uhr|am|pm|l\b|cl\b|ml\b|g\b|kg\b|km\b))|(?<=\s)\d\.[059](?=\s*(?:$|[/|])))")
LIMIT = {"CH": (1.5, 90), "PL": (3, 250), "CZ": (15, 900), "HU": (250, 12000), "SE": (10, 600), "NO": (10, 700), "DK": (10, 500), "IS": (200, 8000), "RO": (3, 250)}

NOT_ITEM = re.compile(r"(?i)%|eintritt|admission|ticket|entry fee|deliver|shipping|versand|livraison|envío|spedizione|total|gutschein|voucher|gift card|minimum|deposit|pfand|per (?:hour|person|head)|pro person|par personne|booking|reserv|membership|salary|per hour|\bvat\b|mwst|\btva\b|\biva\b|service charge|discount|rabatt|\boff\b|opening|copyright|©|http|www\.|@|\bfrom\b$|\bab\b$|\bdès\b|desde$|\btel\b|phone")
ADDON = re.compile(r"(?i)^(?:\+|add\b|extra|extras|upgrade|make it|swap|supplement|suppl\.|aufpreis|zusätzlich|supplément|en plus|suplemento|aggiunta)|\+\s*$|^(?:price|prices|preis|prix|precio|menu|menü|carte|carta|small|medium|large|regular|klein|groß|petit|grand|pequeño|grande|piccolo|single|double|hot|iced|cold|each|per|from|ab|only|new|sizes?)$")
GOODS = re.compile(r"(?i)\b\d+\s?(?:g|gr|kg)\b|\bwhisk\b|\bchasen\b|\bbowl set\b|\bstarter kit\b|\btin\b|\bdose\b|\bboîte\b|\bt-?shirt\b|\btote\b|\bmug\b|\bbeans\b \d|\bsubscription\b")
SENTENCE = re.compile(r"[.!?]\s+\S|[!?]$|\b(?:we|our|you|your|wir|unser|nous|notre|nuestro|nostro)\b|\b(?:served with|with a choice|choice of|made with|available)\b", re.I)
NOT_NAME = re.compile(r"(?i)allerg|ajoute[zr]|why not|\badd$|\(\+|\+\d| · | \| |(?: / .*){2}|^(?:with|mit|avec|con|met|ou|or|oder|et|and|und)\b|^\W*(?:\d+ )?(?:protein|protéine|topping)")
LETTER = re.compile(r"[^\W\d_]")
HEAD_BAD = re.compile(r"(?i)contact|kontakt|about|opening|öffnung|horaire|horario|orari|hours|news|follow|newsletter|shop|cart|warenkorb|panier|delivery|find us|visit|location|booking|reserv|review|instagram|impressum|privacy|cookie|gallery|event")
HEAD_GOODS = re.compile(r"(?i)merch|retail|take home|gift|shop|equipment|zubehör|accessoires")
LEAD = " \t:-–—|·•*►▶➤.…_/\\)]}>"
TRAIL = " \t:-–—|·•.…_/\\([{<,;"
MARK = "§§H§§"
_pages, _plock = {}, threading.Lock()


def page_data(url, lang):
    """(menu lines with headings marked, visible lines, links, is a shop page), fetched once a run; None when the page did not load."""
    with _plock:
        if url in _pages: return _pages[url]
    html = H.fetch(urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%~"), lang)
    got = None
    if html:
        soup = BeautifulSoup(html, "html.parser")
        for t in soup(["script", "style", "noscript", "template", "head", "svg", "iframe"]): t.decompose()
        for c in soup.find_all(string=lambda s: isinstance(s, Comment)): c.extract()
        for t in [t for t in soup.find_all(True) if t.has_attr("hidden") or re.search(r"display\s*:\s*none|visibility\s*:\s*hidden", str(t.get("style", "")), re.I)]:
            if not t.decomposed: t.decompose()
        links = [(str(a["href"]).strip(), a.get_text(" ", strip=True)) for a in soup.find_all("a", href=True)]
        for br in soup.find_all("br"): br.replace_with("\n")
        def lines_of(s):
            text = unicodedata.normalize("NFC", s.get_text("\n")).replace("\xa0", " ")
            return [x for x in (re.sub(r"[ \t\u2000-\u200a\u202f]+", " ", re.sub(r"[\u200b-\u200f\u2060\ufeff]", "", l)).strip() for l in text.split("\n")) if x]
        seen_lines = lines_of(soup)                       # hours often stand in the footer
        shop = bool(SHOP_PAGE.search("\n".join(seen_lines)))
        for t in soup(["nav", "footer", "form", "select", "button"]):
            if not t.decomposed: t.decompose()
        for h in soup.find_all(["h1", "h2", "h3", "h4", "h5"]):
            txt = h.get_text(" ", strip=True)
            h.clear(); h.append("\n" + MARK + txt + "\n")
        got = (lines_of(soup), seen_lines, links, shop)
    with _plock: _pages[url] = got
    return got


def value(price):
    m = re.search(r"\d{1,3}(?:[ .]\d{3})+(?!\d)|\d+(?:[.,]\d{1,2})?", price)
    if not m: return 0.0
    n = m.group(0)
    if re.fullmatch(r"\d{1,3}(?:[ .]\d{3})+", n): n = re.sub(r"[ .]", "", n)
    return float(n.replace(",", "."))


def clean_name(s):
    s = re.sub(r"\s+", " ", s.strip(LEAD).rstrip(TRAIL)).strip()
    return s + ")" * max(0, s.count("(") - s.count(")"))


def good_name(n):
    """'' when the name can be shown, else why not ("x" not a name, "s" a sentence, "a" an add-on or label, "g" goods)."""
    if not (3 <= len(n) <= 60) or len(LETTER.findall(n)) < 3 or PRICE.search(n) or re.search(r"\d{4,}|\d\s?[:h]\s?\d\d", n): return "x"
    if GOODS.search(n): return "g"
    if ADDON.search(n): return "a"
    # a description, not a name: starts with a small letter or "&", lists ingredients, or reads "... with ..." at length
    if DAY_ANY.fullmatch(n.rstrip(".:")) or RANGE.search(n): return "x"        # a line of opening hours
    first = LETTER.search(n).group(0)
    if (first.islower() and not re.match(r"(?:i[A-Z]|matcha|chai)", n)) or n[0] in "&+," or NOT_NAME.search(n): return "s"
    if NOT_ITEM.search(n) or SENTENCE.search(n) or n.count(" ") > 7 or n.count(",") > 1: return "s"
    return ""


def read_items(lines, cc):
    """[[heading, name, price]] in page order, name and price in the page's own characters."""
    lo, hi = LIMIT.get(cc, (0.8, 60))
    items, head, prev, above, skip, bad = [], "", None, None, False, collections.Counter()
    for raw in lines:
        if raw.startswith(MARK):
            h = clean_name(raw[len(MARK):])
            w = h.split()
            if len(w) % 2 == 0 and w[: len(w) // 2] == w[len(w) // 2:]: h = " ".join(w[: len(w) // 2])   # a heading written twice for an animation
            head = h if 2 <= len(h) <= 32 and LETTER.search(h) and not HEAD_BAD.search(h) and not PRICE.search(h) else ""
            skip, prev, above = bool(HEAD_GOODS.search(h)), None, None
            continue
        if skip: continue
        ms = list(PRICE.finditer(raw))
        if not ms:
            above, prev = prev, raw                          # a name (perhaps with its description under it) before a price
            continue
        at, last = 0, None
        for m in ms:
            name = clean_name(raw[at:m.start()])
            price, at = m.group(0).strip(), m.end()
            if not name and last is None and prev is not None:
                name = clean_name(prev)
                # name, then a line of description, then the price alone: take the name above the description
                if good_name(name) in ("s", "x") and above is not None and not good_name(clean_name(above)): name = clean_name(above)
            prev = above = None
            if last is not None and (not name or len(name) <= 2 or ADDON.search(name)):
                if last[2].count("/") < 3: last[2] += " / " + price     # a second size
                continue
            why = good_name(name) if name else "x"
            if not why and not lo <= value(price) <= hi: why = "g"
            if why: bad[why] += 1; last = None; continue
            last = [head, name, price]
            items.append(last)
        prev = above = None
    seen, out = set(), []
    for h, n, p in items:
        k = re.sub(r"\s", "", n).lower()
        if k not in seen: seen.add(k); out.append([h, n, p])
    return out, bad


# ---------- opening hours ----------
DAYS = [  # Monday..Sunday: full names and the short forms sites write, per language
    r"mondays?|mon|montags?|mo|lundi|lun|lunes|lunedì|lunedi|maandag|ma|segunda(?:-feira)?|seg|poniedziałek|pon|pn|pondělí|po|pondelok|mandag|måndag|mån|man|maanantai|hétfő|luni",
    r"tuesdays?|tues?|dienstags?|di|mardi|mar|martes|martedì|martedi|dinsdag|terça(?:-feira)?|ter|wtorek|wt|úterý|út|utorok|tirsdag|tisdag|tis|tiistai|ti|kedd|marți",
    r"wednesdays?|weds?|mittwochs?|mi|mercredi|mer|miércoles|miercoles|mié|mercoledì|mercoledi|woensdag|wo|quarta(?:-feira)?|qua|środa|śr|středa|st|streda|onsdag|ons|keskiviikko|ke|szerda|miercuri",
    r"thursdays?|thu(?:rs?)?|donnerstags?|do|jeudi|jeu|jueves|jue|giovedì|giovedi|gio|donderdag|quinta(?:-feira)?|qui|czwartek|czw|čtvrtek|čt|štvrtok|torsdag|tors?|torstai|csütörtök|joi",
    r"fridays?|fri|freitags?|fr|vendredi|ven|viernes|vie|venerdì|venerdi|vrijdag|vr|sexta(?:-feira)?|sex|piątek|pt|pátek|pá|piatok|fredag|fre|perjantai|pe|péntek|vineri",
    r"saturdays?|sat|samstags?|sonnabends?|sa|samedi|sam|sábado|sabado|sáb|sabato|sab|zaterdag|za|sobota|sob|so|lørdag|lördag|lör|lauantai|la|szombat|sâmbătă",
    r"sundays?|sun|sonntags?|so|dimanche|dim|domingo|dom|domenica|zondag|zo|niedziela|nd|niedz|neděle|ne|nedeľa|søndag|söndag|sön|sunnuntai|su|vasárnap|duminică",
]
DAY_ANY = re.compile(r"(?<![^\W\d_])(?:" + "|".join(f"(?P<d{i}>{d})" for i, d in enumerate(DAYS)) + r")(?![^\W\d_])\.?", re.I)
EVERY = re.compile(r"(?i)\b(?:every ?day|daily|7 days|täglich|tous les jours|7j/7|todos los días|tutti i giorni|elke dag|dagelijks|codziennie|denně|alle dage|alla dagar)\b")
CLK = r"(?:[01]?\d|2[0-4])(?:\s?[:.h]\s?[0-5]\d)?(?:\s?(?:uhr|h|a\.?m\.?|p\.?m\.?))?"
RANGE = re.compile(rf"(?<![\d.,]){CLK}\s*(?:[-–—~]+|\bto\b|\bbis\b|\bà\b|\ba\b|\btot\b|\btill?\b|\buntil\b|\bdo\b)\s*{CLK}(?![\d])", re.I)
CLOSED = re.compile(r"(?i)\b(?:closed|geschlossen|ruhetag|fermée?|cerrado|chiuso|gesloten|encerrado|fechado|nieczynne|zamknięte|zavřeno|zatvorené|stängt|stengt|lukket|suljettu|zárva|închis)\b")
OTHER_HOURS = re.compile(r"(?i)kitchen|küche|cuisine|cocina|cucina|keuken|deliver|lieferung|livraison|brunch|breakfast|lunch|frühstück|happy hour|christmas|easter|holiday|feiertag|ferien|vacances|vacaciones|bank holiday|summer|winter|sommer|été|verano|phone|telefon|collection")
SEPARATOR = re.compile(r"[-–—]|\bto\b|\bbis\b|\bau\b|\ba\b|\bt/m\b|\btot\b", re.I)


def days_in(line):
    """Set of weekdays (0..6) a line speaks of, ranges ("Mon - Fri") filled in."""
    if EVERY.search(line): return set(range(7))
    ms = [(m.start(), m.end(), int(m.lastgroup[1:])) for m in DAY_ANY.finditer(line)]
    out = {d for _, _, d in ms}
    for (_, e, a), (s, _, b) in zip(ms, ms[1:]):
        gap = line[e:s].strip(" .")
        if gap and SEPARATOR.fullmatch(gap) and a != b: out |= {(a + k) % 7 for k in range((b - a) % 7 + 1)}
    return out


def hour_blocks(lines):
    """Every statement of the week on a page: [(tuple of lines as written, days covered)]."""
    rows, i = [], 0                                   # (line index of start, end, text, days or None)
    while i < len(lines):
        l = lines[i]
        d = days_in(l) if len(l) <= 90 else set()
        timed = len(l) <= 90 and (RANGE.search(l) or CLOSED.search(l))
        if d and timed: rows.append((i, i, l, d)); i += 1; continue
        if d and len(l) <= 40 and i + 1 < len(lines):     # "Monday" on one line, "9 - 5" on the next (a second shift may follow)
            j, got = i + 1, []
            while j < len(lines) and len(got) < 2 and len(lines[j]) <= 40 and not days_in(lines[j]) and (RANGE.search(lines[j]) or CLOSED.search(lines[j])):
                got.append(lines[j]); j += 1
            if got: rows.append((i, j - 1, l.rstrip(" :") + " " + " / ".join(got), d)); i = j; continue
        i += 1
    blocks, cur = [], []
    for r in rows:
        if cur and r[0] > cur[-1][1] + 2: blocks.append(cur); cur = []
        elif cur and r[3] & set().union(*[x[3] for x in cur]) == r[3] and r[3] <= cur[0][3]: blocks.append(cur); cur = []   # the week starting again
        cur.append(r)
    if cur: blocks.append(cur)
    out = []
    for b in blocks:
        before = " ".join(lines[max(0, b[0][0] - 2): b[0][0]])
        if OTHER_HOURS.search(before) or any(OTHER_HOURS.search(r[2]) for r in b): continue
        days = set().union(*[r[3] for r in b])
        text = tuple(r[2] for r in b)
        if len(days) >= 5 and len(text) <= 8 and any(RANGE.search(x) for x in text): out.append((text, days))
    return out


def hour_key(text):
    """Two writings of the same week (header and footer) compare equal."""
    return tuple(sorted((tuple(sorted(days_in(l))), tuple(re.sub(r"\D", "", x) for x in RANGE.findall(l))) for l in text))


def own_host(u):
    return urllib.parse.urlparse(u).netloc.lower().replace("www.", "")


def check(c):
    today = datetime.date.today().isoformat()
    out = {"id": c["id"], "cc": c["cc"], "s": "none", "d": today}
    try:
        base, cc = c["url"], c["cc"]
        host, lang = own_host(base), LANG.get(cc, "en")
        queue, seen = [], set()
        def add(u, front=False):
            u = u.split("#")[0]
            k = u.rstrip("/")
            if not u.startswith("http") or k in seen or own_host(u) != host or re.search(r"\.(pdf|jpe?g|png|gif|webp|zip)(\?|$)", u, re.I): return
            seen.add(k); queue.insert(0, u) if front else queue.append(u)
        m = c.get("menu")
        if m and not re.search(r"/news|/blog|/20\d\d/|/event|/product", str(m), re.I): add(m)
        add(base)
        items, used, shop, loaded, bad, weeks, info = [], [], 0, 0, collections.Counter(), {}, []
        i = 0
        while i < len(queue) and i < MAX_PAGES:
            u = queue[i]; i += 1
            got = page_data(u, lang)
            if not got: continue
            loaded += 1
            mlines, vlines, links, is_shop = got
            for text, _ in hour_blocks(vlines): weeks.setdefault(hour_key(text), (text, u))
            if is_shop: shop += 1
            else:
                found, b = read_items(mlines, cc)
                if len(found) >= 3:
                    bad += b
                    have = {re.sub(r"\s", "", x[1]).lower() for x in items}
                    new = [x for x in found if re.sub(r"\s", "", x[1]).lower() not in have]
                    if new: items += new; used.append(u)
            for href, label in links:
                full = urllib.parse.urljoin(u, href)
                path = urllib.parse.unquote(urllib.parse.urlparse(full).path)
                if NOT_MENU.search(full) or NOT_MENU.search(label): continue
                if MENU_LINK.search(label) or MENU_LINK.search(path): add(full)
                elif INFO_LINK.search(label) or INFO_LINK.search(path): info.append(full)
        if not weeks:
            for u in list(dict.fromkeys(info))[:2]:
                got = page_data(u.split("#")[0], lang) if own_host(u) == host else None
                if got:
                    for text, _ in hour_blocks(got[1]): weeks.setdefault(hour_key(text), (text, u))
        if not loaded: out["s"] = "unreachable"; return out
        out["s"] = "read"
        if len(items) >= MIN_ITEMS: out.update(items=items[:MAX_ITEMS], mu=used[0], bad=dict(bad))
        elif shop and not items: out["shop"] = 1
        if len(weeks) == 1:
            text, u = next(iter(weeks.values()))
            out.update(h=list(text), hu=u)
        elif weeks: out["several"] = len(weeks)
    except PermissionError as e: out["s"] = "refused:" + str(e)
    except Exception as e: out["s"] = "error:" + type(e).__name__
    return out


def cafes():
    out = []
    for f in CC:
        p = f"{REPO}/data/cafes/{f}.json"
        if os.path.exists(p): out += json.load(io.open(p, encoding="utf-8"))
    return out


def eligible(c):
    return bool(c.get("url")) and (c.get("shared") or 1) == 1 and not NOT_OWN.search(urllib.parse.urlparse(c["url"]).netloc)


# A line about one date or an enquiry desk is a notice, not part of the week.
NOTICE_LINE = re.compile(r"(?i)\b20\d\d\b|will be closed|we respond|enquir|good friday|christmas|easter|ostern|weihnacht|no[eë]l|navidad|natale|kerst|\b\d{1,2}(?:st|nd|rd|th)\b")
EVENT = re.compile(r"(?i)^(?:po|út|st|čt|pá|so|ne|mon|tue|wed|thu|fri|sat|sun|mo|di|mi|do|fr|sa)\.? \d{1,2}[./ ]|supplément|supplementaire|supplémentaire")


def shown_hours(lines):
    """The statement as it can be shown, or None. A one-day-a-line list with a day missing in its middle was read incompletely."""
    out = [x.lstrip(" :·|-–—").strip() for x in lines if not NOTICE_LINE.search(x)]
    out = [re.sub(r"(?i)^hours\s*[-:]\s*", "", x) for x in out]
    if not out or not any(RANGE.search(x) for x in out): return None
    each = [days_in(x) for x in out]
    days = set().union(*each)
    if len(days) < 5: return None
    if all(len(d) == 1 for d in each) and any(i not in days for i in range(min(days), max(days) + 1)): return None
    return out


def read_log():
    best = {}
    if os.path.exists(LOG):
        for l in io.open(LOG, encoding="utf-8"):
            try: r = json.loads(l)
            except ValueError: continue
            if r["s"] == "read" or r["id"] not in best: best[r["id"]] = r
    return best


def finish():
    live = {c["id"] for c in cafes() if eligible(c)}
    menus, hours = {}, {}
    for i, r in read_log().items():
        if i not in live or r["s"] != "read": continue
        if r.get("items"):
            r["items"] = [x for x in r["items"] if not EVENT.search(x[1])]
        if len(r.get("items") or []) >= MIN_ITEMS:
            n, b = len(r["items"]), r.get("bad") or {}
            # trust check: a page where many "items" were sentences or goods is not a menu we read well
            priced = [x for x in r["items"] if value(x[2]) > 0]
            long = sum(len(x[1].split()) >= 6 for x in r["items"])
            if b.get("s", 0) <= 0.2 * n and b.get("a", 0) <= 0.3 * n and b.get("g", 0) <= 0.5 * n and b.get("x", 0) < 3 * n and long <= 0.2 * n and priced:
                menus[i] = {"i": r["items"], "u": r["mu"], "d": r["d"]}
        h = shown_hours(r["h"]) if r.get("h") else None
        if h: hours[i] = {"h": h, "u": r["hu"], "d": r["d"]}
    for path, data in ((OUT_MENU, menus), (OUT_HOURS, hours)):
        with io.open(path, "w", encoding="utf-8", newline="\n") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    print(f"{os.path.basename(OUT_MENU)}: {len(menus)} cafés, {sum(len(v['i']) for v in menus.values())} items | {os.path.basename(OUT_HOURS)}: {len(hours)} cafés")


def bar(detail):
    try: subprocess.run([sys.executable, "-X", "utf8", "C:/temp/night2/bar.py", "eu1", "4", detail], capture_output=True, timeout=20)
    except Exception: pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=24); ap.add_argument("--sample", type=int, default=0); ap.add_argument("--ids", default="")
    ap.add_argument("--max-age", type=int, default=60); ap.add_argument("--finish", action="store_true"); ap.add_argument("--url", default="")
    ap.add_argument("--cc", default="GB"); ap.add_argument("--no-bar", action="store_true")
    a = ap.parse_args()
    if a.url:
        got = page_data(a.url, LANG.get(a.cc, "en"))
        if not got: sys.exit("did not load")
        items, bad = read_items(got[0], a.cc)
        print("shop page:", got[3], "| not kept:", dict(bad))
        for x in items: print("  ", x)
        print("hours:", [t for t, _ in hour_blocks(got[1])])
        sys.exit()
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    if not a.finish:
        cut = (datetime.date.today() - datetime.timedelta(days=a.max_age)).isoformat()
        done = {i for i, r in read_log().items() if r["d"] >= cut and not r["s"].startswith("error")}
        every = [c for c in cafes() if eligible(c)]
        todo = [c for c in every if c["id"] not in done]
        if a.ids: todo = [c for c in every if c["id"] in set(a.ids.split(","))]
        if a.sample: random.seed(5); todo = random.sample(todo, min(a.sample, len(todo)))
        random.Random(1).shuffle(todo)
        print("to read:", len(todo), "| already read:", len(done)); n = m = h = 0; t0 = time.time()
        with cf.ThreadPoolExecutor(a.workers) as ex, io.open(LOG, "a", encoding="utf-8") as log:
            for r in ex.map(check, todo):
                log.write(json.dumps(r, ensure_ascii=False) + "\n"); log.flush()
                n += 1; m += bool(r.get("items")); h += bool(r.get("h"))
                if n % 200 == 0:
                    print(f"{n}/{len(todo)}: {m} menus, {h} hours, {int(time.time() - t0)} s", flush=True)
                    if not a.no_bar: bar(f"Reading European café websites: {len(done) + n:,} of {len(every):,}; {m:,} menus and {h:,} sets of hours this run")
        print(f"done: {n} read, {m} menus, {h} hours")
    finish()
