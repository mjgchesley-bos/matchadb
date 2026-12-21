import http from "node:http";
import https from "node:https";

// Which cafés have an owner, an owner page or owner events (supabase/owned_cafes.sql). A café page used to ask Supabase three questions on every
// render; crawlers render tens of thousands of cafés, so that alone used up the free plan's data allowance. Now one small list is read at most
// every 30 seconds per server, and a café that is not on it skips the questions. A claim or an edit shows up within that time.
// Returns null when the list can't be had (the SQL has not been run, or Supabase didn't answer): callers then ask per café, as before.
// Plain node http on purpose: Next's cached fetch would make every café page rebuild on this request's schedule (same reason as b2c-overlay.ts).
const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_dnmAgCJBuiLfaLYCOmv25w_AMkQd0dS";
const TTL_MS = 30_000;
const FAIL_TTL_MS = 30_000;

let cached: { ids: Set<string> | null; at: number } | null = null;
let inflight: Promise<Set<string> | null> | null = null;

function fetchIds(): Promise<Set<string> | null> {
  return new Promise((resolve) => {
    const url = new URL(`${URL_BASE}/rest/v1/rpc/owned_cafe_ids`);
    const req = (url.protocol === "http:" ? http : https).request(url, { method: "POST", timeout: 4000, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", "Content-Length": "2" } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (d) => (body += d));
      res.on("end", () => {
        try {
          const rows = res.statusCode === 200 ? JSON.parse(body) : null;
          resolve(Array.isArray(rows) ? new Set(rows.filter((x): x is string => typeof x === "string")) : null);
        } catch {
          resolve(null);
        }
      });
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
    req.end("{}");
  });
}

export async function ownedCafeIds(): Promise<Set<string> | null> {
  if (cached && Date.now() - cached.at < (cached.ids ? TTL_MS : FAIL_TTL_MS)) return cached.ids;
  inflight ??= fetchIds().then((ids) => {
    // a failed read keeps the last good list rather than switching every café back to per-café questions
    cached = { ids: ids ?? cached?.ids ?? null, at: Date.now() };
    return cached.ids;
  }).finally(() => { inflight = null; });
  return inflight;
}

// False only when we KNOW the café has nothing: the list was read and the café is not on it.
export async function mayHaveOwnerContent(cafeId: string): Promise<boolean> {
  const ids = await ownedCafeIds();
  return ids === null || ids.has(cafeId);
}
