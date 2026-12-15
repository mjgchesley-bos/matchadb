// Owner rule (2026-12-15): café pages show matcha items only, never a whole menu. Every menu loader runs through these two helpers,
// so a menu refreshed by the weekly crawl is filtered the same way as one written by hand.
// "matcha" in the scripts and spellings the menus use: Latin (matcha, maccha, macha, matchá), Japanese, Korean, Thai, Cyrillic.
const MATCHA = /matcha|maccha|macha\b|matchá|抹茶|抹茶|マッチャ|まっちゃ|말차|มัทฉะ|матча|ماتشا/i;
export const isMatchaText = (s: string | undefined | null): boolean => !!s && MATCHA.test(s);

/** Crawled menus: [heading, item, price] rows. A row stays when the item, or the heading it sits under, names matcha. */
export function matchaRows(rows: [string, string, string][]): [string, string, string][] {
  return rows.filter(([h, n]) => isMatchaText(n) || isMatchaText(h));
}

/** Hand-written profile menus: {name, note, price}. */
export function matchaItems<T extends { name: string; note?: string }>(items: T[] | undefined): T[] | undefined {
  if (!items) return items;
  return items.filter((x) => isMatchaText(x.name) || isMatchaText(x.note));
}
