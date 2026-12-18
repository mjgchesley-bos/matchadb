import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// A plain GET of an address an owner typed: https only, never a private or local address (checked again after every redirect), robots.txt honoured,
// honest user agent, size cap. Used by the owner tools that read a link (café events, wholesale catalogue).
export const UA = "MatchaDB-owner-autofill/1.0 (+https://www.matchadb.com)";

const privateIp = (ip: string) => {
  if (ip.includes(":")) return /^(::1?$|f[cd]|fe80|::ffff:(10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168|0)\.)/i.test(ip);
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224 || (a === 100 && b >= 64 && b <= 127);
};
async function safe(u: URL): Promise<boolean> {
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  const h = u.hostname;
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(h)) return false;
  try {
    if (isIP(h)) return !privateIp(h);
    const addrs = await lookup(h, { all: true });
    return addrs.length > 0 && addrs.every((a) => !privateIp(a.address));
  } catch { return false; }
}
async function allowed(u: URL): Promise<boolean> {
  try {
    const r = await fetch(`${u.origin}/robots.txt`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000) });
    if (r.status === 401 || r.status === 403) return false;
    if (!r.ok) return true;
    let applies = false;
    for (const line of (await r.text()).split(/\r?\n/)) {
      const l = line.split("#")[0].trim();
      if (/^user-agent:/i.test(l)) applies = l.slice(11).trim() === "*" || /matchadb/i.test(l);
      else if (applies && /^disallow:/i.test(l)) {
        const rule = l.slice(9).trim();
        if (rule && (u.pathname + u.search).startsWith(rule)) return false;
      }
    }
    return true;
  } catch { return true; }
}

export async function safeFetch(start: string, accept = "text/html,application/pdf", max = 3_000_000, typeOk: RegExp = /html|pdf/): Promise<{ type: string; body: Buffer; url: string } | null> {
  let u = new URL(start);
  for (let hop = 0; hop < 4; hop++) {
    if (!(await safe(u)) || !(await allowed(u))) return null;
    const r = await fetch(u, { headers: { "User-Agent": UA, Accept: accept }, redirect: "manual", signal: AbortSignal.timeout(12000) });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { u = new URL(r.headers.get("location")!, u); continue; }
    if (!r.ok) return null;
    const type = (r.headers.get("content-type") ?? "").toLowerCase();
    if (!typeOk.test(type)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > max ? null : { type, body: buf, url: u.href };
  }
  return null;
}
