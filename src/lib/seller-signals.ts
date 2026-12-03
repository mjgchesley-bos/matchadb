// What each seller publishes about a product on its own product page (the page we link to as the source):
//   r = average rating out of 5, n = how many ratings, from the page's schema.org structured data
//   d = the date the seller listed the product (Shopify's public product record)
// MatchaDB does not hold sales, rating or listing-date data of its own, so the "highest rated", "most reviewed" and "newest"
// orders on the Product database, and the stars on product cards, come from here. Always shown as the seller's own figure.
// Rebuilt by scripts/products/seller_signals.py (robots-respecting, resumable).
import raw from "../../data/seller-signals.json";

export type SellerSignal = { r?: number; n?: number; d?: string; at?: string };
const signals = raw as Record<string, SellerSignal>;

export function sellerSignal(productId: number): SellerSignal | undefined {
  return signals[String(productId)];
}

export const SORT_KEYS = ["price-asc", "price-desc", "rated", "reviewed", "newest"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export function toSortKey(v: string | undefined): SortKey | undefined {
  return (SORT_KEYS as readonly string[]).includes(v ?? "") ? (v as SortKey) : undefined;
}

// "Highest rated" uses the average AND the number of ratings together, so a product with one 5-star rating does not outrank
// one with 4.8 from 300 (Baymard: "use both ratings average and number of ratings when sorting by user ratings").
// Each product's average is pulled toward the average of all rated products, by the weight of PRIOR ratings.
const PRIOR = 10;
const rated = Object.values(signals).filter((s) => s.r != null && s.n != null);
const overall = rated.length ? rated.reduce((a, s) => a + s.r!, 0) / rated.length : 4.5;
function ratingScore(s: SellerSignal | undefined): number | null {
  if (!s || s.r == null || s.n == null) return null;
  return (s.n * s.r + PRIOR * overall) / (s.n + PRIOR);
}

type Sortable = { id: number; price_per_gram: number | null; price_needs_review: number };

// Orders rows for one sort choice. Rows with no value for that choice keep their existing (recommended) order at the end.
export function sortProducts<T extends Sortable>(rows: T[], sort: SortKey): T[] {
  const value = (p: T): number | null => {
    const s = sellerSignal(p.id);
    switch (sort) {
      case "price-asc":
        return p.price_per_gram != null && !p.price_needs_review ? p.price_per_gram : null;
      case "price-desc":
        return p.price_per_gram != null && !p.price_needs_review ? -p.price_per_gram : null;
      case "rated": {
        const score = ratingScore(s);
        return score == null ? null : -score;
      }
      case "reviewed":
        return s?.n != null ? -s.n : null;
      case "newest":
        return s?.d ? -Date.parse(s.d) : null;
    }
  };
  return rows
    .map((p, i) => ({ p, i, v: value(p) }))
    .sort((a, b) => (a.v == null ? (b.v == null ? a.i - b.i : 1) : b.v == null ? -1 : a.v - b.v || a.i - b.i))
    .map((x) => x.p);
}
