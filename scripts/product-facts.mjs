// Details read from each seller's own product page (data/product-facts.json, keyed "Brand||Product").
// They only fill gaps: a value the research data already has is never overwritten.
import fs from "node:fs";
import path from "node:path";

export function applyProductFacts(db, dataDir) {
  const file = path.join(dataDir, "product-facts.json");
  if (!fs.existsSync(file)) return 0;
  const all = JSON.parse(fs.readFileSync(file, "utf-8"));
  let changed = 0;
  for (const [key, f] of Object.entries(all)) {
    const [brand, name] = key.split("||");
    const found = db.exec(
      "SELECT p.id, p.disclosed_json FROM products p JOIN brands b ON b.id=p.brand_id WHERE b.name=? AND p.product_name=?",
      [brand, name]
    );
    if (!found.length) continue;
    const [id, raw] = found[0].values[0];
    const disclosed = JSON.parse(raw || "{}");
    for (const [k, v] of Object.entries(f.facts || {})) if (!(k in disclosed)) disclosed[k] = v;
    db.run(
      "UPDATE products SET grade=COALESCE(grade,?), cultivar=COALESCE(cultivar,?), region=COALESCE(region,?), organic_certified=MAX(COALESCE(organic_certified,0),?), disclosed_json=? WHERE id=?",
      [f.grade ?? null, f.cultivar ?? null, f.region ?? null, f.organic ?? 0, JSON.stringify(disclosed), id]
    );
    changed++;
  }
  return changed;
}
