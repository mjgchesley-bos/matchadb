import type { Cafe } from "@/lib/cafe-types";
import { jpMenu } from "@/lib/jp-places";

// What a matcha latte costs (Japan, 2026-12-04). Read from the menus in data/jp-menus.json, which hold item names and prices as each
// café's own website writes them. One price per café: the first item on its menu that is a matcha latte (抹茶ラテ, 抹茶オレ, 抹茶ミルク).
// Left out, so that the figure means one thing:
//   * menus from a website shared by several shops (their prices are not shown anywhere on the site)
//   * anything that is not the drink: desserts, floats, frappés, bubble tea, sets, and 抹茶ミルク under a cocktail or alcohol heading
//   * prices marked 税抜 / 税別 with no tax-included figure beside them (most menus show the price a customer pays)
//   * prices outside 250-1,500 yen (an add-on to a meal, or a tasting set)
// The summary is a median, never an average, and is given only from five cafés up.
export type LattePrice = { cafe: Cafe; item: string; price: string; yen: number; source: string; read: string };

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
  let out: LattePrice | null = null;
  const m = c.cc === "JP" ? jpMenu(c.id) : null;
  if (m && !m.sh) {
    for (const [head, name, price] of m.i) {
      // "抹茶ミルク・照葉樹林・上海ピーチ" is a line of several drinks (a cocktail list), not one item; brackets may hold "(ホット・アイス)"
      const bare = name.replace(/[(（][^)）]*[)）]?/g, "");
      if (!LATTE.test(name) || NOT_DRINK.test(name) || BOOZE.test(head) || /[・\/／、,]/.test(bare)) continue;
      const yen = yenOf(price);
      if (yen !== null && yen >= 250 && yen <= 1500) out = { cafe: c, item: name, price, yen, source: m.u, read: m.d };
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
export function latteSummary(list: LattePrice[]): { n: number; median: number; q1: number | null; q3: number | null; read: string } | null {
  if (list.length < MIN_LATTE) return null;
  const xs = list.map((x) => x.yen).sort((a, b) => a - b);
  const at = (p: number) => {
    const i = (xs.length - 1) * p;
    const lo = Math.floor(i);
    return Math.round(xs[lo] + (xs[Math.min(lo + 1, xs.length - 1)] - xs[lo]) * (i - lo));
  };
  const wide = xs.length >= 8;
  return { n: xs.length, median: at(0.5), q1: wide ? at(0.25) : null, q3: wide ? at(0.75) : null, read: list.map((x) => x.read).sort().at(-1) ?? "" };
}

/** "600円" for Japanese readers, "¥600" for everyone else. */
export const yenLabel = (n: number, lang: string): string => (lang === "ja" ? `${n.toLocaleString("en-US")}円` : `¥${n.toLocaleString("en-US")}`);
