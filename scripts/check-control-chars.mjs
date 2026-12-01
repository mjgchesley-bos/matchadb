// Fails the build when a source file contains a raw control character.
// Why: patch tools have turned "\b" in a regex into a backspace, "\a" into a bell and "\0" into a NUL more than once (11 files found
// 2026-11-30, one of them weakening the menu-item filter for weeks). Such a file still compiles, so nothing else catches it.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const ROOTS = ["src", "scripts", "supabase"];
const EXT = new Set([".ts", ".tsx", ".js", ".cjs", ".mjs", ".py", ".md", ".sql", ".css", ".sh", ".yml"]);
const SKIP = /node_modules|\.next|__pycache__/;
const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const hits = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (SKIP.test(p)) continue;
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (EXT.has(extname(name)) && st.size < 3_000_000) {
      const lines = readFileSync(p, "utf8").split("\n");
      lines.forEach((l, i) => { if (BAD.test(l)) hits.push(`${p}:${i + 1}`); });
    }
  }
}
for (const r of ROOTS) { try { walk(r); } catch { /* folder absent */ } }
if (hits.length) {
  console.error(`Raw control characters in source (an escape like \b was mangled):\n  ${hits.slice(0, 30).join("\n  ")}`);
  process.exit(1);
}
console.log("control characters: none");
