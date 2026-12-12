// Products that are not in the S3 research dataset (added by hand from sellers' own pages).
// data/extra-products.json holds each product's stored columns in its ORIGINAL currency;
// this adds them to the freshly built database and converts prices with today's fx-rate.json.
// Without this step the daily rebuild (which starts from S3) would drop them.
import fs from "node:fs";
import path from "node:path";

const RATE = { USD: () => 1, GBP: (f) => f.gbpToUsd, EUR: (f) => f.eurToUsd, AUD: (f) => f.audToUsd, CAD: (f) => f.cadToUsd, JPY: (f) => 1 / f.usdToJpy };

export function applyExtraProducts(db, fxRate, productIdRegistry, getBrandId, dataDir) {
  const file = path.join(dataDir, "extra-products.json");
  if (!fs.existsSync(file)) return 0;
  const extras = JSON.parse(fs.readFileSync(file, "utf-8"));
  let added = 0;
  for (const e of extras) {
    const key = `${e.brand}||${e.product_name}`;
    const exists = db.exec("SELECT 1 FROM products p JOIN brands b ON b.id=p.brand_id WHERE b.name=? AND p.product_name=?", [e.brand, e.product_name]);
    if (exists.length) continue;
    const id = productIdRegistry[key];
    if (!id) { console.warn(`extra product without registry id, skipped: ${key}`); continue; }
    const rateFn = RATE[e.price_currency];
    if (!rateFn) { console.warn(`extra product with unsupported currency, skipped: ${key}`); continue; }
    const rate = rateFn(fxRate), conv = e.price_currency === "USD" ? 0 : 1;
    const first = e.sizes[0];
    const usd = Math.round(e.price_native * rate * 100) / 100;
    const row = { ...e }; delete row.sizes; delete row.brand; delete row.usd_native;
    Object.assign(row, { id, brand_id: getBrandId(e.brand), price_usd: usd, price_per_gram: usd / e.price_size_grams, fx_converted: conv, fx_rate_date: conv ? fxRate.asOf : null });
    const cols = Object.keys(row);
    db.run(`INSERT INTO products (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`, cols.map((c) => row[c]));
    for (const s of e.sizes) {
      const u = Math.round(s.price_native * rate * 100) / 100;
      db.run(
        "INSERT INTO product_prices (product_id,size_grams,price_native,price_currency,price_usd,fx_converted,fx_rate_date,needs_review,all_amounts_json,inferred) VALUES (?,?,?,?,?,?,?,0,?,0)",
        [id, s.size_grams, s.price_native, s.price_currency, u, conv, conv ? fxRate.asOf : null, s.all_amounts_json]
      );
    }
    added++;
  }
  return added;
}
