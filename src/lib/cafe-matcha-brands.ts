import fs from "node:fs";
import path from "node:path";

// Which matcha a café says it uses, in its own words (data/cafe-matcha-brands.json, built by scripts/cafes/weekly/brand_links.py from the
// visible text of the café's own website; hand-checked). Keyed by café id here, with the sentence, the page it was on, and the brand (and product) it names.
export type CafeMatchaBrand = { brand: string; quote: string; page: string; product: number | null; name?: string; locations: number };

let byCafe: Record<string, CafeMatchaBrand[]> | null = null;
export function getCafeMatchaBrands(id: string): CafeMatchaBrand[] {
  if (!byCafe) {
    byCafe = {};
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "cafe-matcha-brands.json"), "utf8")) as Record<
        string,
        { brand: string; quote: string; page: string; product: number | null; name?: string; cafes: string[] }[]
      >;
      for (const list of Object.values(raw))
        for (const e of list)
          for (const cid of e.cafes) (byCafe[cid] ??= []).push({ brand: e.brand, quote: e.quote, page: e.page, product: e.product, name: e.name, locations: e.cafes.length });
    } catch {
      byCafe = {};
    }
  }
  return byCafe[id] ?? [];
}
