import placesData from "../../data/places.json";
import supplierPlaces from "../../data/supplier-places.json";
import type { PlaceInfo } from "@/components/PlaceMap";

// The places a wholesaler lists: where it is based and where its matcha is grown (built by scripts/build-supplier-places.py from the supplier's own text).
const PLACES = placesData as unknown as Record<string, PlaceInfo>;
const BY_SLUG = supplierPlaces as unknown as Record<string, { base: string | null; sources: string[] }>;

export function placesFor(slug: string): { base: PlaceInfo | null; sources: PlaceInfo[] } {
  const e = BY_SLUG[slug];
  if (!e) return { base: null, sources: [] };
  return { base: e.base ? PLACES[e.base] ?? null : null, sources: e.sources.map((k) => PLACES[k]).filter(Boolean) };
}
// "Hangzhou, China": the base's own name plus its country when the name alone is ambiguous.
export const placeLine = (list: PlaceInfo[]): string => list.map((p) => p.label).join(", ");
