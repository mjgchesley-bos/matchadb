// How MatchaDB asks a seller for a page: under its own name, within robots.txt, one request at a time
// per shop, and no second try after a refusal. Robots reading matches scripts/cafes/weekly/robots_rules.py
// (RFC 9309).

export const USER_AGENT = "MatchaDB-price-check/1.0 (+https://www.matchadb.com)";
const BOT = "matchadb";
const HEADERS = { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml", "Accept-Language": "en-US,en;q=0.9" };
const CHALLENGE_TITLE_RE = /<title[^>]*>[^<]*(just a moment|attention required|access denied|verifying your connection|checking your browser)/i;

export function parseRobots(text) {
  const groups = new Map();
  let agents = [];
  let inRules = true;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    const at = line.indexOf(":");
    if (at < 0) continue;
    const key = line.slice(0, at).trim().toLowerCase().replace(/^﻿/, "");
    const value = line.slice(at + 1).trim();
    if (key === "user-agent") {
      if (inRules) { agents = []; inRules = false; }
      agents.push(value.toLowerCase());
      if (!groups.has(value.toLowerCase())) groups.set(value.toLowerCase(), []);
    } else if (key === "allow" || key === "disallow") {
      inRules = true;
      if (value) for (const a of agents) groups.get(a).push([key === "allow", value]);
    }
  }
  const ours = [...groups.keys()].filter((a) => a.includes(BOT));
  return ours.length ? ours.flatMap((a) => groups.get(a)) : groups.get("*") || [];
}

const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

function toRegExp(pattern) {
  const end = pattern.endsWith("$");
  const body = (end ? pattern.slice(0, -1) : pattern).split("*").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp("^" + body + (end ? "$" : ""));
}

// Longest matching rule wins; Allow wins a tie.
export function isAllowed(rules, url) {
  const u = new URL(url);
  const path = decode(u.pathname + u.search);
  let best = [-1, true];
  for (const [ok, pattern] of rules) {
    if (!toRegExp(decode(pattern)).test(path)) continue;
    if (pattern.length > best[0] || (pattern.length === best[0] && ok)) best = [pattern.length, ok];
  }
  return best[1];
}

const robotsCache = new Map();
async function robotsFor(origin) {
  if (!robotsCache.has(origin)) {
    robotsCache.set(origin, (async () => {
      try {
        const res = await fetch(origin + "/robots.txt", { headers: HEADERS, signal: AbortSignal.timeout(15000) });
        if (res.status === 401 || res.status === 403 || res.status === 429) return [[false, "/"]];
        return res.ok ? parseRobots(await res.text()) : [];
      } catch {
        return [];
      }
    })());
  }
  return robotsCache.get(origin);
}

// Returns {ok, html} | {blocked} (the shop refused: ask it nothing more this run) | {disallowed} | {notFound} | {error}.
export async function politeFetch(url) {
  if (!isAllowed(await robotsFor(new URL(url).origin), url)) return { disallowed: true };
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
      if (res.status === 401 || res.status === 403 || res.status === 429 || res.status === 503) return { blocked: true, status: res.status };
      if (res.status === 404 || res.status === 410) return { notFound: true, status: res.status };
      const html = await res.text();
      if (CHALLENGE_TITLE_RE.test(html)) return { blocked: true, status: res.status };
      return { ok: true, status: res.status, html };
    } catch (err) {
      // A dropped connection is not a refusal: one more try.
      if (attempt >= 1) return { error: String(err.message || err) };
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

// A failed read never erases the last good one.
export function mergeResult(existing, result) {
  const old = existing[result.id];
  if (result.status !== "ok" && old?.status === "ok") {
    existing[result.id] = { ...old, lastAttempt: { status: result.status, at: new Date().toISOString() } };
  } else {
    existing[result.id] = result;
  }
}
