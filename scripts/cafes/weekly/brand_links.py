"""Which matcha does a café say it uses? Builds data/cafe-matcha-brands.json from the hand-checked rows of brand_scan.py (2026-12-06).
Each row: a café website host, the brand it names for its matcha, the sentence it says it in (visible text) and the page. The café page shows it with a link to
the brand page (and the product page when the sentence names the product). Rows come from C:/temp/brandscan/cand3.json minus EXCLUDE (shops, news, look-alikes)."""
import glob, io, json, os, re, sqlite3, sys
sys.stdout.reconfigure(encoding="utf-8")
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import menu_pass as mp

EXCLUDE = set("""aoimatcha.com canmoreteaco.com teaembassy.com tigernutplanet.com usaginy.com grand-cafe.cz julies-bezobalu.cz tea.gr tasteoftea.com nashersculpturecenter.org stanley.cafe
ateliermatcha.com thejuiceryworld.com marimbaworld.com noybern.ch mamawangspantry.com matchamatcha.ca teamastermatcha.com lunamatcha.com leramatcha.com kissabo.com kasamachocolate.com
cafes-querry.com freshietea.com hikarilife.com.au sabaibrew.com gotchafreshtea.com bobagarden.cafe thehiveglasgow.com revcoffee.com coffeestoretruck.gr thecoffeestore.gr telyorganics.com
onefolddenver.com christchurchnz.com cafejen.cz ooika.co isshikimatcha.com kaffee-welt24.de macbeeners.ca justmatcha.com milone.com ayelada.com smallbatchcoffeeroasters.co.uk""".split())
PRODUCT = {"terriblelovecoffee.com": 1209, "weekendsbrooklyn.com": 563, "sirwaltercoffee.com": 562, "zingermansroadhouse.com": 553, "cadinhobakery.com": 553,
           "roxycafenyc.com": 410, "bklynmacs.com": 411, "miffiescoffee.com": 410, "elaichico.com": 410, "roomgroningen.nl": 406, "mizumizu.coffee": 334}
# second look (2026-12-06): sentences the strict filter dropped because the page also had shop words; read by hand, these are cafés saying they use the brand
ADD = {tuple(x.strip().split("|")) for x in """Matchaeologist|bean-there.com;Matchaeologist|drinksaints.com;Matchaful|buenas.coffee;Matchaful|palominocoffee.com;Mizuba Tea Co|archivecoffeeandbar.com;Mizuba Tea Co|brassbirdcoffee.com;
Mizuba Tea Co|cafeconarte.org;Mizuba Tea Co|cafezionj.com;Mizuba Tea Co|orangeblossomco.com;Mizuba Tea Co|stillvibrato.com;Nekohama|greatwhite.cafe;Nekohama|greatwhitebrentwood.com;
Nekohama|huckleberrycafe.com;Nekohama|miloandolive.com;Nekohama|soft-bar.com;Rishi Tea|7amsomewhere.com;Rishi Tea|brimcafe.com;Rishi Tea|cafewrenmilford.com;Rishi Tea|charmerscafe.com;
Rishi Tea|inattesocafe.com;Rishi Tea|kinsleychicago.com;Rishi Tea|mightyoakroasters.com;Rishi Tea|oyevida.com;Rishi Tea|1215vine.com;Rocky's|asecoffee.com;Rocky's|enjoycoffee.co;
Spirit Tea|cfcoffeecompany.com;Spirit Tea|horizonlinecoffee.com;Spirit Tea|swadesicafe.com;Marukyu|milocafe.fr;Marukyu Koyamaen|milocafe.fr;Marukyu Koyamaen|muskcafeandbar.com.au;Yamamasa|muskcafeandbar.com.au;
Jade Leaf Matcha|thebuoysf.com;Jade Leaf Matcha|whiterabbitcoffee.com;Osada Tea|duchesscoffeeco.com;Ippodo|coffeeuproastery.com;Ito En|mokeskitchen.com;Matcha Maiden|1in20.com.au;
Wabi Matcha|cabletop.co.nz;Wabi Matcha|shirogelato.com;Tenzo Tea|coraltreecafe.com;Teapigs|stamfordcoffeecompany.co.uk""".replace(chr(10), "").split(";") if x.strip()}
ALIAS = {"Hug The Tea": "Hug the Tea", "Yamamasa": "Yamamasa Koyamaen", "Marukyu": "Marukyu Koyamaen"}
NOT_IN_DB = {"Thunder Thunder Tea", "Hug The Tea", "Michi Usucha", "Wabi Matcha", "Isshiki Matcha", "Eli Tea Bar", "Wazuka", "Matcha Nude"}


def main():
    # rows: hand-checked, kept in the repo. brand_rows.json = first reviews (2026-12-06); brand_approved.json = rows approved from later weekly candidates (brand_review.json)
    rows = json.load(io.open(HERE + "/brand_rows.json", encoding="utf-8"))
    ap = HERE + "/brand_approved.json"
    if os.path.exists(ap): rows += json.load(io.open(ap, encoding="utf-8"))
    rows = [[ALIAS.get(r[0], r[0])] + list(r[1:]) for r in rows]
    db = sqlite3.connect(ROOT + "/data/matcha.db")
    prods = {}
    for pid, bn, pn in db.execute("select p.id,b.name,p.product_name from products p join brands b on b.id=p.brand_id"): prods.setdefault(bn, []).append((pid, pn))
    brand_names = {r[0] for r in db.execute("select name from brands")}
    byhost = {}
    for f in glob.glob(ROOT + "/data/cafes/*.json"):
        for c in json.load(io.open(f, encoding="utf-8")):
            if isinstance(c, dict) and c.get("url"): byhost.setdefault(mp.host(c["url"]), []).append(c["id"])
    out, skipped = {}, []
    for brand, host, url, text in rows:
        if host in EXCLUDE: continue
        if brand not in brand_names: skipped.append((brand, host)); continue
        q = re.sub(r"\s+", " ", text).strip()
        b0 = re.search(re.escape(brand.split()[0]), q, re.I)
        s = max(0, (b0.start() if b0 else 0) - 70); q = q[s:s + 170]
        if s > 0 and " " in q: q = "…" + q.split(" ", 1)[1]
        if len(text) > s + 170 and " " in q: q = q.rsplit(" ", 1)[0] + "…"
        q = q.strip(" ,;-|·")
        pid = PRODUCT.get(host)  # a product page is linked only where the sentence itself names the product (checked by hand)
        out.setdefault(host, []).append({"brand": brand, "quote": q, "page": url, "product": pid, "cafes": byhost.get(host, [])})
    # one entry per host+brand
    flat = {}
    for host, lst in out.items():
        seen = set()
        for e in lst:
            if e["brand"] in seen: continue
            seen.add(e["brand"]); flat.setdefault(host, []).append(e)
    json.dump(flat, io.open(ROOT + "/data/cafe-matcha-brands.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    n = sum(len(e["cafes"]) for l in flat.values() for e in l)
    multi = {h: len(l[0]["cafes"]) for h, l in flat.items() if len(l[0]["cafes"]) > 1}
    print(len(flat), "hosts;", n, "café rows; skipped (brand not on our site):", skipped, "; multi-café hosts:", multi)


if __name__ == "__main__":
    main()
