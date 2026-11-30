// Products business owners put in the database (supabase/b2c_products.sql, b2c_instant.sql) laid over the built product database in memory, so search, filters,
// brand pages, product pages and the sitemap all include them. A product that takes over a researched entry updates that entry (same page
// address); any other one is added as its own product with an id above OWNER_ID_BASE.
import http from "node:http";
import https from "node:https";
import type { Database } from "sql.js";
import fxRate from "../../data/fx-rate.json";
import { SUPPLIERS } from "./suppliers";
import { productPhotoUrl, type ProductSnapshot } from "./business-products";

export type OwnerListing = ProductSnapshot & { no: number; slugs: string[]; business?: string | null };
export const OWNER_ID_BASE = 1_000_000;

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_dnmAgCJBuiLfaLYCOmv25w_AMkQd0dS";

// Plain node http on purpose: Next's cached fetch would make every page that reads the database rebuild on this request's schedule.
// Null means "couldn't find out" (keep what we had); the database never waits more than a moment for this.
export function fetchOwnerListings(): Promise<OwnerListing[] | null> {
  return new Promise((resolve) => {
    const url = new URL(`${URL_BASE}/rest/v1/rpc/b2c_products`);
    const req = (url.protocol === "http:" ? http : https).request(url, { method: "POST", timeout: 2500, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", "Content-Length": "2" } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (d) => (body += d));
      res.on("end", () => {
        try {
          const rows = res.statusCode === 200 ? JSON.parse(body) : null;
          resolve(Array.isArray(rows) ? (rows as OwnerListing[]) : null);
        } catch {
          resolve(null);
        }
      });
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
    req.end("{}");
  });
}

function toUsd(amount: number, currency: string): number {
  const c = currency.toUpperCase();
  const usd = c === "JPY" ? amount / fxRate.usdToJpy : c === "GBP" ? amount * fxRate.gbpToUsd : c === "EUR" ? amount * fxRate.eurToUsd : c === "AUD" ? amount * fxRate.audToUsd : c === "CAD" ? amount * fxRate.cadToUsd : amount;
  return Math.round(usd * 100) / 100;
}

// A taken-over entry keeps its researched facts, but not the old prices, sizes and price notes: they would argue with the brand's own figures.
function dropResearchedPrices(db: Database, id: number): void {
  const raw = db.exec("SELECT disclosed_json FROM products WHERE id = ?", [id])[0]?.values[0]?.[0];
  const facts = Object.entries(JSON.parse(typeof raw === "string" && raw ? raw : "{}") as Record<string, unknown>).filter(([k]) => !/price|size|weight|cost/i.test(k));
  db.run("UPDATE products SET disclosed_json = ?, page_notes = NULL WHERE id = ?", [JSON.stringify(Object.fromEntries(facts)), id]);
}

export function applyOwnerListings(db: Database, rows: OwnerListing[]): void {
  // the extra columns exist whether or not anyone has listed a product, so queries can always name them
  for (const col of ["provided_by_brand INTEGER NOT NULL DEFAULT 0", "owner_photo TEXT", "owner_description TEXT", "owner_seller TEXT"]) db.run(`ALTER TABLE products ADD COLUMN ${col}`);
  const one = (sql: string, params: (string | number)[]) => db.exec(sql, params)[0]?.values[0]?.[0] as number | undefined;
  // one row that can't be applied is skipped: it must never take the whole database (every page) down with it
  for (const r of rows) {
    try {
      applyOne(db, one, r);
    } catch (e) {
      console.error("owner listing skipped", r?.no, e);
    }
  }
}

function applyOne(db: Database, one: (sql: string, params: (string | number)[]) => number | undefined, r: OwnerListing): void {
  const name = (r.name ?? "").trim(), brand = (r.brand ?? "").trim();
  if (!name || brand.length < 2 || !Number.isInteger(r.no)) return;
  let brandId = one("SELECT id FROM brands WHERE name = ? COLLATE NOCASE", [brand]);
  const researched = brandId !== undefined && one("SELECT id FROM products WHERE brand_id = ? AND id < ? LIMIT 1", [brandId, OWNER_ID_BASE]) !== undefined;
  if (brandId === undefined) {
    db.run("INSERT INTO brands (name) VALUES (?)", [brand]);
    brandId = one("SELECT id FROM brands WHERE name = ?", [brand])!;
  }
  // Only the wholesale listing that sells a brand may replace that brand's researched entry.
  const sellsBrand = SUPPLIERS.some((s) => r.slugs.includes(s.slug) && s.brands.some((b) => b.toLowerCase() === brand.toLowerCase()));
  // Labelled "Provided by the brand" only when that is so: the listing that sells it, or a brand of the business's own name that we hadn't researched.
  // Anyone else's listing is labelled with their business name.
  const business = (r.business ?? "").trim();
  const seller = sellsBrand || (!researched && business.toLowerCase() === brand.toLowerCase()) ? null : business || "a MatchaDB business";
  const existing = r.link_name && sellsBrand ? one("SELECT id FROM products WHERE brand_id = ? AND product_name = ? AND id < ?", [brandId, r.link_name, OWNER_ID_BASE]) : undefined;
  const id = existing ?? OWNER_ID_BASE + r.no;
  if (existing === undefined) db.run("INSERT OR REPLACE INTO products (id, brand_id, product_name, disclosed_json, flavor_tags, use_tags) VALUES (?, ?, ?, '{}', '[]', '[]')", [id, brandId, name]);
  const url = r.url && /^https:\/\//.test(r.url) ? r.url : null;
  db.run(
    `UPDATE products SET product_name = ?, grade = COALESCE(?, grade), cultivar = COALESCE(?, cultivar), region = COALESCE(?, region), source_url = COALESCE(?, source_url),
       not_found = 0, provided_by_brand = 1, owner_photo = ?, owner_description = ?, owner_seller = ? WHERE id = ?`,
    [name, r.grade, r.cultivar, r.region, url, r.photo_path ? productPhotoUrl(r.photo_path) : null, r.description || null, seller, id]
  );
  if (r.price_amount != null && r.currency) {
    const amount = Number(r.price_amount), grams = r.size_grams != null ? Number(r.size_grams) : null;
    const usd = toUsd(amount, r.currency), converted = r.currency === "USD" ? 0 : 1;
    db.run(
      `UPDATE products SET price_usd = ?, price_per_gram = ?, price_size_grams = ?, price_native = ?, price_currency = ?, price_needs_review = 0, price_review_reason = NULL,
         fx_converted = ?, fx_rate_date = ?, price_link_only = 0 WHERE id = ?`,
      [usd, grams ? Math.round((usd / grams) * 10000) / 10000 : null, grams, amount, r.currency, converted, converted ? fxRate.asOf : null, id]
    );
    db.run("DELETE FROM product_prices WHERE product_id = ?", [id]);   // the researched sizes would contradict the brand's current price
    if (existing !== undefined) dropResearchedPrices(db, id);
  }
}
