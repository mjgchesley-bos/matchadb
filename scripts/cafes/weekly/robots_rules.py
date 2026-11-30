"""robots.txt rules, read correctly. Use this, never urllib.robotparser: the standard library ends a group at the first blank line (so every
rule after it is ignored) and does not understand * or $ wildcards.

Follows RFC 9309: the group naming our bot applies, otherwise the "*" group; blank lines and comments do not end a group; the longest matching
rule wins and Allow wins a tie. An unreachable or missing robots.txt allows everything (a 401/403 answer on robots.txt itself blocks the site)."""
import re, urllib.parse, urllib.request, urllib.error

BOT = "matchadb"


def parse(text):
    """[(allow: bool, pattern)] that apply to us."""
    groups, agents, in_rules = {}, [], True
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, value = (p.strip() for p in line.split(":", 1))
        key = key.lower().lstrip("﻿")
        if key == "user-agent":
            if in_rules:
                agents, in_rules = [], False
            agents.append(value.lower())
            groups.setdefault(value.lower(), [])
        elif key in ("allow", "disallow"):
            in_rules = True
            if value:
                for a in agents:
                    groups[a].append((key == "allow", value))
    ours = [r for a, rules in groups.items() if BOT in a for r in rules]
    return ours if any(BOT in a for a in groups) else groups.get("*", [])


def _regex(pattern):
    end = pattern.endswith("$")
    body = ".*".join(re.escape(p) for p in (pattern[:-1] if end else pattern).split("*"))
    return re.compile(body + ("$" if end else ""))


def _norm(s):
    return urllib.parse.unquote(s)


def allowed(rules, url):
    u = urllib.parse.urlsplit(url)
    path = _norm((u.path or "/") + ("?" + u.query if u.query else ""))
    best = (-1, True)
    for ok, pattern in rules:
        if _regex(_norm(pattern)).match(path):
            score = (len(pattern), ok)
            if score > best:
                best = score
    return best[1]


def load(origin, ua, timeout=15):
    """Rules for a site ("https://host")."""
    try:
        with urllib.request.urlopen(urllib.request.Request(origin + "/robots.txt", headers={"User-Agent": ua}), timeout=timeout) as r:
            return parse(r.read(500000).decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        return [(False, "/")] if e.code in (401, 403) else []
    except Exception:
        return []


if __name__ == "__main__":
    sample = "User-agent: *\nDisallow: /wp-admin/\nAllow: /wp-admin/ajax\n\n# api\nDisallow: /wp-json/\nDisallow: /*?*s=\nDisallow: /*.pdf$\n\nUser-agent: otherbot\nDisallow: /\n"
    r = parse(sample)
    cases = {"/": True, "/wp-json/x": False, "/wp-admin/z": False, "/wp-admin/ajax": True, "/shop?s=tea": False, "/shop?page=2": True, "/m.pdf": False, "/m.pdf?x=1": True}
    for path, want in cases.items():
        assert allowed(r, "https://a.example" + path) is want, path
    assert allowed(parse("User-agent: *\n\nDisallow: /\n"), "https://a.example/x") is False
    assert allowed(parse("User-agent: MatchaDB-cafe-check\nDisallow:\n\nUser-agent: *\nDisallow: /\n"), "https://a.example/x") is True
    print("robots_rules: all checks pass")
