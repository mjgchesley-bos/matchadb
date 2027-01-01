// Where each brand will actually ship. Matcha is bought from specific online
// shops, and a few of them serve one region only (a Portuguese retailer that
// ships inside the EU, a US store that does not ship abroad). Showing those to
// shoppers who cannot buy them is noise, so the site hides them by default for
// the region the shopper picks and labels them wherever they do appear.
//
// Only restrictions the brand's own policy page states outright are recorded.
// A brand that is not listed here is treated as "no known restriction" and is
// never hidden or flagged -- absence is not evidence of a limit. Add an entry
// only after reading the brand's shipping policy, and keep its source URL.

export type ShipRegion = "US" | "CA" | "UK" | "EU" | "AU" | "JP";

export const SHIP_REGION_LABEL: Record<ShipRegion, string> = {
  US: "United States",
  CA: "Canada",
  UK: "United Kingdom",
  EU: "European Union",
  AU: "Australia",
  JP: "Japan",
};

export const SHIP_REGIONS = Object.keys(SHIP_REGION_LABEL) as ShipRegion[];

export type BrandShipping = {
  // Verified to ship to these regions and no others.
  only?: ShipRegion[];
  // Verified NOT to ship to these regions; everywhere else is unknown/open.
  not?: ShipRegion[];
  // What the brand's own page says, in plain words.
  note: string;
  source: string;
  checked: string; // YYYY-MM-DD the policy was read
};

export const BRAND_SHIPPING: Record<string, BrandShipping> = {
  "Happy Latte": {
    not: ["US", "CA", "UK", "EU", "AU", "JP"],
    note: "Delivers to Tenerife and the other Canary Islands only; mainland delivery is not available.",
    source: "https://happylatte.eu/en/matcha/",
    checked: "2027-01-01",
  },
  "Cha Cha Matcha": {
    only: ["US", "CA"],
    note: "Ships to the U.S., Puerto Rico and Canada.",
    source: "https://chachamatcha.com/pages/faq",
    checked: "2026-10-29",
  },
  Dona: {
    only: ["US"],
    note: "Ships to the continental U.S. only.",
    source: "https://drinkdona.com/policies/shipping-policy",
    checked: "2026-10-29",
  },
  "Mantra Matcha": {
    only: ["US"],
    note: "Does not ship outside the U.S.",
    source: "https://mantramatcha.com/policies/shipping-policy",
    checked: "2026-10-29",
  },
  "Matcha Nude": {
    only: ["US"],
    note: "Ships within the United States only.",
    source: "https://matchanude.com/policies/shipping-policy",
    checked: "2026-10-29",
  },
  MatchaDNA: {
    only: ["US"],
    note: "Ships to the US only.",
    source: "https://matchadna.com/policies/shipping-policy",
    checked: "2026-10-29",
  },
  "Naoki Matcha": {
    only: ["US"],
    note: "Orders can only be shipped to addresses in the USA.",
    source: "https://naokimatcha.com/policies/shipping-policy",
    checked: "2026-10-29",
  },
  Ujido: {
    only: ["US"],
    note: "Ships within the USA only.",
    source: "https://ujido.com/pages/shipping-returns",
    checked: "2026-10-29",
  },
  "Matcha Ninja": {
    not: ["US"],
    note: "Ships to Canada, Europe and the rest of the world, but states it does not currently ship to the USA.",
    source: "https://matchaninja.com/policies/shipping-policy",
    checked: "2026-10-29",
  },
  "Aiya Europe": {
    only: ["EU", "UK"],
    note: "Ships to EU countries, the UK, Switzerland, Norway and the United Arab Emirates.",
    source: "https://aiyatea.com/en/shipping-costs-delivery/",
    checked: "2026-11-30",
  },
  "AO Tea": {
    only: ["EU"],
    note: "Ships from Portugal to EU countries and does not offer standard shipping worldwide.",
    source: "https://aotea.store/policies/shipping-policy",
    checked: "2026-10-29",
  },
};

/** False only when the brand's own page says it does not ship to `region`. */
export function brandShipsTo(brand: string, region: ShipRegion): boolean {
  const s = BRAND_SHIPPING[brand];
  if (!s) return true;
  if (s.only) return s.only.includes(region);
  if (s.not) return !s.not.includes(region);
  return true;
}

/** Brands that are verified NOT to ship to `region` (hidden by the filter). */
export function brandsNotShippingTo(region: ShipRegion): string[] {
  return Object.keys(BRAND_SHIPPING).filter((b) => !brandShipsTo(b, region));
}

export function parseShipRegion(v: string | undefined): ShipRegion | undefined {
  return SHIP_REGIONS.includes(v as ShipRegion) ? (v as ShipRegion) : undefined;
}

/**
 * The "ships to" choice from the URL. Nothing is hidden unless the visitor picks
 * a region: an unset (or "any") value means every product is shown, so a brand
 * that only ships to some regions, like AO Tea, still turns up in a general search.
 */
export function resolveShipsTo(v: string | undefined): ShipRegion | undefined {
  return parseShipRegion(v);
}

const EU_COUNTRIES = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" "));

/** The shopping region implied by a visitor's country (from the CDN's country header, else the region in Accept-Language), or undefined. */
export function shipRegionFromHeaders(h: { get(name: string): string | null }): ShipRegion | undefined {
  let cc = (h.get("cloudfront-viewer-country") || h.get("x-vercel-ip-country") || "").toUpperCase();
  if (!cc) cc = ((h.get("accept-language") || "").split(",")[0].match(/-([A-Za-z]{2})\b/)?.[1] || "").toUpperCase();
  if (cc === "US") return "US";
  if (cc === "CA") return "CA";
  if (cc === "GB") return "UK";
  if (cc === "AU") return "AU";
  if (cc === "JP") return "JP";
  return EU_COUNTRIES.has(cc) ? "EU" : undefined;
}

/** Short label for a restricted brand, or null when no restriction is known. */
export function shippingLabel(brand: string): string | null {
  const s = BRAND_SHIPPING[brand];
  if (!s) return null;
  if (s.only) {
    const names = s.only.map((r) => (r === "US" ? "US" : r === "UK" ? "UK" : r === "EU" ? "EU" : SHIP_REGION_LABEL[r]));
    return `Ships to ${names.join(" & ")} only`;
  }
  if (s.not) return `Doesn't ship to the ${s.not.map((r) => (r === "US" ? "US" : SHIP_REGION_LABEL[r])).join(" or ")}`;
  return null;
}

export function shippingInfo(brand: string): BrandShipping | null {
  return BRAND_SHIPPING[brand] ?? null;
}
