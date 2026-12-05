import fs from "node:fs";
import path from "node:path";

// Europe (2026-12-04): menu items with prices and opening hours, as each café's own website writes them
// (data/eu-menus.json and data/eu-hours.json, read by scripts/cafes/weekly/eu_pages.py from the text a visitor can see).
export type EuHours = { h: string[]; u: string; d: string };
export type EuMenu = { i: [string, string, string][]; u: string; d: string };

const cache: Record<string, Record<string, unknown>> = {};
function load<T>(name: "eu-hours" | "eu-menus"): Record<string, T> {
  if (!cache[name]) {
    try {
      cache[name] = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", name === "eu-hours" ? "eu-hours.json" : "eu-menus.json"), "utf8"));
    } catch {
      cache[name] = {};
    }
  }
  return cache[name] as Record<string, T>;
}
export const euHours = (id: string): EuHours | null => load<EuHours>("eu-hours")[id] ?? null;
export const euMenu = (id: string): EuMenu | null => load<EuMenu>("eu-menus")[id] ?? null;

// The countries whose local-language café and city pages are listed in the sitemaps and carry local search words in their titles.
export const LOCAL_LANG: Record<string, "de" | "fr" | "es"> = { DE: "de", AT: "de", FR: "fr", ES: "es" };
