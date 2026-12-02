// One-off sweep (2026-12-01), safe to re-run: re-reads every stored live price label with the multipack rule
// (see multipackGrams in price-extract.mjs) and corrects sizes that were stored as one unit's weight.
// usage: node scripts/fix-multipack-grams.mjs [--write]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { multipackGrams } from "./price-extract.mjs";

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "live-prices.json");
const data = JSON.parse(fs.readFileSync(file, "utf-8"));
const entries = Array.isArray(data) ? data : Object.values(data);
let changed = 0;
for (const e of entries) {
  if (!e || !Array.isArray(e.variants)) continue;
  for (const v of e.variants) {
    const g = multipackGrams(v.label);
    if (g != null && g !== v.grams) {
      console.log(`${e.id} ${e.brand} | ${v.label.slice(0, 70)} | ${v.grams} -> ${g} g | ${v.priceNative} ${v.currency}`);
      v.grams = g;
      changed++;
    }
  }
}
console.log(`${changed} size(s) corrected`);
if (process.argv.includes("--write") && changed) {
  const raw = fs.readFileSync(file, "utf-8");
  // keep the file's own indentation and line endings so the change shows as the corrected numbers only
  const indent = (/^[{[]\r?\n( +)/.exec(raw) || [, ""])[1].length;
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  fs.writeFileSync(file, (JSON.stringify(data, null, indent) + (/\n$/.test(raw) ? "\n" : "")).replace(/\n/g, eol));
  console.log("written");
}
