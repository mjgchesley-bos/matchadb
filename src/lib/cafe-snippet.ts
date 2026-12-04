import type { Cafe } from "@/lib/cafe-types";
import { jaExcerpts, jaItems } from "@/lib/cafe-snippet-ja";

// A clean "Matcha Latte $7" pulled from the quotes we saved from a café's own menu, for its search snippet.
// Deliberately strict: an item name of 1-4 capitalised words that includes "matcha", followed straight away by a
// price. Anything that does not match that shape returns null and the page uses its plain description instead.
const WORD = "[A-Z][A-Za-z'’&.-]{1,18}";
const ITEM = new RegExp(`((?:${WORD}\\s){0,2}Matcha(?:\\s(?:${WORD}|&|and|with)){0,3})\\s*[-–:·.]?\\s*\\$\\s?(\\d{1,2}(?:\\.\\d{2})?)(?![\\d.])`);
// Words that mean the "item" is really page chrome or a shop product, not a drink.
const BAD = /add to|cart|powder|tin\b|sale|regular price|mix\b|bag\b|ceremonial grade|order|menu\b|share|login|cookie|shipping|gift|subscribe|ounce|\boz\b|gram|\bg\b|kit\b|whisk|bowl|unavailable|organic|pure\b|blend|drinks?\b|sold out|special|show more|more\b/i;
// Real menu items end in one of these (or are plain "Matcha"), so a stray product name or page heading is dropped.
const END = /(matcha|latte|tea|smoothie|lemonade|frappe|frappuccino|cappuccino|cupcake|cookie|loaf|madeleine|madeline|tiramisu|croissant|muffin|scone|donut|doughnut|cake|shake|float|spritz|refresher|cold foam|affogato)$/i;

export type MatchaItem = { name: string; price: string };

export function matchaItem(c: Pick<Cafe, "ev" | "shared">): MatchaItem | null {
  if (c.shared > 1) return null; // the menu belongs to a shared site; prices and items may not be this location's
  const evs = [...c.ev].filter((e) => e.st >= 2).sort((a, b) => b.st - a.st || b.n - a.n);
  for (const e of evs) {
    for (const s of e.s) {
      const m = ITEM.exec(s);
      if (!m) continue;
      const name = m[1].replace(/\s+/g, " ").trim();
      if (BAD.test(name) || !END.test(name) || name.length > 40) continue;
      if ((name.match(/matcha/gi) ?? []).length > 1) continue;
      const price = Number(m[2]);
      if (!(price >= 2 && price <= 15)) continue;
      return { name, price: `$${m[2].includes(".") ? price.toFixed(2).replace(/\.00$/, "") : price}` };
    }
  }
  // Japanese menus: "抹茶ミルク …… 630円" (see cafe-snippet-ja.ts)
  for (const e of evs) {
    for (const s of e.s) {
      const ja = CJK.test(s) ? jaItems(s)[0] : undefined;
      if (ja) return ja;
    }
  }
  return null;
}

// ---- "Matcha on the menu", kept short (2026-12-03) ----
// What we hold for most cafés is not their whole menu but short runs of text around the word "matcha" on their own pages.
// Shown in full those read as noise, so the page shows either the item itself, when it can be read with certainty
// (a name followed straight away by its price), or only the few words either side of "matcha". Nothing is reworded.
const MATCHA = /^[^\p{L}]*(matchas?|maccha)[^\p{L}]*$/iu;
const CJK = /(抹茶|まっちゃ|マッチャ|말차)/;
const ITEM_ANY = new RegExp(`((?:${WORD}\\s){0,2}Matcha(?:\\s(?:${WORD}|&|and|with)){0,3})\\s*[-–:·.]?\\s*((?:US)?[$€£]\\s?\\d{1,2}(?:[.,]\\d{2})?|\\d{1,2}(?:[.,]\\d{1,2})?\\s?€)(?![\\d.])`, "g");
const CHROME = /^(add|cart|menu|order|show|more|view|select|login|share|regular|price|sale|unit|shop|home|search|skip|close)$/i;

export type MenuLine = { name: string; price?: string } | { excerpt: string };

// Quotes that say nothing (2026-12-04, first seen on Japanese pages): a shop's navigation gives lines like "…抹茶…" or
// "…抹茶入り緑茶…" (a product category), which tell a visitor nothing about the menu. Two rules, both about what the line
// is, never about the café: (1) a line that is only the word itself is not shown; (2) a quote that is a run of shop
// navigation words (two or more of NAV) gives no lines unless an item with its price was read from it.
// When every line of a quote goes this way, saysNothing() is true and the page shows the source link without a quote.
const BARE = /^[^\p{L}]*(matchas?|maccha|抹茶|まっちゃ|マッチャ|말차)[^\p{L}]*$/iu;
const NAV = /(カテゴリ|詳細検索|商品一覧|商品・|送料|カート|ログイン|会員登録|マイページ|お買い物|ショッピング|定期購入|ポストイン|ギフト|ランキング|ティーバッグ|のし|お気に入り|新規登録|買い物かご)/gu;
const isNav = (q: string) => new Set(q.match(NAV) ?? []).size >= 2;

export function menuLines(quotes: string[], max = 4): MenuLine[] {
  return shorten(quotes, max).lines;
}

/** True when the saved quotes held a mention of matcha but nothing worth quoting (see BARE and NAV above). */
export function saysNothing(quotes: string[]): boolean {
  const r = shorten(quotes, 4);
  return r.lines.length === 0 && r.dropped;
}

function shorten(quotes: string[], max: number): { lines: MenuLine[]; dropped: boolean } {
  let dropped = false;
  const items: MenuLine[] = [];
  const shorts: MenuLine[] = [];
  const seen = new Set<string>();
  const add = (list: MenuLine[], key: string, v: MenuLine) => {
    const k = key.toLowerCase();
    if (seen.has(k) || [...seen].some((s) => s.includes(k))) return;
    if ("excerpt" in v && BARE.test(v.excerpt)) { dropped = true; return; }
    seen.add(k);
    list.push(v);
  };
  for (const raw of quotes) {
    // leftovers of HTML comments in saved page text ("-->") are not part of any menu
    const q = raw.replace(/<!--|-->/g, " ").replace(/\s+/g, " ").trim();
    let found = false;
    for (const m of q.matchAll(ITEM_ANY)) {
      const name = m[1].trim();
      if (BAD.test(name) || !END.test(name) || name.length > 40 || (name.match(/matcha/gi) ?? []).length > 1) continue;
      add(items, name, { name, price: m[2].replace(/\s/g, "") });
      found = true;
    }
    if (found) continue;
    if (/(抹茶|まっちゃ|マッチャ)/.test(q)) {
      // Japanese: the item with its yen price when both can be read with certainty, else the whole word that holds 抹茶
      const ja = jaItems(q);
      for (const it of ja) add(items, it.name, it);
      if (!ja.length && isNav(q)) { dropped = true; continue; }
      if (!ja.length) for (const ex of jaExcerpts(q).slice(0, 3)) add(shorts, ex, { excerpt: ex });
      continue;
    }
    if (CJK.test(q) && !/\s\S+\s\S+\s/.test(q.slice(0, 40))) {
      const i = q.search(CJK);
      const ex = q.slice(Math.max(0, i - 10), i + 14).trim();
      add(shorts, ex, { excerpt: ex });
      continue;
    }
    // drop the first and last word: the saved text is cut mid-word at both ends
    const w = q.split(" ").slice(1, -1);
    for (let i = 0; i < w.length; i++) {
      if (!MATCHA.test(w[i]) && !CJK.test(w[i])) continue;
      let a = Math.max(0, i - 3);
      let b = Math.min(w.length, i + 4);
      while (a < i && CHROME.test(w[a])) a++;
      while (b > i + 1 && CHROME.test(w[b - 1])) b--;
      const ex = w.slice(a, b).join(" ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}€$£)]+$/gu, "");
      if (ex.length >= 6 && ex.length <= 70) add(shorts, ex, { excerpt: ex });
      i = b; // one line per mention; skip past this window
    }
  }
  return { lines: [...items, ...shorts].slice(0, max), dropped };
}
