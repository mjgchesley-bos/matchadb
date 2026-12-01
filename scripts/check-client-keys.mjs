// A browser component may only use wording keys the browser is sent: those starting "c." or "v." (i18n/server.ts, clientMessages). Any other
// key shows up on the page as the key itself ("nav.review.long"). This checks every component that uses useT() and fails the build if one does.
import fs from "node:fs";
import path from "node:path";

const bad = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(e.name)) check(p);
  }
}
function check(file) {
  const src = fs.readFileSync(file, "utf8");
  if (!/\buseT\(\)/.test(src)) return;
  // the name each file gives the translator: const t = useT();
  const names = [...src.matchAll(/const\s+(\w+)\s*=\s*useT\(\)/g)].map((m) => m[1]);
  for (const name of names) {
    // t("key"), t(`key.${x}`), t(cond ? "a" : "b")
    for (const call of src.matchAll(new RegExp(`(?<![\\w.])${name}\\(([^()]*(?:\\([^()]*\\))?[^()]*)`, "g"))) {
      const first = call[1].split(/,\s*\{/)[0];
      for (const lit of first.matchAll(/(?:^|[?:]\s*)["`]([a-z][\w-]*\.[\w.${}-]*)["`]/g)) {
        if (!/^(c|v)\./.test(lit[1])) bad.push(`${path.relative(process.cwd(), file)}: ${lit[1]}`);
      }
    }
  }
}
walk(path.join(process.cwd(), "src"));
if (bad.length) {
  console.error("Browser components use wording keys the browser never receives (rename them to c.… or v.…):\n  " + [...new Set(bad)].join("\n  "));
  process.exit(1);
}
console.log("browser wording keys: ok");
