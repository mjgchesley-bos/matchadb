import { getBrandFacets } from "@/lib/db";
import { REGION_CONTENT } from "@/lib/region-content";
import { SUPPLIERS, buyerFlags, type ProductType, type SupplierView } from "@/lib/suppliers";

// Every supplier with what a buyer filters and compares on (server only: it reads the product database). Used by /wholesale and
// /wholesale/compare. Where the matcha is grown and which grades exist come from the products we list for each supplier's brands.

// Regions the site already has pages for; a few small neighbors fold into them, anything else is "Other".
const KNOWN_REGIONS = Object.keys(REGION_CONTENT);
export const REGION_ORDER = [...KNOWN_REGIONS, "Other"];
const FOLD: Record<string, string> = { Kakegawa: "Shizuoka", Aichi: "Nishio", Zhejiang: "China" };
const regionOf = (r: string): string => {
  const k = FOLD[r] ?? r;
  return KNOWN_REGIONS.includes(k) ? k : "Other";
};

export async function supplierViews(): Promise<SupplierView[]> {
  const facets = await getBrandFacets([...new Set(SUPPLIERS.flatMap((s) => s.brands))]);
  return SUPPLIERS.map((s) => {
    const regions = new Set<string>();
    const types = new Set<ProductType>();
    for (const b of s.brands) {
      const f = facets[b];
      if (!f) continue;
      f.regions.forEach((r) => regions.add(regionOf(r)));
      if (f.grades.includes("Ceremonial")) types.add("ceremonial");
      if (f.grades.includes("Culinary") || f.grades.includes("Latte grade")) types.add("culinary");
      if (f.organic) types.add("organic");
    }
    if (s.profile) {
      // No brand in the database: use what the supplier states.
      if (s.profile.origins.includes("China")) regions.add("China");
      const text = `${s.profile.products.join(" ")} ${s.profile.organic}`;
      if (/ceremonial/i.test(text)) types.add("ceremonial");
      if (/culinary|latte/i.test(text)) types.add("culinary");
      if (/organic/i.test(text)) types.add("organic");
    }
    return { ...s, regions: [...regions], types: [...types], ...buyerFlags(s) };
  });
}
