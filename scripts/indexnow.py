"""Tell search engines which pages changed, through IndexNow (Bing, and through Bing's index ChatGPT search, Copilot, DuckDuckGo, Yahoo; also
Yandex, Naver, Seznam). Google does not use IndexNow.

usage: python scripts/indexnow.py                 -> every URL in /sitemap.xml (hubs, city and country pages, guides, products ...)
       python scripts/indexnow.py --cafes ids.txt -> also the café pages of the ids in that file (one id per line), e.g. cafés added this week
The key is public by design: the engine checks that https://www.matchadb.com/<key>.txt holds the same key. At most 10,000 URLs per request.
"""
import json, os, re, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://www.matchadb.com"
KEY = open(os.path.join(ROOT, "scripts", "indexnow.key.txt"), encoding="utf-8").read().strip()
UA = {"User-Agent": "MatchaDB-IndexNow/1.0 (+https://www.matchadb.com)"}


def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read().decode("utf-8", "replace")


def main():
    urls = re.findall(r"<loc>([^<]+)</loc>", get(SITE + "/sitemap.xml"))
    if "--cafes" in sys.argv:
        ids = [l.strip() for l in open(sys.argv[sys.argv.index("--cafes") + 1], encoding="utf-8") if l.strip()]
        for i in range(0, len(ids), 60):
            for r in json.loads(get(SITE + "/api/cafes/lookup?ids=" + ",".join(ids[i:i + 60]))):
                if r.get("slug"): urls.append(SITE + "/cafes/" + r["slug"])
    urls = list(dict.fromkeys(u.replace("&amp;", "&") for u in urls if u.startswith(SITE)))
    print(len(urls), "URLs")
    for i in range(0, len(urls), 10000):
        body = json.dumps({"host": "www.matchadb.com", "key": KEY, "keyLocation": f"{SITE}/{KEY}.txt", "urlList": urls[i:i + 10000]}).encode()
        req = urllib.request.Request("https://api.indexnow.org/indexnow", data=body, headers={**UA, "Content-Type": "application/json; charset=utf-8"})
        try:
            r = urllib.request.urlopen(req, timeout=60); print("batch", i // 10000 + 1, "accepted, HTTP", r.status)
        except urllib.error.HTTPError as e:
            print("batch", i // 10000 + 1, "refused, HTTP", e.code, e.read()[:200])      # 403 = key file not live yet; 422 = URL/host mismatch; 429 = slow down


if __name__ == "__main__":
    main()
