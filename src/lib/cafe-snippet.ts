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

// The item itself, without its neighbours (owner 2026-12-10, Cafe 605: "16 oz matcha cappuccino 8 oz" was two menu lines run
// together). Saved page text has no line breaks, so "matcha" is only widened with words that belong to a matcha item.
const words = (s: string) => new Set(s.split(" "));
const BEFORE = words("iced hot strawberry mango banana blueberry raspberry peach yuzu lychee cherry coconut vanilla oat almond honey lavender ube taro pandan pumpkin rose pistachio caramel white chocolate black sesame brown sugar maple cinnamon ceremonial organic japanese sea salt salted cream cloud dirty sparkling sweet cold foam té thé");
const AFTER = words("latte lattes lemonade tea frappe frappé frappuccino smoothie shake milkshake tonic einspanner soda spritz boba bubble milk foam soft serve ice cream gelato affogato cake cheesecake roll cookie cookies cupcake muffin scone donut donuts doughnut croissant tiramisu mochi pudding parfait bun loaf crepe crepes crêpe float refresher slush fizz");
// What follows is something sold in a shop, not a drink or a dish: keep the longer excerpt so it is not mistaken for one.
const GOODS = words("powder kit set tin bag whisk bowl blend");
const SIZE_OR_PRICE = /(?:\d{1,2}\s*[•\/|,-]\s*)*\d{1,3}\s?(?:fl\.?\s?)?(?:oz|ml)\b|(?:US)?[$€£]\s?\d{1,3}(?:[.,]\d{2})?|\d{1,2}(?:[.,]\d{2})?\s?€/gi;

function itemNames(q: string): string[] {
  const out: string[] = [];
  const sizes = q.match(SIZE_OR_PRICE)?.length ?? 0;
  // the first and last word of saved text may be cut in half (a first word with a capital letter is whole)
  const inner = q.split(" ").slice(/^\p{Lu}/u.test(q) ? 0 : 1, -1).join(" ");
  for (const part of inner.replace(SIZE_OR_PRICE, " | ").split(/[|•·,.;:!?()\[\]\/"“”+–—]| - /)) {
    const w = part.split(" ").filter(Boolean);
    const low = w.map((x) => x.toLowerCase().replace(/[^\p{L}]/gu, ""));
    for (let i = 0; i < w.length; i++) {
      if (low[i] !== "matcha" && low[i] !== "maccha") continue;
      let a = i;
      let b = i + 1;
      while (a > 0 && i - a < 3 && BEFORE.has(low[a - 1])) a--;
      while (b < w.length && b - i <= 3 && (AFTER.has(low[b]) || (low[b] === "cold" && low[b + 1] === "foam") || (low[b] === "green" && low[b + 1] === "tea"))) b++;
      if (GOODS.has(low[b] ?? "")) continue;
      // "matcha" alone counts as an item only inside a list of drinks with sizes or prices
      if (b - a === 1 && sizes < 2) continue;
      let name = w.slice(a, b).join(" ").replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
      if (name === name.toUpperCase()) name = name.toLowerCase();
      out.push(name.charAt(0).toUpperCase() + name.slice(1));
      i = b - 1;
    }
  }
  return out;
}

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
    const named = itemNames(q);
    if (named.length) {
      for (const name of named) add(items, name, { name });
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
  let lines = [...items, ...shorts];
  // a bare "Matcha" says nothing once another line says more
  const bare = (l: MenuLine) => "name" in l && l.name.toLowerCase() === "matcha" && !l.price;
  if (lines.some((l) => !bare(l))) lines = lines.filter((l) => !bare(l));
  return { lines: lines.slice(0, max), dropped };
}
