"""Auto-generated directory pages that pose as a business's website (found 2026-12-13: a closure sweep read "might be permanently closed"
on them). Nothing on them was written by the business, so they are never a website to show and never evidence of a matcha drink.
Also: bot-block pages (perfdrive, which quote our own crawler name back), Amazon product pages and Keurig pod pages."""
import re
DIRECTORY = re.compile(r"(^|\.)(edan\.io|jany\.io|yeeq\.io|keeq\.io|menu-world\.com|9gg\.de|local-cafes\.com|restaurants-us\.com|food96\.com|perfdrive\.com|a\.co|amazon\.com|keurig\.com|placejuice\.com|vitaout\.pw|denoteize\.pw|sidewalk\.pw|coshu\.top)$", re.I)


def is_directory(url):
    host = re.sub(r"^https?://", "", url or "", flags=re.I).split("/")[0].split(":")[0]
    return bool(DIRECTORY.search(host))


def borrowed_page(venue_name, url):
    """A delivery-app restaurant page (food.bolt.eu/<...>/p/<id>-<name>) is evidence only for the restaurant it names. One crawl of the shared
    host had pinned a single Cluj page on venues in other countries (found 2026-12-16)."""
    if re.search(r"heidibakery\.co\.uk/a-z", url or "", re.I):      # Heidi Bakery's A-Z page is evidence for the Heidi cafés only, not for other businesses that were pinned on it (2026-12-19)
        return "heidi" not in (venue_name or "").lower()
    m = re.search(r"food\.bolt\.eu/.*/p/\d+-([^/?#]+)", url or "", re.I)
    if not m: return False
    words = [w for w in re.findall(r"\w+", (venue_name or "").lower()) if len(w) > 3]
    return not any(w in m.group(1).lower() for w in words)
