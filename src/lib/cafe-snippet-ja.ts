// Japanese menus (2026-12-04). Japan is the site's largest audience by search clicks and its menus are written without spaces
// between words, so the rules for Latin-script menus (a capitalised item name, then "$7") find nothing there.
//
// jaItems: an item whose name contains 抹茶 and is followed straight away by its price in yen: "抹茶ミルク …… 630円",
//          "抹茶のチーズケーキ ¥450", "抹茶ソイラテ（HOT/ICE） M¥580" (no: a size letter sits between, so that one is not read).
//          Deliberately strict, like the Latin rule: when the shape is not exactly name + price, nothing is returned.
// jaExcerpts: otherwise, the whole word that contains 抹茶 ("抹茶ミルク"), instead of a fixed number of characters either side
//          that cut neighbouring words in half ("ーグルトフルッタ ミルキッシモ"). Nothing is reworded.

const K = "\\u3005\\u3041-\\u3096\\u30a1-\\u30fa\\u30fc\\u4e00-\\u9fff"; // 々, hiragana, katakana, ー, kanji
const MATCHA = "(?:抹茶|まっちゃ|マッチャ)";
const NAME = `[${K}]{0,14}${MATCHA}[${K}]{0,14}`;
const PRICE = "(?:¥\\s?(\\d{1,2},\\d{3}|\\d{3,4})|(\\d{1,2},\\d{3}|\\d{3,4})\\s?円)";
// name, an optional short note in brackets ("(HOT/ICE)"), dots or a colon, then the price
const ITEM = new RegExp(`(?:^|[\\s】」』])(${NAME})(?:\\s?\\([^()]{1,12}\\))?[\\s…‥・.:]{0,8}${PRICE}`, "gu");
// A "name" that ends like this is the tail of a sentence or a note on another item ("抹茶菓子付", "抹茶を使用"), not a menu item.
const NOT_ITEM = /(付き?|入り?|使用|風味|味|カフェ|[のをにがはとでやもへ])$/u;
// tins, bags and tea tools are shop goods, not something served
const WORDS_NOT_MENU = /(限定|価格|送料|税|円|以上|未満|無料|予約|販売|缶|袋|茶碗|茶筅|茶せん)/u;

export type JaItem = { name: string; price: string };

const yen = (raw: string): string | null => {
  const n = Number(raw.replace(/,/g, ""));
  return n >= 100 && n <= 5000 ? `¥${n.toLocaleString("en-US")}` : null;
};

// Full-width digits, brackets, colons and the full-width yen sign become their plain forms, so one pattern reads every menu.
const plain = (q: string) => q.normalize("NFKC").replace(/<!--|-->/g, " ").replace(/\s+/g, " ").trim();

export function jaItems(quote: string): JaItem[] {
  const out: JaItem[] = [];
  for (const m of plain(quote).matchAll(ITEM)) {
    const name = m[1];
    const price = yen(m[2] ?? m[3]);
    if (!price || NOT_ITEM.test(name) || WORDS_NOT_MENU.test(name) || name.length > 20) continue;
    if (!out.some((x) => x.name === name)) out.push({ name, price });
  }
  return out;
}

const HAS = /(抹茶|まっちゃ|マッチャ)/u;
const ALONE = /^(抹茶|まっちゃ|マッチャ)$/u;
const EDGE = /^[・「『【(\-–~〜:]+|[・」』】)\-–~〜:,.]+$/gu;

export function jaExcerpts(quote: string): string[] {
  const q = plain(quote);
  const words = q.split(/[\s、。|/]+/u).filter(Boolean);
  const out: string[] = [];
  words.forEach((w, i) => {
    if (!HAS.test(w)) return;
    // the saved text is cut mid-word at both ends: an end word is only kept when it is the whole quote
    const cut = words.length > 1 && (i === 0 || i === words.length - 1);
    let ex = w.replace(EDGE, "");
    if (cut || ex.length > 24) {
      // a long run with no spaces is a sentence: keep the few characters around the word, as before
      const at = q.indexOf(w) + w.search(HAS);
      ex = q.slice(Math.max(0, at - 10), at + 14).trim();
      if (!cut && w.length <= 40) ex = w.replace(EDGE, "");
    }
    if (ex.includes("(") && !ex.includes(")")) ex = ex.slice(0, ex.indexOf("(")).trim(); // "抹茶ラテ(HOT" -> "抹茶ラテ"
    // The word alone ("抹茶" in a list of flavours: "カシス ピーチ 抹茶 カンパリ") says nothing by itself, so its neighbours in the
    // list are shown with it, as written. The first and last word of the saved text are cut mid-word and are never used.
    if (ALONE.test(ex) && !cut) {
      const lo = Math.max(1, i - 2);
      const hi = Math.min(words.length - 1, i + 3);
      const near = words.slice(lo, hi).map((x) => x.replace(EDGE, "")).filter(Boolean);
      while (near.join(" ").length > 34 && near.length > 1) (near[0] === ex ? near.pop() : near.shift());
      if (near.length > 1) ex = near.join(" ");
    }
    if (ex.length >= 2 && !out.includes(ex)) out.push(ex);
  });
  return out;
}
