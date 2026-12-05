import type { Cafe } from "@/lib/cafe-types";
import { jpMenu } from "@/lib/jp-places";
import { euMenu } from "@/lib/eu-pages";

// What a matcha latte costs (Japan, 2026-12-04). Read from the menus in data/jp-menus.json, which hold item names and prices as each
// café's own website writes them. One price per café: the first item on its menu that is a matcha latte (抹茶ラテ, 抹茶オレ, 抹茶ミルク).
// Left out, so that the figure means one thing:
//   * menus from a website shared by several shops (their prices are not shown anywhere on the site)
//   * anything that is not the drink: desserts, floats, frappés, bubble tea, sets, and 抹茶ミルク under a cocktail or alcohol heading
//   * prices marked 税抜 / 税別 with no tax-included figure beside them (most menus show the price a customer pays)
//   * prices outside 250-1,500 yen (an add-on to a meal, or a tasting set)
// The summary is a median, never an average, and is given only from five cafés up.
export type LattePrice = { cafe: Cafe; item: string; price: string; amount: number; cur: string; source: string; read: string };

// Europe (same day, data/eu-menus.json): the same rule, in the country's own currency. [currency, lowest and highest price that can be one cup]
const EUR: [string, number, number] = ["EUR", 2.5, 9.5];
const MONEY: Record<string, [string, number, number]> = {
  AT: EUR, BE: EUR, CY: EUR, DE: EUR, EE: EUR, ES: EUR, FI: EUR, FR: EUR, GR: EUR, HR: EUR, IE: EUR, IT: EUR, LT: EUR, LU: EUR, LV: EUR, MT: EUR, NL: EUR, PT: EUR, SI: EUR, SK: EUR,
  // Asia and Oceania (2026-12-05, data/ap-menus.json)
  AU: ["AUD", 3.5, 12], NZ: ["NZD", 3.5, 12], SG: ["SGD", 3.5, 12], MY: ["MYR", 7, 30], TH: ["THB", 45, 250], PH: ["PHP", 80, 350], VN: ["VND", 20000, 130000], ID: ["IDR", 15000, 100000], KR: ["KRW", 3000, 10000],
  GB: ["GBP", 2.5, 8.5], CH: ["CHF", 4, 12], CZ: ["CZK", 60, 220], PL: ["PLN", 12, 40], HU: ["HUF", 800, 3200], DK: ["DKK", 30, 80], SE: ["SEK", 30, 95], NO: ["NOK", 40, 110],
};
// a price written in another currency than the country's is left out
const SIGNS: Record<string, RegExp> = { EUR: /€|EUR/, GBP: /£|GBP/, CHF: /CHF|Fr\./, CZK: /Kč|CZK/, PLN: /zł|PLN/, HUF: /Ft|HUF/, DKK: /DKK|kr/, SEK: /SEK|kr/, NOK: /NOK|kr/, AUD: /A\$|AU\$|AUD|^\$/, NZD: /NZ\$|NZD|^\$/, SGD: /S\$|SGD|SG\$|^\$/, MYR: /RM|MYR/, THB: /฿|THB|บาท|\.-/, PHP: /₱|PHP|Php|^P/, VND: /₫|đ|VND|VNĐ|[kK]$/, IDR: /Rp|IDR|[kK]$/, KRW: /₩|원|KRW/ };
const EU_LATTE = /matcha[\s-]?latt[eéè]|latt[eéè]\s(?:al\s|de\s)?matcha|matcha au lait|말차\s?라[떼테]/i;
const EU_NOT = /affogato|cake|gâteau|cheesecake|tiramisu|frapp|smoothie|shake|float|mix\b|powder|set\b|extra|topping/i;
function euLatte(c: Cafe): LattePrice | null {
  const money = MONEY[c.cc ?? ""];
  const m = money ? euMenu(c.id) : null;
  if (!money || !m) return null;
  const [cur, lo, hi] = money;
  for (const [head, name, price] of m.i) {
    if (!EU_LATTE.test(name) || EU_NOT.test(name) || BOOZE.test(head)) continue;
    if (Object.entries(SIGNS).some(([k, re]) => re.test(price)) && !SIGNS[cur].test(price)) return null;
    const first = price.match(/(\d{1,3}(?:[ .,]\d{3})+(?!\d)|\d+(?:[.,]\d{1,2})?)(\s?[kK](?![A-Za-z]))?/);
    const thousands = first && /^\d{1,3}(?:[ .,]\d{3})+$/.test(first[1]);
    const amount = first ? Number(thousands ? first[1].replace(/[ .,]/g, "") : first[1].replace(",", ".")) * (first[2] ? 1000 : 1) : NaN;
    return amount >= lo && amount <= hi ? { cafe: c, item: name, price, amount, cur, source: m.u, read: m.d } : null; // the first one decides
  }
  return null;
}

const LATTE = /抹茶\s?(?:ラテ|ラッテ|オレ(?!オ)|オーレ|ミルク|みるく)|まっちゃラテ|matcha\s?(?:latte|au lait|milk)/i;
const NOT_DRINK =
  /ケーキ|パフェ|アイスクリーム|ジェラート|プリン|クレープ|パンケーキ|ワッフル|フラペ|スムージー|シェイク|氷|パン|ドーナツ|タルト|ロール|ティラミス|大福|餅|チーズ|フロート|ソフト|タピオカ|酎|ハイ|リキュール|カルア|カクテル|ビール|セット|付|トッピング|ベース|の素|粉|cake|parfait|float|frapp|set\b/i;
const BOOZE = /カクテル|アルコール|サワー|酒|リキュール|cocktail|alcohol|liqueur|bar\b/i;

function yenOf(price: string): number | null {
  const withTax = price.match(/税込[^\d]{0,2}(\d{1,2},\d{3}|\d{3,4})/);
  if (withTax) return Number(withTax[1].replace(",", ""));
  if (/税抜|税別|\+税|＋税|本体/.test(price)) return null;
  const first = price.match(/\d{1,2},\d{3}|\d{3,4}/);
  return first ? Number(first[0].replace(",", "")) : null;
}

const cache = new Map<string, LattePrice | null>();
function latteOf(c: Cafe): LattePrice | null {
  if (cache.has(c.id)) return cache.get(c.id) ?? null;
  let out: LattePrice | null = c.cc === "JP" ? null : euLatte(c);
  const m = c.cc === "JP" ? jpMenu(c.id) : null;
  if (m && !m.sh) {
    for (const [head, name, price] of m.i) {
      // "抹茶ミルク・照葉樹林・上海ピーチ" is a line of several drinks (a cocktail list), not one item; brackets may hold "(ホット・アイス)"
      const bare = name.replace(/[(（][^)）]*[)）]?/g, "");
      if (!LATTE.test(name) || NOT_DRINK.test(name) || BOOZE.test(head) || /[・\/／、,]/.test(bare)) continue;
      const yen = yenOf(price);
      if (yen !== null && yen >= 250 && yen <= 1500) out = { cafe: c, item: name, price, amount: yen, cur: "JPY", source: m.u, read: m.d };
      break; // the first matcha latte on the menu decides; a second size or a seasonal one is not shopped for
    }
  }
  cache.set(c.id, out);
  return out;
}

/** The cafés in a list whose own menu gives a matcha latte with its price. */
export function lattePrices(cafes: Cafe[]): LattePrice[] {
  return cafes.flatMap((c) => {
    const x = latteOf(c);
    return x ? [x] : [];
  });
}

export const MIN_LATTE = 5;
/** Median (and the middle half from eight cafés up) of the prices, or null when fewer than five cafés have one. */
export function latteSummary(list: LattePrice[]): { n: number; median: number; q1: number | null; q3: number | null; cur: string; read: string } | null {
  if (list.length < MIN_LATTE) return null;
  const xs = list.map((x) => x.amount).sort((a, b) => a - b);
  const at = (p: number) => {
    const i = (xs.length - 1) * p;
    const lo = Math.floor(i);
    return Math.round((xs[lo] + (xs[Math.min(lo + 1, xs.length - 1)] - xs[lo]) * (i - lo)) * 100) / 100;
  };
  const wide = xs.length >= 8;
  return { n: xs.length, median: at(0.5), q1: wide ? at(0.25) : null, q3: wide ? at(0.75) : null, cur: list[0].cur, read: list.map((x) => x.read).sort().at(-1) ?? "" };
}

/** "€4.50" / "4,50 €" as the reader's language writes it; yen as before. */
export const moneyLabel = (n: number, cur: string, lang: string): string =>
  cur === "JPY" ? yenLabel(Math.round(n), lang) : new Intl.NumberFormat(lang === "en" ? "en-GB" : lang, { style: "currency", currency: cur, ...(Number.isInteger(n) ? { minimumFractionDigits: 0 } : {}) }).format(n);

/** "600円" for Japanese readers, "¥600" for everyone else. */
export const yenLabel = (n: number, lang: string): string => (lang === "ja" ? `${n.toLocaleString("en-US")}円` : `¥${n.toLocaleString("en-US")}`);
