// The cards a business owner can rearrange on their page, in the standard order (supabase/section_order.sql allows these, plus the retired "web" card, which is ignored).
// Standard order since 2026-12-02: photos and reviews sit above the menu (owner: "keep ratings, reviews, and photos towards the top"). An owner's saved order still wins.
export const CAFE_SECTIONS = ["photos", "reviews", "menu", "shop", "about"] as const;
export type CafeSection = (typeof CAFE_SECTIONS)[number];

export const SUPPLIER_SECTIONS = ["about", "terms", "products", "photos", "files", "contact", "offer", "catalog", "details"] as const;
export type SupplierSection = (typeof SUPPLIER_SECTIONS)[number];

// The owner's saved order, made safe: unknown or repeated names are dropped, and a card that did not exist when they saved
// slots in after its standard neighbour.
export function sectionOrder<K extends string>(saved: readonly string[] | null | undefined, all: readonly K[]): K[] {
  const out = [...new Set(saved ?? [])].filter((k): k is K => (all as readonly string[]).includes(k));
  all.forEach((key, i) => {
    if (out.includes(key)) return;
    const before = all.slice(0, i).reverse().find((k) => out.includes(k));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, key);
  });
  return out;
}
