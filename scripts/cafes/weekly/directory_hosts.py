"""Auto-generated directory pages that pose as a business's website (found 2026-12-13: a closure sweep read "might be permanently closed"
on them). Nothing on them was written by the business, so they are never a website to show and never evidence of a matcha drink.
Also: bot-block pages (perfdrive, which quote our own crawler name back), Amazon product pages and Keurig pod pages."""
import re
DIRECTORY = re.compile(r"(^|\.)(edan\.io|jany\.io|yeeq\.io|keeq\.io|menu-world\.com|9gg\.de|local-cafes\.com|restaurants-us\.com|food96\.com|perfdrive\.com|a\.co|amazon\.com|keurig\.com)$", re.I)


def is_directory(url):
    host = re.sub(r"^https?://", "", url or "", flags=re.I).split("/")[0].split(":")[0]
    return bool(DIRECTORY.search(host))
