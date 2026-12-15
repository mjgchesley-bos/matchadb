import { matchaItems } from "./matcha-only";
import { verifiedFacts } from "./blocked-phones";
import fs from "node:fs";
import path from "node:path";

// Researched write-ups for individual cafés (data/cafe-profiles.json, keyed by café id): a short story, menu highlights, hours, facts,
// links and the sources each came from. Kept apart from data/cafes/*.json because the weekly refresh rewrites those files.
// Only facts a named source states go in here; the sources are kept with each profile.
export type CafeProfile = {
  about?: string;
  matcha?: string;
  menu?: { name: string; note?: string; price?: string }[];
  hours?: string[];
  // "website": the hours were read from the café's own site (the page then says so, not "as reported at opening").
  hoursFrom?: "website";
  facts?: [string, string][];
  links?: { label: string; url: string }[];
  // Things the café sells in its own shop (name, price as the shop shows it, a short note, the product page). Text and links only: product photos stay on the café's own site.
  shop?: { name: string; price?: string; note?: string; url: string }[];
  // Set when the shop was copied from another location on the same website (scripts/cafes/profiles/share_shops.py): the website's host.
  shopFrom?: string;
  sources?: { label: string; url: string }[];
};

// Cafés that also sell packaged matcha to take home (public/data/take-home.json, the list the Matcha map's "Shop" filter reads). One profile, two roles.
let takeHome: Set<string> | null = null;
export function isTakeHome(id: string): boolean {
  if (!takeHome) {
    try {
      takeHome = new Set(JSON.parse(fs.readFileSync(path.join(process.cwd(), "public", "data", "take-home.json"), "utf8")) as string[]);
    } catch {
      takeHome = new Set();
    }
  }
  return takeHome.has(id);
}

let all: Record<string, CafeProfile> | null = null;
export function getCafeProfile(id: string): CafeProfile | null {
  if (!all) {
    try {
      all = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "cafe-profiles.json"), "utf8"));
    } catch {
      all = {};
    }
  }
  const p = all?.[id];
  if (!p) return null;
  return p.menu ? { ...p, menu: matchaItems(p.menu) } : p;  // matcha items only (src/lib/matcha-only.ts)
}

// Facts read from a café's own website by the crawl (data/cafe-extras.json, keyed by café id): phone, opening hours, a one-line
// description and social profiles. Hours and phone are only kept for cafés that have a website of their own (not shared by a chain).
export type CafeExtras = { phone?: string; hours?: string[]; desc?: string; social?: Record<string, string>; host?: string };
let extras: Record<string, CafeExtras> | null = null;
export function getCafeExtras(id: string): CafeExtras | null {
  if (!extras) {
    try {
      extras = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "cafe-extras.json"), "utf8"));
    } catch {
      extras = {};
    }
  }
  const e = extras?.[id];
  if (!e) return null;
  // OWNER RULE 2026-11-30: only facts the café itself shows its customers (checked by scripts/cafes/weekly/verify_facts.py). The phone is checked where it is shown.
  const v = verifiedFacts(id);
  const social = Object.fromEntries(Object.entries(e.social ?? {}).filter(([k]) => v.s?.includes(k)));
  return { phone: e.phone, host: e.host, hours: v.o ? e.hours : undefined, desc: v.x ? e.desc : undefined, social: Object.keys(social).length ? social : undefined };
}
