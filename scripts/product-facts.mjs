// Details read from each seller's own product page (data/product-facts.json, keyed "Brand||Product").
// They only fill gaps: a value the research data already has is never overwritten.
import fs from "node:fs";
import path from "node:path";

// data/product-fixes.json is for values the research data has wrong: these do overwrite.
function applyProductFixes(db, dataDir) {
  const file = path.join(dataDir, "product-fixes.json");
  if (!fs.existsSync(file)) return;
  for (const [key, f] of Object.entries(JSON.parse(fs.readFileSync(file, "utf-8")))) {
    const [brand, name] = key.split("||");
    db.run(
      "UPDATE products SET cultivar=COALESCE(?,cultivar), region=COALESCE(?,region), source_url=COALESCE(?,source_url) WHERE product_name=? AND brand_id=(SELECT id FROM brands WHERE name=?)",
      [f.cultivar ?? null, f.region ?? null, f.source_url ?? null, name, brand]
    );
  }
}

export function applyProductFacts(db, dataDir) {
  applyProductFixes(db, dataDir);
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
