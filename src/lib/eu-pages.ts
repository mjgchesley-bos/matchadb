import fs from "node:fs";
import path from "node:path";
import { matchaRows } from "./matcha-only";

// Europe (2026-12-04): menu items with prices and opening hours, as each café's own website writes them
// (data/eu-menus.json and data/eu-hours.json, read by scripts/cafes/weekly/eu_pages.py from the text a visitor can see).
// Asia and Oceania (2026-12-05): the same, in data/ap-*.json (asia_pages.py). The names below keep "eu" but cover both.
export type EuHours = { h: string[]; u: string; d: string };
export type EuMenu = { i: [string, string, string][]; u: string; d: string };

const cache: Record<string, Record<string, unknown>> = {};
function load<T>(name: "eu-hours" | "eu-menus"): Record<string, T> {
  if (!cache[name]) {
    try {
      const kind = name === "eu-hours" ? "hours" : "menus";
      const read = (region: "eu" | "ap" | "us") => JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", `${region}-${kind}.json`), "utf8"));
      cache[name] = { ...read("eu"), ...read("ap"), ...(kind === "hours" ? read("us") : {}) };  // the US has hours only (us_hours.py)
    } catch {
      cache[name] = {};
    }
  }
  return cache[name] as Record<string, T>;
}
export const euHours = (id: string): EuHours | null => load<EuHours>("eu-hours")[id] ?? null;
const euMenuCache = new Map<string, EuMenu | null>();
export function euMenu(id: string): EuMenu | null {
  if (euMenuCache.has(id)) return euMenuCache.get(id)!;
  const m = load<EuMenu>("eu-menus")[id];
  const rows = m ? matchaRows(m.i) : [];
  const out = m && rows.length ? { ...m, i: rows } : null;  // matcha items only; a menu with none is no menu
  euMenuCache.set(id, out);
  return out;
}

// The countries whose local-language café and city pages are listed in the sitemaps and carry local search words in their titles.
export const LOCAL_LANG: Record<string, "de" | "fr" | "es" | "ko"> = { DE: "de", AT: "de", FR: "fr", ES: "es", KR: "ko" };
