import { cafeSlug, parseCafeSlug, type Cafe } from "@/lib/cafe-types";
import { getPlaceIndex, type CityEntry } from "@/lib/cafe-places";
import { removedIndex } from "@/lib/cafes-removed";

// A café page that used to exist. Thousands of them still show in Google after the quality audits took the venues off the map, and visitors
// landed on a bare "not found" (421 clicks in 28 days, Nov 2026). Instead they get one honest line about why it is gone and the matcha cafés
// that ARE in the same town. The page is noindex, so Google drops it in its own time.
export type GoneCafe = { id: string; name: string | null; why: string; hub: CityEntry | null; cafes: Cafe[] };

// One plain sentence per kind of removal. Facts only: what we could or could not confirm, never a judgement of the business.
// A business that asked to be taken down is not named again.
function reason(why: string): { text: string; named: boolean } {
  const w = why.toLowerCase();
  if (/owner request|asked (us )?(not|to be removed)|personal/.test(w)) return { text: "This listing was removed at the business's request.", named: false };
  if (/closed/.test(w)) return { text: "Its own website or notice says it has closed.", named: true };
  if (/duplicate/.test(w)) return { text: "It was a second copy of another listing.", named: true };
  if (/chain|outlets|franchise/.test(w)) return { text: "It belongs to a large chain. The map lists independent cafés and a few matcha specialists.", named: true };
  if (/no fixed|pop-?up|\bcart\b|trailer|\bstall\b|home-based|residential|not a (venue|caf)|no venue|unrelated|agency|not food|cannot (load|verify)|not found/.test(w)) return { text: "We could not confirm a café at a fixed address for it.", named: true };
  if (/no matcha|matcha only|no drink|dessert|restaurant|bakery|ice-cream|retail|product|review|whisk|sweets/.test(w)) return { text: "We could not confirm a matcha drink on its own menu, and the map only lists places where we could.", named: true };
  return { text: "It did not meet the map's listing rules when we last checked.", named: true };
}

// The three-letter country code a town's cafés carry in their addresses ("aut" for Innsbruck).
const countryKey = (e: CityEntry): string => /-([a-z]{3})-(?:fsq[0-9a-f]{7}|[0-9a-f]{10})$/.exec(cafeSlug(e.cafes[0]))?.[1].toUpperCase() ?? "";

export function goneCafe(slug: string): GoneCafe | null {
  const p = parseCafeSlug(slug);
  if (!p) return null;
  const rec = removedIndex()[p.id] ?? null;
  const r = reason(rec?.[3] ?? "");
  // The town is in the address itself: "...-battle-creek-mi-<id>" (US: city + state) or "...-innsbruck-aut-<id>" (elsewhere: city + country).
  const head = slug.slice(0, Math.max(0, slug.length - p.id.length - p.key.length - 2));
  const us = p.key.length === 2;
  let hub: CityEntry | null = null, hubBase = "";
  if (head) {
    for (const e of getPlaceIndex().cities.values()) {
      if (us !== (e.cc === "US")) continue;
      if (us && e.state.toUpperCase() !== p.key) continue;
      const base = us ? e.slug.slice(0, e.slug.length - e.state.length - 1) : e.slug;
      if (!base || !(head === base || head.endsWith("-" + base))) continue;
      if (!us && countryKey(e) !== p.key) continue;
      if (base.length > hubBase.length) { hub = e; hubBase = base; }   // "new-york" beats "york"
    }
  }
  const score = (c: Cafe) => (c.focus ? 2 : 0) + (c.via === "name" ? 1 : 0);
  const cafes = hub ? [...hub.cafes].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name)).slice(0, 12) : [];
  return { id: p.id, name: r.named ? rec?.[0] ?? null : null, why: r.text, hub, cafes };
}
