import { sortProducts, type SortKey } from "./seller-signals";
import initSqlJs, { type Database } from "sql.js";
import fs from "node:fs";
import path from "node:path";
import { PRICE_TIER_CHEAP_MAX, PRICE_TIER_MID_MAX } from "./price";
import { getExternalLinkInfo } from "./links";
import { PLACES } from "./places";
import { brandsNotShippingTo, type ShipRegion } from "./shipping";
import { BRAND_RECOGNITION_SCORES, DEFAULT_RECOGNITION_SCORE, getBrandRecognitionScore } from "./brand-recognition";
import type { BrandMatchaInfo } from "./store-types";
import { SUPPLIERS } from "./suppliers";
import { applyOwnerListings, fetchOwnerListings } from "./b2c-overlay";
import { PRODUCT_KIND_ENTRIES, productKind } from "./product-kinds";

// The built database plus the products business owners list (b2c-overlay.ts). The owners' list is checked at most every
// OWNER_TTL_MS; the database is rebuilt in memory only when that list changes.
const OWNER_TTL_MS = 30_000;   // what a business saves shows within half a minute (the editor says so); 5 s used up the free plan's data allowance
let engine: Promise<{ SQL: initSqlJs.SqlJsStatic; file: Buffer }> | null = null;
let current: { db: Database; sig: string } | null = null;
let checkedAt = 0;
let refreshing: Promise<Database> | null = null;

async function loadEngine() {
  const SQL = await initSqlJs({
    // sql.js needs to locate its .wasm file at runtime
    locateFile: (file: string) =>
      path.join(process.cwd(), "node_modules", "sql.js", "dist", file),
  });
  return { SQL, file: fs.readFileSync(path.join(process.cwd(), "data", "matcha.db")) };
}

async function refreshDb(): Promise<Database> {
  const [{ SQL, file }, rows] = await Promise.all([(engine ??= loadEngine()), fetchOwnerListings()]);
  checkedAt = Date.now();
  const sig = JSON.stringify(rows ?? []);
  if (current && (rows === null || sig === current.sig)) return current.db;
  const db = new SQL.Database(new Uint8Array(file));   // a copy: sql.js writes into the buffer it is given
  applyOwnerListings(db, rows ?? []);
  // Hojicha, latte mixes and the like keep their package price but get no per-gram price, so no matcha comparison counts them.
  for (const [brand, name] of PRODUCT_KIND_ENTRIES) {
    db.run("UPDATE products SET price_per_gram = NULL WHERE product_name = ? AND brand_id IN (SELECT id FROM brands WHERE name = ?)", [name, brand]);
  }
  const old = current?.db;
  current = { db, sig };
  comparablePricesCache = null;
  if (old) setTimeout(() => old.close(), 30_000).unref?.();   // after any request still reading it has finished
  return db;
}

// Cached across requests within the same server process/lambda instance.
export function getDb(): Promise<Database> {
  if (current && Date.now() - checkedAt < OWNER_TTL_MS) return Promise.resolve(current.db);
  refreshing ??= refreshDb().finally(() => { refreshing = null; });
  return refreshing;
}

// Look for owner changes on the very next read. Called after an edit or a removal, and by pages cached for a day each time they are rebuilt
// (a rebuild that used a list a few seconds old would keep the old details for the whole day).
export function recheckOwnerListings(): void {
  checkedAt = 0;
}

export type ProductPriceRow = {
  id: number;
  product_id: number;
  size_grams: number;
  price_native: number | null;
  price_currency: string;
  price_usd: number | null;
  fx_converted: number;
  fx_rate_date: string | null;
  needs_review: number;
  all_amounts_json: string;
  inferred: number;
};

export type ProductRow = {
  id: number;
  brand_id: number;
  brand_name: string;
  product_name: string;
  price_usd: number | null;
  price_per_gram: number | null;
  price_size_grams: number | null;
  price_native: number | null;
  price_currency: string | null;
  price_needs_review: number;
  price_review_reason: string | null;
  fx_converted: number;
  fx_rate_date: string | null;
  grade: string | null;
  cultivar: string | null;
  region: string | null;
  organic_certified: number;
  source_url: string | null;
  has_contradictions: number;
  not_found: number;
  page_notes: string | null;
  price_link_only: number;
  tasting_notes: string | null;
  flavor_tags: string;
  use_tags: string;
  // Set when the brand's own account lists the product (b2c-overlay.ts).
  provided_by_brand?: number;
  owner_photo?: string | null;
  owner_description?: string | null;
  disclosed_json?: string;        // the product page's own fields (getBrandProducts and getProductById only)
  owner_seller?: string | null;   // the business that listed it, when that is not the brand itself
  // Only present on getProductById's `SELECT p.*` -- other queries here
  // select an explicit column list that doesn't include these, so they're
  // optional rather than columns every ProductRow is guaranteed to carry.
  l_theanine_mg_g?: number | null;
  l_theanine_source?: string | null;
  l_theanine_note?: string | null;
  egcg_mg_g?: number | null;
  egcg_source?: string | null;
  egcg_note?: string | null;
};

function rowsToObjects<T>(result: initSqlJs.QueryExecResult[]): T[] {
  if (result.length === 0) return [];
  const { columns, values } = result[0];
  return values.map((row) => {
    const obj: Record<string, unknown> = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj as T;
  });
}

export type BrowseFilters = {
  q?: string;
  brand?: string;
  grades?: string[];
  region?: string;
  flavors?: string[];
  uses?: string[];
  organicOnly?: boolean;
  hasContradictionsOnly?: boolean;
  // Only brands that run a wholesale or trade program (see data/suppliers.json).
  wholesaleOnly?: boolean;
  minPrice?: number;
  maxPrice?: number;
  // Hide products from brands that are verified not to ship to this region
  // (see shipping.ts). Undefined = show everything.
  shipsTo?: ShipRegion;
  // Order of the results. Undefined = the recommended order (brand recognition). See seller-signals.ts.
  sort?: SortKey;
  page?: number;
  pageSize?: number;
};

// SQL fragment (plus params) excluding brands that don't ship to `region`.
function notShippedClause(region: ShipRegion | undefined): { sql: string; params: string[] } | null {
  if (!region) return null;
  const brands = brandsNotShippingTo(region);
  if (!brands.length) return null;
  return { sql: `b.name NOT IN (${brands.map(() => "?").join(",")})`, params: brands };
}

// How many products a shopper in `region` is not shown because their brand
// states it doesn't ship there -- surfaced on the page so nothing vanishes silently.
export async function getHiddenByShippingCount(region: ShipRegion): Promise<number> {
  const brands = brandsNotShippingTo(region);
  if (!brands.length) return 0;
  const db = await getDb();
  const res = db.exec(
    `SELECT COUNT(*) FROM products p JOIN brands b ON p.brand_id = b.id WHERE p.not_found = 0 AND b.name IN (${brands.map(() => "?").join(",")})`,
    brands
  );
  return res.length ? (res[0].values[0][0] as number) : 0;
}

// Products that match the current search and filters but are left out because their
// brand doesn't ship to the shopper's region -- with the brands behind them, so the
// page can say exactly what is hidden (e.g. "AO Tea ships to the EU only") instead of
// showing an empty result with no explanation.
export async function getHiddenMatches(filters: BrowseFilters): Promise<{ count: number; brands: string[] }> {
  const blocked = filters.shipsTo ? brandsNotShippingTo(filters.shipsTo) : [];
  if (!blocked.length) return { count: 0, brands: [] };
  const db = await getDb();
  const { where, params } = buildWhereClause({ ...filters, shipsTo: undefined });
  const res = db.exec(
    `SELECT b.name, COUNT(*) FROM products p JOIN brands b ON p.brand_id = b.id
     WHERE ${[...where, `b.name IN (${blocked.map(() => "?").join(",")})`].join(" AND ")}
     GROUP BY b.name ORDER BY COUNT(*) DESC, b.name`,
    [...params, ...blocked]
  );
  const rows = res.length ? (res[0].values as [string, number][]) : [];
  return { count: rows.reduce((n, r) => n + r[1], 0), brands: rows.map((r) => r[0]) };
}

function buildWhereClause(filters: BrowseFilters): { where: string[]; params: (string | number)[] } {
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (filters.q) {
    where.push("(p.product_name LIKE ? OR b.name LIKE ?)");
    params.push(`%${filters.q}%`, `%${filters.q}%`);
  }
  if (filters.brand) {
    where.push("b.name = ?");
    params.push(filters.brand);
  }
  if (filters.grades && filters.grades.length > 0) {
    // Checking multiple grades means "any of these" (a product has exactly
    // one grade) -- standard faceted-search convention: OR within a facet,
    // AND across facets.
    where.push(`p.grade IN (${filters.grades.map(() => "?").join(",")})`);
    params.push(...filters.grades);
  }
  if (filters.region) {
    where.push("p.region = ?");
    params.push(filters.region);
  }
  if (filters.flavors && filters.flavors.length > 0) {
    // flavor_tags is a JSON array string, e.g. ["Sweet","Umami"] -- a quoted
    // substring match is exact enough here since tag names are a fixed,
    // known vocabulary with no risk of one tag name containing another.
    // Selecting multiple flavors means "any of these," same OR-within-facet
    // convention as grade.
    where.push(`(${filters.flavors.map(() => "p.flavor_tags LIKE ?").join(" OR ")})`);
    params.push(...filters.flavors.map((f) => `%"${f}"%`));
  }
  if (filters.uses && filters.uses.length > 0) {
    where.push(`(${filters.uses.map(() => "p.use_tags LIKE ?").join(" OR ")})`);
    params.push(...filters.uses.map((u) => `%"${u}"%`));
  }
  if (filters.organicOnly) {
    where.push("p.organic_certified = 1");
  }
  if (filters.hasContradictionsOnly) {
    where.push("p.has_contradictions = 1");
  }
  if (filters.wholesaleOnly) {
    const names = [...new Set(SUPPLIERS.flatMap((s) => s.brands))];
    where.push(`b.name IN (${names.map(() => "?").join(",")})`);
    params.push(...names);
  }
  if (filters.minPrice != null) {
    where.push("p.price_usd >= ?");
    params.push(filters.minPrice);
  }
  if (filters.maxPrice != null) {
    where.push("p.price_usd <= ?");
    params.push(filters.maxPrice);
  }
  const shipping = notShippedClause(filters.shipsTo);
  if (shipping) {
    where.push(shipping.sql);
    params.push(...shipping.params);
  }

  return { where, params };
}

// Default /browse ordering used to be pure alphabetical by brand name,
// which surfaced whichever brand happens to start with "A" with equal
// weight to a widely-recognized retail name or a genuinely reputable
// specialty tea house -- see brand-recognition.ts for why/how the score
// itself is assigned. Built as a parameterized SQL CASE (not a template-
// interpolated string) so brand names with quotes/special characters can't
// break the query; params bind 1:1 with the `?` placeholders in order.
function buildRecognitionOrderBy(): { sql: string; params: (string | number)[] } {
  const entries = Object.entries(BRAND_RECOGNITION_SCORES);
  const whens = entries.map(() => "WHEN ? THEN ?").join(" ");
  const params: (string | number)[] = [];
  for (const [name, score] of entries) params.push(name, score);
  params.push(DEFAULT_RECOGNITION_SCORE);
  return { sql: `CASE b.name ${whens} ELSE ? END`, params };
}

export async function getProducts(filters: BrowseFilters) {
  const db = await getDb();
  const page = filters.page && filters.page > 0 ? filters.page : 1;
  const pageSize = filters.pageSize && filters.pageSize > 0 ? filters.pageSize : 24;
  const offset = (page - 1) * pageSize;

  const { where, params } = buildWhereClause(filters);
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const countRes = db.exec(
    `SELECT COUNT(*) as total FROM products p JOIN brands b ON p.brand_id = b.id ${whereSql}`,
    params
  );
  const total = countRes.length ? (countRes[0].values[0][0] as number) : 0;

  const { sql: recognitionCaseSql, params: recognitionParams } = buildRecognitionOrderBy();

  const dataRes = db.exec(
    `SELECT p.id, p.brand_id, b.name as brand_name, p.product_name, p.price_usd, p.price_per_gram,
            p.price_size_grams, p.price_native, p.price_currency, p.price_needs_review,
            p.price_review_reason, p.fx_converted, p.fx_rate_date,
            p.grade, p.cultivar, p.region, p.organic_certified, p.source_url,
            p.has_contradictions, p.not_found, p.page_notes, p.price_link_only,
            p.tasting_notes, p.flavor_tags, p.use_tags, p.provided_by_brand, p.owner_seller
     FROM products p
     JOIN brands b ON p.brand_id = b.id
     ${whereSql}
     ORDER BY ${recognitionCaseSql} DESC, b.name COLLATE NOCASE, p.product_name COLLATE NOCASE
     ${filters.sort ? "" : "LIMIT ? OFFSET ?"}`,
    filters.sort ? [...params, ...recognitionParams] : [...params, ...recognitionParams, pageSize, offset]
  );

  // A chosen sort uses figures that live outside the database (seller ratings and listing dates), so the whole matching set
  // (at most the full catalogue, about 1,200 rows) is ordered here and then cut to the page.
  const all = rowsToObjects<ProductRow>(dataRes);
  const products = filters.sort ? sortProducts(all, filters.sort).slice(offset, offset + pageSize) : all;

  return { products, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

// No sales or traffic data exists to derive real popularity from, so this
// is an editorial call -- the same brands already featured in the "names
// serious matcha drinkers know" section on the home page. Exported so that
// section and this query share one list instead of drifting apart.
export const POPULAR_BRANDS = ["Marukyu Koyamaen", "Ippodo", "Kettl", "Aiya", "Rocky's", "Hekisuien"];

// Both curated home-page sections (this one and getTieredPicks) are meant
// to represent a brand's actual matcha, not whichever SKU happens to be
// cheapest per gram -- novelty delivery formats (single-serve sticks,
// pods, instant cubes, pre-mixed sweetened latte blends, snack "bites",
// liquid concentrate) routinely undercut real loose-powder tins on a
// per-gram basis without being what the brand is actually known for.
// Checked against all 728 product names before shipping this list --
// zero false positives, every match is genuinely one of these formats.
// Scoped to these two curation queries only: a shopper who searches
// /browse for "sticks" should still find them, this just keeps them out
// of the "here's what's good" picks.
export const EXCLUDE_NOVELTY_FORMATS_SQL = `
    p.product_name NOT LIKE '%stick%' AND p.product_name NOT LIKE '%pod%' AND
    p.product_name NOT LIKE '%packet%' AND p.product_name NOT LIKE '%sachet%' AND
    p.product_name NOT LIKE '%instant%' AND p.product_name NOT LIKE '%concentrate%' AND
    p.product_name NOT LIKE '%bite%' AND p.product_name NOT LIKE '%latte mix%' AND
    p.product_name NOT LIKE '%to-go%' AND p.product_name NOT LIKE '%to go%' AND
    p.product_name NOT LIKE '%single-serve%' AND p.product_name NOT LIKE '%single serve%' AND
    p.product_name NOT LIKE '%cube%' AND
    (p.product_name NOT LIKE '%sweetened%' OR p.product_name LIKE '%unsweetened%')`;

// The home page's default (no filters applied) product grid used to just
// be alphabetical, which surfaced whatever brand starts with "A" rather
// than anything a visitor would recognize. This picks one product per
// brand at a time (round-robin), ordered by brand-recognition.ts's score
// (highest first) rather than a fixed 6-brand list -- so with a 9-product
// grid, the best-documented, cheapest-per-gram product from each of the
// top-scored brands is shown first, then a second product from each fills
// remaining slots -- no single brand dominates the grid. Sorting on
// price_per_gram puts NULLs (products priced by count rather than weight,
// e.g. anything sold as "10 sticks" instead of grams) first in plain SQLite
// ASC order, which would make an unpriced product look like the cheapest --
// the explicit IS NULL check forces real prices to sort ahead of that.
export async function getPopularProducts(limit: number, shipsTo?: ShipRegion): Promise<ProductRow[]> {
  const db = await getDb();
  const shipping = notShippedClause(shipsTo);
  const res = db.exec(
    `SELECT p.id, p.brand_id, b.name as brand_name, p.product_name, p.price_usd, p.price_per_gram,
            p.price_size_grams, p.price_native, p.price_currency, p.price_needs_review,
            p.price_review_reason, p.fx_converted, p.fx_rate_date,
            p.grade, p.cultivar, p.region, p.organic_certified, p.source_url,
            p.has_contradictions, p.not_found, p.page_notes, p.price_link_only,
            p.tasting_notes, p.flavor_tags, p.use_tags, p.provided_by_brand, p.owner_seller
     FROM products p
     JOIN brands b ON p.brand_id = b.id
     WHERE p.not_found = 0 AND ${EXCLUDE_NOVELTY_FORMATS_SQL}${shipping ? ` AND ${shipping.sql}` : ""}
     ORDER BY
       (p.grade IN ('Ceremonial','Koicha','Usucha')) DESC,
       (p.grade IS NOT NULL AND p.region IS NOT NULL AND p.flavor_tags != '[]') DESC,
       (p.price_per_gram IS NULL) ASC,
       p.price_per_gram ASC`,
    shipping ? shipping.params : []
  );
  const rows = rowsToObjects<ProductRow>(res);

  const byBrand = new Map<string, ProductRow[]>();
  for (const r of rows) {
    if (!byBrand.has(r.brand_name)) byBrand.set(r.brand_name, []);
    byBrand.get(r.brand_name)!.push(r);
  }
  const brandsWithProducts = [...byBrand.keys()].sort(
    (a, b) => getBrandRecognitionScore(b) - getBrandRecognitionScore(a) || a.localeCompare(b)
  );

  const picks: ProductRow[] = [];
  for (let round = 0; picks.length < limit && round < 10; round++) {
    let addedThisRound = false;
    for (const brand of brandsWithProducts) {
      const candidate = byBrand.get(brand)![round];
      if (candidate) {
        picks.push(candidate);
        addedThisRound = true;
        if (picks.length >= limit) break;
      }
    }
    if (!addedThisRound) break;
  }
  return picks;
}

// Products by id, in the order given (used for the home page's "Popular right now" column).
// Skips products that are unverifiable or that the shopper's region can't be shipped to.
export async function getProductsByIds(ids: number[], shipsTo?: ShipRegion): Promise<ProductRow[]> {
  if (!ids.length) return [];
  const db = await getDb();
  const shipping = notShippedClause(shipsTo);
  const res = db.exec(
    `SELECT p.id, p.brand_id, b.name as brand_name, p.product_name, p.price_usd, p.price_per_gram,
            p.price_size_grams, p.price_native, p.price_currency, p.price_needs_review,
            p.price_review_reason, p.fx_converted, p.fx_rate_date,
            p.grade, p.cultivar, p.region, p.organic_certified, p.source_url,
            p.has_contradictions, p.not_found, p.page_notes, p.price_link_only,
            p.tasting_notes, p.flavor_tags, p.use_tags, p.provided_by_brand, p.owner_seller
     FROM products p
     JOIN brands b ON p.brand_id = b.id
     WHERE p.not_found = 0 AND p.id IN (${ids.map(() => "?").join(",")})${shipping ? ` AND ${shipping.sql}` : ""}`,
    [...ids, ...(shipping ? shipping.params : [])]
  );
  const byId = new Map(rowsToObjects<ProductRow>(res).map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is ProductRow => !!r);
}

// One representative product per price tier (cheap/mid/premium) under the
// current filters -- only returned when all three tiers actually have a
// match, per the "present as a match when all 3 are applicable" brief.
// Within a tier, prefers the most completely-documented product (has grade,
// region, and at least one flavor tag) as a tiebreaker, then cheapest.
export async function getTieredPicks(filters: BrowseFilters) {
  const db = await getDb();
  const { where, params } = buildWhereClause(filters);
  const baseWhere = `${where.length ? where.join(" AND ") + " AND " : ""}${EXCLUDE_NOVELTY_FORMATS_SQL} AND `;

  const columns = `p.id, p.brand_id, b.name as brand_name, p.product_name, p.price_usd, p.price_per_gram,
            p.price_size_grams, p.price_native, p.price_currency, p.price_needs_review,
            p.price_review_reason, p.fx_converted, p.fx_rate_date,
            p.grade, p.cultivar, p.region, p.organic_certified, p.source_url,
            p.has_contradictions, p.not_found, p.page_notes, p.price_link_only,
            p.tasting_notes, p.flavor_tags, p.use_tags`;

  function pickForRange(rangeSql: string, rangeParams: number[]) {
    const res = db.exec(
      `SELECT ${columns}
       FROM products p
       JOIN brands b ON p.brand_id = b.id
       WHERE ${baseWhere}${rangeSql}
       ORDER BY
         (p.grade IS NOT NULL AND p.region IS NOT NULL AND p.flavor_tags != '[]') DESC,
         p.price_per_gram ASC
       LIMIT 1`,
      [...params, ...rangeParams]
    );
    const rows = rowsToObjects<ProductRow>(res);
    return rows[0] || null;
  }

  const cheap = pickForRange("p.price_per_gram IS NOT NULL AND p.price_per_gram <= ?", [PRICE_TIER_CHEAP_MAX]);
  const mid = pickForRange(
    "p.price_per_gram IS NOT NULL AND p.price_per_gram > ? AND p.price_per_gram <= ?",
    [PRICE_TIER_CHEAP_MAX, PRICE_TIER_MID_MAX]
  );
  const premium = pickForRange("p.price_per_gram IS NOT NULL AND p.price_per_gram > ?", [PRICE_TIER_MID_MAX]);

  if (!cheap || !mid || !premium) return null;
  return { cheap, mid, premium };
}

// How many products carry each grade, use and flavour tag, among those that ship to `shipsTo` (all products when it is not set).
// Shown beside the tick boxes in the Product database's filter rail.
export type FacetCounts = { grades: Record<string, number>; uses: Record<string, number>; flavors: Record<string, number> };
export async function getFacetCounts(shipsTo?: ShipRegion): Promise<FacetCounts> {
  const db = await getDb();
  const shipping = notShippedClause(shipsTo);
  const rows = rowsToObjects<{ grade: string | null; use_tags: string; flavor_tags: string }>(
    db.exec(`SELECT p.grade, p.use_tags, p.flavor_tags FROM products p JOIN brands b ON b.id = p.brand_id${shipping ? ` WHERE ${shipping.sql}` : ""}`, shipping?.params ?? [])
  );
  const out: FacetCounts = { grades: {}, uses: {}, flavors: {} };
  const add = (m: Record<string, number>, k: string) => {
    m[k] = (m[k] ?? 0) + 1;
  };
  for (const r of rows) {
    if (r.grade) add(out.grades, r.grade);
    for (const u of JSON.parse(r.use_tags || "[]") as string[]) add(out.uses, u);
    for (const f of JSON.parse(r.flavor_tags || "[]") as string[]) add(out.flavors, f);
  }
  return out;
}

export async function getFilterOptions() {
  const db = await getDb();
  const brands = rowsToObjects<{ name: string }>(
    db.exec("SELECT name FROM brands ORDER BY name COLLATE NOCASE")
  ).map((r) => r.name);
  const grades = rowsToObjects<{ grade: string }>(
    db.exec("SELECT DISTINCT grade FROM products WHERE grade IS NOT NULL ORDER BY grade")
  ).map((r) => r.grade);
  const regions = rowsToObjects<{ region: string }>(
    db.exec("SELECT DISTINCT region FROM products WHERE region IS NOT NULL ORDER BY region")
  ).map((r) => r.region);
  const flavorRows = rowsToObjects<{ flavor_tags: string }>(
    db.exec("SELECT flavor_tags FROM products WHERE flavor_tags != '[]'")
  );
  const flavorSet = new Set<string>();
  for (const r of flavorRows) {
    for (const tag of JSON.parse(r.flavor_tags) as string[]) flavorSet.add(tag);
  }
  const flavors = [...flavorSet].sort();
  const useRows = rowsToObjects<{ use_tags: string }>(
    db.exec("SELECT use_tags FROM products WHERE use_tags != '[]'")
  );
  const useSet = new Set<string>();
  for (const r of useRows) {
    for (const tag of JSON.parse(r.use_tags) as string[]) useSet.add(tag);
  }
  const uses = [...useSet].sort();
  return { brands, grades, regions, flavors, uses };
}

export type ComparablePrice = {
  id: number;
  brand: string;
  region: string | null;
  grade: string | null;
  pricePerGram: number;
};

// Every product with a confirmed price AND a stated size, as price per gram.
// Computed as price / size (not read from price_per_gram, which is null for
// every yen/pound/euro-priced product) and limited to the same trustworthy
// set the region pages use: unreviewed, weight-priced, not-unverifiable.
// The database is read-only for the life of a server process, so this is
// computed once and reused by every page that wants price context.
let comparablePricesCache: ComparablePrice[] | null = null;

export async function getComparablePrices(): Promise<ComparablePrice[]> {
  if (comparablePricesCache) return comparablePricesCache;
  const db = await getDb();
  const rows = rowsToObjects<{
    id: number;
    brand: string;
    product_name: string;
    region: string | null;
    grade: string | null;
    price_usd: number;
    price_size_grams: number;
  }>(
    db.exec(
      `SELECT p.id, b.name as brand, p.product_name, p.region, p.grade, p.price_usd, p.price_size_grams
       FROM products p JOIN brands b ON p.brand_id = b.id
       WHERE p.not_found = 0 AND p.price_needs_review = 0 AND p.price_link_only = 0
         AND p.price_usd > 0 AND p.price_size_grams > 0 AND p.owner_seller IS NULL`   // another seller's price isn't the brand's price
    )
  );
  comparablePricesCache = rows.filter((r) => !productKind(r.brand, r.product_name)).map((r) => ({
    id: r.id,
    brand: r.brand,
    region: r.region,
    grade: r.grade,
    pricePerGram: r.price_usd / r.price_size_grams,
  }));
  return comparablePricesCache;
}

export type RegionSummary = {
  region: string;
  productCount: number;
  brandCount: number;
  pricedCount: number;
  // Medians and quartiles, never means: a handful of tiny competition-lot
  // tins priced at hundreds of dollars drag a region's average (Uji's was
  // ~$8.5/g) far above what a typical product costs.
  medianPricePerGram: number | null;
  p25PricePerGram: number | null;
  p75PricePerGram: number | null;
  grades: { grade: string; count: number }[];
  organicShare: number;
  topFlavors: { tag: string; share: number }[];
  topBrands: { name: string; count: number }[];
};

function quantile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export async function getRegionSummary(region: string): Promise<RegionSummary | null> {
  const db = await getDb();
  const rows = rowsToObjects<{
    brand_name: string;
    product_name: string;
    price_usd: number | null;
    price_size_grams: number | null;
    price_needs_review: number;
    price_link_only: number;
    grade: string | null;
    organic_certified: number;
    flavor_tags: string;
  }>(
    db.exec(
      `SELECT b.name as brand_name, p.product_name, p.price_usd, p.price_size_grams, p.price_needs_review,
              p.price_link_only, p.grade, p.organic_certified, p.flavor_tags
       FROM products p JOIN brands b ON p.brand_id = b.id
       WHERE p.region = ? AND p.not_found = 0`,
      [region]
    )
  );
  if (rows.length === 0) return null;

  // Computed here as price / size rather than read from price_per_gram: that
  // column is null for every yen/pound/euro-priced product (conversion
  // happens after it's derived), which would silently drop all of them from
  // a region's median. Unreviewed, weight-priced products only.
  const prices = rows
    .filter(
      (r) =>
        r.price_usd != null &&
        r.price_usd > 0 &&
        r.price_size_grams != null &&
        r.price_size_grams > 0 &&
        r.price_needs_review === 0 &&
        r.price_link_only === 0 &&
        !productKind(r.brand_name, r.product_name)
    )
    .map((r) => r.price_usd! / r.price_size_grams!)
    .sort((a, b) => a - b);

  const gradeCounts = new Map<string, number>();
  const brandCounts = new Map<string, number>();
  const flavorCounts = new Map<string, number>();
  let withFlavors = 0;
  let organic = 0;
  for (const r of rows) {
    if (r.grade) gradeCounts.set(r.grade, (gradeCounts.get(r.grade) ?? 0) + 1);
    brandCounts.set(r.brand_name, (brandCounts.get(r.brand_name) ?? 0) + 1);
    if (r.organic_certified === 1) organic++;
    const tags = JSON.parse(r.flavor_tags) as string[];
    if (tags.length > 0) withFlavors++;
    for (const t of tags) flavorCounts.set(t, (flavorCounts.get(t) ?? 0) + 1);
  }

  return {
    region,
    productCount: rows.length,
    brandCount: brandCounts.size,
    pricedCount: prices.length,
    medianPricePerGram: quantile(prices, 0.5),
    p25PricePerGram: quantile(prices, 0.25),
    p75PricePerGram: quantile(prices, 0.75),
    grades: [...gradeCounts].map(([grade, count]) => ({ grade, count })).sort((a, b) => b.count - a.count),
    organicShare: organic / rows.length,
    topFlavors: [...flavorCounts]
      .map(([tag, count]) => ({ tag, share: withFlavors ? count / withFlavors : 0 }))
      .sort((a, b) => b.share - a.share)
      .slice(0, 5),
    topBrands: [...brandCounts]
      .map(([name, count]) => ({ name, count }))
      .sort(
        (a, b) =>
          getBrandRecognitionScore(b.name) - getBrandRecognitionScore(a.name) ||
          b.count - a.count ||
          a.name.localeCompare(b.name)
      )
      .slice(0, 8),
  };
}

export async function getRegionCounts() {
  const db = await getDb();
  return rowsToObjects<{ region: string; count: number }>(
    db.exec(
      "SELECT region, COUNT(*) as count FROM products WHERE region IS NOT NULL GROUP BY region ORDER BY count DESC"
    )
  );
}

export type BrandCount = { brand: string; count: number };
export type PlaceBreakdown = { key: string; count: number; brands: BrandCount[] };
export type MapBreakdown = { regions: Record<string, BrandCount[]>; places: PlaceBreakdown[] };

// The free-text fields where brands describe where a product's leaf comes from.
const ORIGIN_FIELDS = [
  "region_farm", "origin_region", "origin", "region_origin", "sourcing_region", "producer", "maker",
  "tea_gardens", "tea_garden", "farm", "farm_region", "farm_location_detail", "origin_region_farm",
  "sourcing", "region", "growing_details", "harvest_info", "origin_claim", "sourcing_details",
  "region_of_origin", "origin_general", "leaf_sourcing_official_site", "farm_location",
];

let mapBreakdownCache: MapBreakdown | null = null;

// Which brands sit behind each map number: per region, and per named district
// (Ogura, Kirishima...) where a brand's own origin text names one. Places only
// count when the product's region bucket matches, and a place needs two or more
// products to appear, so one stray mention never makes a pin.
export async function getMapBreakdown(): Promise<MapBreakdown> {
  if (mapBreakdownCache) return mapBreakdownCache;
  const db = await getDb();
  const rows = rowsToObjects<{ brand: string; region: string; disclosed_json: string | null }>(
    db.exec(
      "SELECT b.name AS brand, p.region AS region, p.disclosed_json AS disclosed_json FROM products p JOIN brands b ON b.id = p.brand_id WHERE p.region IS NOT NULL"
    )
  );
  const regions = new Map<string, Map<string, number>>();
  const placeCounts = new Map<string, Map<string, number>>();
  const matchers = PLACES.map((pl) => ({ pl, re: new RegExp(`(?<![A-Za-z])(?:${pl.terms.join("|")})(?![a-z])`, "i") }));
  const bump = (m: Map<string, Map<string, number>>, key: string, brand: string) => {
    const inner = m.get(key) ?? new Map<string, number>();
    inner.set(brand, (inner.get(brand) ?? 0) + 1);
    m.set(key, inner);
  };
  for (const row of rows) {
    bump(regions, row.region, row.brand);
    if (!row.disclosed_json) continue;
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(row.disclosed_json);
    } catch {
      continue;
    }
    const text = ORIGIN_FIELDS.map((f) => (typeof o[f] === "string" ? (o[f] as string) : "")).join(" | ");
    for (const { pl, re } of matchers) {
      if (pl.regions.includes(row.region) && re.test(text)) bump(placeCounts, pl.key, row.brand);
    }
  }
  const toList = (m: Map<string, number>): BrandCount[] =>
    [...m].map(([brand, count]) => ({ brand, count })).sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand));
  mapBreakdownCache = {
    regions: Object.fromEntries([...regions].map(([k, v]) => [k, toList(v)])),
    places: [...placeCounts]
      .map(([key, m]) => ({ key, brands: toList(m), count: [...m.values()].reduce((a, b) => a + b, 0) }))
      .filter((p) => p.count >= 2),
  };
  return mapBreakdownCache;
}

// Where a set of brands' products are grown and what grades they come in, from the products in
// the database. Used to describe and filter wholesale suppliers.
export type BrandFacets = { regions: string[]; grades: string[]; organic: boolean };
export async function getBrandFacets(names: string[]): Promise<Record<string, BrandFacets>> {
  if (!names.length) return {};
  const db = await getDb();
  const res = db.exec(
    `SELECT b.name, p.region, p.grade, p.organic_certified FROM products p JOIN brands b ON p.brand_id = b.id
     WHERE b.name IN (${names.map(() => "?").join(",")})`,
    names
  );
  const acc: Record<string, { regions: Set<string>; grades: Set<string>; organic: boolean }> = {};
  for (const [name, region, grade, organic] of (res.length ? res[0].values : []) as [string, string | null, string | null, number | null][]) {
    const e = (acc[name] ??= { regions: new Set(), grades: new Set(), organic: false });
    if (region) e.regions.add(region);
    if (grade) e.grades.add(grade);
    if (organic === 1) e.organic = true;
  }
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, { regions: [...v.regions], grades: [...v.grades], organic: v.organic }]));
}

export async function getProductById(id: number) {
  const db = await getDb();
  const productRes = db.exec(
    `SELECT p.*, b.name as brand_name
     FROM products p JOIN brands b ON p.brand_id = b.id
     WHERE p.id = ?`,
    [id]
  );
  const products = rowsToObjects<ProductRow & { disclosed_json: string }>(productRes);
  if (products.length === 0) return null;
  const product = products[0];

  const contradictions = rowsToObjects<{ contradiction_text: string }>(
    db.exec("SELECT contradiction_text FROM contradictions WHERE product_id = ?", [id])
  ).map((r) => r.contradiction_text);

  const secondarySources = rowsToObjects<{
    source_type: string;
    source_name: string;
    source_url: string;
    finding_json: string;
  }>(
    db.exec(
      "SELECT source_type, source_name, source_url, finding_json FROM secondary_sources WHERE product_id = ? OR (brand_id = ? AND product_id IS NULL)",
      [id, product.brand_id]
    )
  ).map((r) => ({ ...r, finding: JSON.parse(r.finding_json) }));

  const priceVariants = rowsToObjects<ProductPriceRow>(
    db.exec("SELECT * FROM product_prices WHERE product_id = ? ORDER BY size_grams", [id])
  )
    .filter((r, i, all) => all.findIndex((x) => x.size_grams === r.size_grams && x.price_native === r.price_native && x.price_currency === r.price_currency) === i)
    .map((r) => ({ ...r, allAmounts: JSON.parse(r.all_amounts_json) as number[] }));

  return {
    ...product,
    disclosed: JSON.parse(product.disclosed_json),
    flavorTags: JSON.parse(product.flavor_tags) as string[],
    useTags: JSON.parse(product.use_tags) as string[],
    contradictions,
    secondarySources,
    priceVariants,
  };
}

export async function getBrandProducts(brandName: string) {
  const db = await getDb();
  const res = db.exec(
    `SELECT p.id, p.brand_id, b.name as brand_name, p.product_name, p.price_usd, p.price_per_gram,
            p.price_size_grams, p.price_native, p.price_currency, p.price_needs_review,
            p.price_review_reason, p.fx_converted, p.fx_rate_date,
            p.grade, p.cultivar, p.region, p.organic_certified, p.source_url,
            p.has_contradictions, p.not_found, p.page_notes, p.price_link_only,
            p.tasting_notes, p.flavor_tags, p.use_tags, p.provided_by_brand, p.owner_seller, p.disclosed_json
     FROM products p JOIN brands b ON p.brand_id = b.id
     WHERE b.name = ?
     ORDER BY p.product_name COLLATE NOCASE`,
    [brandName]
  );
  return rowsToObjects<ProductRow>(res);
}

// Only returns products that genuinely share a region or grade with the
// given product -- never pads with unrelated results just to fill a "similar
// products" box, since that would be a fake relevance signal for both users
// and crawlers.
export async function getRelatedProducts(
  product: { id: number; region: string | null; grade: string | null },
  limit = 4
): Promise<ProductRow[]> {
  if (!product.region && !product.grade) return [];
  const db = await getDb();
  const res = db.exec(
    `SELECT p.id, p.brand_id, b.name as brand_name, p.product_name, p.price_usd, p.price_per_gram,
            p.price_size_grams, p.price_native, p.price_currency, p.price_needs_review,
            p.price_review_reason, p.fx_converted, p.fx_rate_date,
            p.grade, p.cultivar, p.region, p.organic_certified, p.source_url,
            p.has_contradictions, p.not_found, p.page_notes, p.price_link_only,
            p.tasting_notes, p.flavor_tags, p.use_tags, p.provided_by_brand, p.owner_seller
     FROM products p JOIN brands b ON p.brand_id = b.id
     WHERE p.id != ? AND p.not_found = 0
       AND ((? IS NOT NULL AND p.region = ?) OR (? IS NOT NULL AND p.grade = ?))
     ORDER BY
       (CASE WHEN ? IS NOT NULL AND p.region = ? THEN 2 ELSE 0 END) +
       (CASE WHEN ? IS NOT NULL AND p.grade = ? THEN 1 ELSE 0 END) DESC,
       p.product_name COLLATE NOCASE
     LIMIT ?`,
    [
      product.id,
      product.region, product.region,
      product.grade, product.grade,
      product.region, product.region,
      product.grade, product.grade,
      limit,
    ]
  );
  return rowsToObjects<ProductRow>(res);
}

export type BrandIndexRow = { name: string; products: number };
// Every brand with at least one listed product, best-known first (the same editorial order as /browse), then A to Z.
export async function getBrandIndex(): Promise<BrandIndexRow[]> {
  const db = await getDb();
  const rows = rowsToObjects<{ name: string; n: number }>(
    db.exec("SELECT b.name AS name, COUNT(p.id) AS n FROM brands b JOIN products p ON p.brand_id = b.id WHERE p.not_found = 0 GROUP BY b.id")
  );
  return rows
    .map((r) => ({ name: r.name, products: r.n }))
    .sort((a, b) => getBrandRecognitionScore(b.name) - getBrandRecognitionScore(a.name) || a.name.localeCompare(b.name));
}

export async function getSitemapEntries() {
  const db = await getDb();
  const products = rowsToObjects<{ id: number }>(
    db.exec("SELECT id FROM products WHERE not_found = 0")
  );
  const brands = rowsToObjects<{ name: string }>(
    db.exec("SELECT name FROM brands ORDER BY name COLLATE NOCASE")
  ).map((r) => r.name);
  return { productIds: products.map((p) => p.id), brands };
}

export async function getStats() {
  const db = await getDb();
  const brandCount = db.exec("SELECT COUNT(*) FROM brands")[0].values[0][0] as number;
  const productCount = db.exec("SELECT COUNT(*) FROM products")[0].values[0][0] as number;

  const urlRows = rowsToObjects<{ source_url: string }>(
    db.exec("SELECT source_url FROM products WHERE source_url IS NOT NULL")
  );
  const hostnames = new Set<string>();
  for (const r of urlRows) {
    const link = getExternalLinkInfo(r.source_url);
    if (link) hostnames.add(link.hostname);
  }
  const retailerCount = hostnames.size;

  return { brandCount, productCount, retailerCount };
}

// A short "what kind of matcha does this brand make" summary for each brand name: how many
// products we list, which grades they come in, and the range of listed prices per gram
// (only prices that are verified, not flagged for review). Used by the store finder popup.
export async function getBrandMatchaSummaries(names: string[]): Promise<Record<string, BrandMatchaInfo>> {
  const out: Record<string, BrandMatchaInfo> = {};
  if (!names.length) return out;
  const db = await getDb();
  const res = db.exec(
    `SELECT b.name, p.grade, p.price_per_gram, p.price_needs_review, p.not_found
     FROM products p JOIN brands b ON p.brand_id = b.id
     WHERE b.name IN (${names.map(() => "?").join(",")})`,
    names
  );
  const rows = rowsToObjects<{ name: string; grade: string | null; price_per_gram: number | null; price_needs_review: number; not_found: number }>(res);
  const grades = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const info = (out[r.name] ??= { products: 0, grades: [], perGram: null });
    info.products++;
    if (r.grade) {
      const g = grades.get(r.name) ?? new Map<string, number>();
      g.set(r.grade, (g.get(r.grade) ?? 0) + 1);
      grades.set(r.name, g);
    }
    if (r.price_per_gram != null && !r.price_needs_review && !r.not_found) {
      info.perGram = info.perGram ? [Math.min(info.perGram[0], r.price_per_gram), Math.max(info.perGram[1], r.price_per_gram)] : [r.price_per_gram, r.price_per_gram];
    }
  }
  for (const [name, g] of grades) out[name].grades = [...g].sort((a, b) => b[1] - a[1]).map(([grade]) => grade);
  return out;
}
