// Apply data/product-facts.json to the committed database without rebuilding it from S3.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import initSqlJs from "sql.js";
import { applyProductFacts } from "./product-facts.mjs";

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const dbPath = path.join(dataDir, "matcha.db");
const SQL = await initSqlJs();
const db = new SQL.Database(fs.readFileSync(dbPath));
console.log("products updated:", applyProductFacts(db, dataDir));
fs.writeFileSync(dbPath, Buffer.from(db.export()));
