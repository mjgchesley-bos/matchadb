// Re-scrapes CURRENT, COMPLETE per-size pricing directly from live product
// pages -- the archived research JSON only ever captured whichever single
// variant happened to be showing at research time, which both undercounts
// (misses other sizes entirely) and goes stale (prices drift over time).
//
// Runs against ONE strategy segment at a time (--strategy=shopify_var_meta,
// json_ld, ...), reading segment membership from
// data/extraction-strategy-scan.json (see scripts/scan-extraction-strategy.mjs).
// Results accumulate in data/live-prices.json, keyed by product id, so
// running additional segments never clobbers earlier ones.
//
// Deliberately conservative about failure: a blocked/challenged fetch is
// recorded as "blocked", never silently merged with "no variants found" --
// those need a retry or a different strategy, not a false "no data" claim.
//
// Usage: node scripts/scrape-live-prices.mjs --strategy=shopify_var_meta

import initSqlJs from "sql.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findWeights, multipackGrams } from "./price-extract.mjs";
import { politeFetch, mergeResult } from "./polite-fetch.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, "..", "data", "matcha.db");
const SCAN_PATH = path.join(__dirname, "..", "data", "extraction-strategy-scan.json");
const OUT_PATH = path.join(__dirname, "..", "data", "live-prices.json");

const strategyArg = process.argv.find((a) => a.startsWith("--strategy="));
const STRATEGY = strategyArg ? strategyArg.split("=")[1] : null;
if (!STRATEGY) {
  console.error("Usage: node scripts/scrape-live-prices.mjs --strategy=<shopify_var_meta|json_ld|...>");
  process.exit(1);
}

// Extracts the FULL `{...}` object starting at `startIndex` (which must
// point at the opening brace) by tracking brace depth character-by-character,
// skipping over braces that appear inside string literals. A naive non-greedy
// regex like /\{[\s\S]*?\};/ truncates at the FIRST "};" it finds, which can
// sit inside a nested object well before the real end -- caught on David's
// Tea, whose variant objects (automated_discount_percentage, metafields,
// etc.) are large enough to contain an internal "};" the simpler sites
// tested first never hit.
function extractBalancedObject(text, startIndex) {
  let depth = 0;
  let inString = false;
  let stringChar = "";
  let escaped = false;
  for (let i = startIndex; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === stringChar) {
        inString = false;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      stringChar = ch;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(startIndex, i + 1);
    }
  }
  return null;
}

function extractShopifyVarMeta(html) {
  const start = html.match(/var\s+meta\s*=\s*\{/);
  if (!start) return null;
  const braceIndex = start.index + start[0].length - 1;
  const jsonText = extractBalancedObject(html, braceIndex);
  if (!jsonText) return null;
  let meta;
  try {
    meta = JSON.parse(jsonText);
  } catch {
    return null;
  }
  const variants = meta?.product?.variants;
  if (!Array.isArray(variants) || variants.length === 0) return null;

  const currMatch = html.match(/Shopify\.currency\s*=\s*\{"active":"([A-Z]{3})"/);
  const currency = currMatch ? currMatch[1] : "USD";

  return variants
    .filter((v) => typeof v.price === "number")
    .map((v) => ({
      label: v.public_title || v.name || "",
      priceNative: v.price / 100,
      currency,
    }));
}

function extractJsonLd(html) {
  const blocks = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
  for (const b of blocks) {
    let data;
    try {
      data = JSON.parse(b[1]);
    } catch {
      continue;
    }
    const graph = Array.isArray(data) ? data : data["@graph"] || [data];
    const product = graph.find((g) => g["@type"] === "Product");
    if (!product) continue;
    const offers = Array.isArray(product.offers) ? product.offers : product.offers ? [product.offers] : [];
    if (offers.length === 0) continue;
    return offers
      .map((o) => {
        const spec = Array.isArray(o.priceSpecification) ? o.priceSpecification[0] : o.priceSpecification;
        const priceNative = parseFloat(o.price ?? spec?.price);
        const currency = o.priceCurrency ?? spec?.priceCurrency ?? "USD";
        if (!Number.isFinite(priceNative)) return null;
        return { label: product.name || "", priceNative, currency };
      })
      .filter(Boolean);
  }
  return null;
}

// Detects a "(3-pack)" / "3-pack" / "3 pack" / "pack of 3" style multiplier
// so a bundle of N identical units doesn't get mislabeled with a single
// unit's weight -- caught on Golde's "30g tin (3-pack)" variant, which
// recorded grams:30 for what's actually 3x30g=90g. The cheaper single tin
// still won canonical-price tie-breaking by luck, but the per-size table
// showed a confusing duplicate-looking "30g" row at a different price.
// "Pack of 1" is explicitly harmless here -- multiplying by 1 is a no-op.
const PACK_MULTIPLIER_RE = /\(\s*(\d+)[\s-]*pack\s*\)|\b(\d+)[\s-]*packs?\b|\bpack\s*of\s*(\d+)\b/i;
function packMultiplier(label) {
  const m = PACK_MULTIPLIER_RE.exec(label || "");
  if (!m) return 1;
  const n = parseInt(m[1] || m[2] || m[3], 10);
  return n > 0 ? n : 1;
}

function gramsFromLabel(label) {
  const multi = multipackGrams(label); // "10 x 2g" is 20 g, not 2 g
  if (multi != null) return multi;
  const weights = findWeights(label);
  if (weights.length === 0) return null;
  const native = weights.find((w) => w.isNativeGram);
  const base = (native || weights[0]).grams;
  return base * packMultiplier(label);
}

async function scrapeOne(product) {
  const res = await politeFetch(product.source_url);
  if (res.blocked) return { ...product, status: "blocked", httpStatus: res.status };
  if (res.disallowed) return { ...product, status: "robots_disallowed" };
  if (res.notFound) return { ...product, status: "not_found", httpStatus: res.status };
  if (res.error) return { ...product, status: "fetch_error", detail: res.error };

  const rawVariants = STRATEGY === "json_ld" ? extractJsonLd(res.html) : extractShopifyVarMeta(res.html);
  if (!rawVariants || rawVariants.length === 0) {
    return { ...product, status: "no_variants_found", httpStatus: res.status };
  }

  const variants = rawVariants.map((v) => ({
    label: v.label,
    grams: gramsFromLabel(v.label),
    priceNative: v.priceNative,
    currency: v.currency,
  }));

  return { ...product, status: "ok", method: STRATEGY, scrapedAt: new Date().toISOString(), variants };
}

const RETRY_FAILED = process.argv.includes("--retry-failed");

async function main() {
  const SQL = await initSqlJs();
  const db = new SQL.Database(fs.readFileSync(DB_PATH));
  const scan = JSON.parse(fs.readFileSync(SCAN_PATH, "utf-8"));
  const domainsInSegment = new Set(scan.filter((r) => r.strategy === STRATEGY).map((r) => r.domain));

  const res = db.exec(`
    SELECT p.id, b.name, p.product_name, p.source_url
    FROM products p JOIN brands b ON p.brand_id = b.id
    WHERE p.source_url IS NOT NULL
  `);
  let rows = res[0].values
    .map(([id, brand, product_name, source_url]) => ({ id, brand, product_name, source_url }))
    .filter((p) => {
      try {
        return domainsInSegment.has(new URL(p.source_url).hostname.replace(/^www\./, ""));
      } catch {
        return false;
      }
    });

  const existing = fs.existsSync(OUT_PATH) ? JSON.parse(fs.readFileSync(OUT_PATH, "utf-8")) : {};

  if (RETRY_FAILED) {
    const failedIds = new Set(
      Object.values(existing)
        .filter((r) => r.status !== "ok")
        .map((r) => r.id)
    );
    rows = rows.filter((p) => failedIds.has(p.id));
    console.log(`Segment "${STRATEGY}" RETRY: ${rows.length} previously-failed products`);
  } else {
    console.log(`Segment "${STRATEGY}": ${rows.length} products across ${domainsInSegment.size} domains`);
  }

  // Group by domain: one request at a time to each shop, with a pause between them, and only a few
  // shops at once (many share one host, which counts our requests together). A shop that refuses
  // is left alone for the rest of the run.
  const byDomain = new Map();
  for (const p of rows) {
    const d = new URL(p.source_url).hostname.replace(/^www\./, "");
    if (!byDomain.has(d)) byDomain.set(d, []);
    byDomain.get(d).push(p);
  }

  const results = [];
  let done = 0;
  const PER_SHOP_DELAY_MS = 6000;
  const SHOPS_AT_ONCE = 3;
  async function runDomain(domainProducts) {
    let refused = false;
    for (const p of domainProducts) {
      const r = refused ? { ...p, status: "skipped_after_refusal" } : await scrapeOne(p);
      results.push(r);
      done++;
      if (done % 25 === 0) console.log(`  ...${done}/${rows.length}`);
      if (refused) continue;
      if (r.status === "blocked") {
        refused = true;
        console.log(`  ${new URL(p.source_url).hostname} refused (${r.httpStatus}): leaving it for this run`);
      }
      await new Promise((r) => setTimeout(r, PER_SHOP_DELAY_MS));
    }
  }

  const queue = [...byDomain.values()];
  await Promise.all(Array.from({ length: SHOPS_AT_ONCE }, async () => {
    while (queue.length) await runDomain(queue.shift());
  }));

  // Merge into existing live-prices.json, keyed by product id, without
  // clobbering results from other segments already scraped.
  for (const r of results) mergeResult(existing, r);
  fs.writeFileSync(OUT_PATH, JSON.stringify(existing, null, 2));

  const byStatus = {};
  for (const r of results) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
  console.log("\n=== Segment summary ===");
  for (const [status, count] of Object.entries(byStatus)) console.log(`  ${status}: ${count}`);
  const totalVariants = results.filter((r) => r.status === "ok").reduce((s, r) => s + r.variants.length, 0);
  console.log(`  total variants captured: ${totalVariants}`);
  console.log(`\nWrote ${OUT_PATH} (${Object.keys(existing).length} products total across all segments so far)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
