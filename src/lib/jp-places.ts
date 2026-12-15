import { matchaRows } from "./matcha-only";
import fs from "node:fs";
import path from "node:path";
import { getCafesInFile } from "@/lib/cafes";
import { citySlug, getPlaceIndex, MIN_CAFES_FOR_CITY_PAGE, type CityEntry } from "@/lib/cafe-places";
import type { Cafe } from "@/lib/cafe-types";

// Japan by prefecture (2026-12-04). Every Japanese café carries its prefecture in `state`, set from its postcode by
// scripts/cafes/weekly/jp_places.py (Japan Post's public postcode table). A prefecture page lists its cafés by city, ward and town:
// Tokyo's 23 wards finally sit on one page, and Kyoto's page includes Uji. Addresses use the romanised name (/prefecture/kyoto) so a
// visitor who cannot type Japanese can read and share them.

// [name in Japanese, page address, English name]
export const PREFECTURES: [string, string, string][] = [
  ["北海道", "hokkaido", "Hokkaido"], ["青森県", "aomori", "Aomori"], ["岩手県", "iwate", "Iwate"], ["宮城県", "miyagi", "Miyagi"], ["秋田県", "akita", "Akita"], ["山形県", "yamagata", "Yamagata"],
  ["福島県", "fukushima", "Fukushima"], ["茨城県", "ibaraki", "Ibaraki"], ["栃木県", "tochigi", "Tochigi"], ["群馬県", "gunma", "Gunma"], ["埼玉県", "saitama", "Saitama"], ["千葉県", "chiba", "Chiba"],
  ["東京都", "tokyo", "Tokyo"], ["神奈川県", "kanagawa", "Kanagawa"], ["新潟県", "niigata", "Niigata"], ["富山県", "toyama", "Toyama"], ["石川県", "ishikawa", "Ishikawa"], ["福井県", "fukui", "Fukui"],
  ["山梨県", "yamanashi", "Yamanashi"], ["長野県", "nagano", "Nagano"], ["岐阜県", "gifu", "Gifu"], ["静岡県", "shizuoka", "Shizuoka"], ["愛知県", "aichi", "Aichi"], ["三重県", "mie", "Mie"],
  ["滋賀県", "shiga", "Shiga"], ["京都府", "kyoto", "Kyoto"], ["大阪府", "osaka", "Osaka"], ["兵庫県", "hyogo", "Hyogo"], ["奈良県", "nara", "Nara"], ["和歌山県", "wakayama", "Wakayama"],
  ["鳥取県", "tottori", "Tottori"], ["島根県", "shimane", "Shimane"], ["岡山県", "okayama", "Okayama"], ["広島県", "hiroshima", "Hiroshima"], ["山口県", "yamaguchi", "Yamaguchi"], ["徳島県", "tokushima", "Tokushima"],
  ["香川県", "kagawa", "Kagawa"], ["愛媛県", "ehime", "Ehime"], ["高知県", "kochi", "Kochi"], ["福岡県", "fukuoka", "Fukuoka"], ["佐賀県", "saga", "Saga"], ["長崎県", "nagasaki", "Nagasaki"],
  ["熊本県", "kumamoto", "Kumamoto"], ["大分県", "oita", "Oita"], ["宮崎県", "miyazaki", "Miyazaki"], ["鹿児島県", "kagoshima", "Kagoshima"], ["沖縄県", "okinawa", "Okinawa"],
];
const LATIN = (lang: string) => !["ja", "zh", "ko"].includes(lang);

// "Tokyo (東京都)", "Kyoto Prefecture (京都府)" in Latin-script languages; the Japanese name alone in Japanese, Chinese and Korean.
export const prefLabel = (ja: string, lang: string, both = true): string => {
  const p = PREFECTURES.find((x) => x[0] === ja);
  if (!p || !LATIN(lang)) return ja;
  const en = ja === "東京都" || ja === "北海道" ? p[2] : `${p[2]} Prefecture`;
  return both ? `${en} (${ja})` : en;
};
export const prefPath = (ja: string): string | null => {
  const p = PREFECTURES.find((x) => x[0] === ja);
  return p ? `/cafes/in/jp/prefecture/${p[1]}` : null;
};

// Romanised names for the municipalities travellers look for: Tokyo's 23 wards and western cities, Kyoto prefecture's tea towns, and the big cities.
const MUNI_EN: Record<string, string> = {
  千代田区: "Chiyoda", 中央区: "Chuo", 港区: "Minato", 新宿区: "Shinjuku", 文京区: "Bunkyo", 台東区: "Taito", 墨田区: "Sumida", 江東区: "Koto", 品川区: "Shinagawa", 目黒区: "Meguro", 大田区: "Ota",
  世田谷区: "Setagaya", 渋谷区: "Shibuya", 中野区: "Nakano", 杉並区: "Suginami", 豊島区: "Toshima", 北区: "Kita", 荒川区: "Arakawa", 板橋区: "Itabashi", 練馬区: "Nerima", 足立区: "Adachi", 葛飾区: "Katsushika",
  江戸川区: "Edogawa", 八王子市: "Hachioji", 武蔵野市: "Musashino", 府中市: "Fuchu", 調布市: "Chofu", 町田市: "Machida", 立川市: "Tachikawa", 三鷹市: "Mitaka", 国立市: "Kunitachi", 多摩市: "Tama",
  京都市: "Kyoto", 宇治市: "Uji", 亀岡市: "Kameoka", 和束町: "Wazuka", 宇治田原町: "Ujitawara", 木津川市: "Kizugawa", 福知山市: "Fukuchiyama", 長岡京市: "Nagaokakyo", 宮津市: "Miyazu", 向日市: "Muko",
  大阪市: "Osaka", 堺市: "Sakai", 名古屋市: "Nagoya", 横浜市: "Yokohama", 川崎市: "Kawasaki", 鎌倉市: "Kamakura", 藤沢市: "Fujisawa", 箱根町: "Hakone", 福岡市: "Fukuoka", 北九州市: "Kitakyushu", 札幌市: "Sapporo",
  神戸市: "Kobe", 姫路市: "Himeji", 広島市: "Hiroshima", 仙台市: "Sendai", 奈良市: "Nara", 金沢市: "Kanazawa", さいたま市: "Saitama", 千葉市: "Chiba", 静岡市: "Shizuoka", 浜松市: "Hamamatsu", 新潟市: "Niigata",
  岡山市: "Okayama", 倉敷市: "Kurashiki", 熊本市: "Kumamoto", 那覇市: "Naha", 相模原市: "Sagamihara", 長崎市: "Nagasaki", 松江市: "Matsue", 松山市: "Matsuyama", 宇都宮市: "Utsunomiya", 日光市: "Nikko",
  軽井沢町: "Karuizawa", 富士河口湖町: "Fujikawaguchiko", 高山市: "Takayama", 長野市: "Nagano", 松本市: "Matsumoto", 大津市: "Otsu", 西尾市: "Nishio", 八女市: "Yame", 鹿児島市: "Kagoshima",
};
export const muniLabel = (city: string, lang: string): string => (LATIN(lang) && MUNI_EN[city] ? `${MUNI_EN[city]} (${city})` : city);

export type PrefArea = { city: string; cafes: Cafe[]; page: CityEntry | null };
export type Prefecture = { ja: string; slug: string; en: string; cafes: Cafe[]; areas: PrefArea[] };

let prefs: Map<string, Prefecture> | null = null;
export function getPrefectures(): Map<string, Prefecture> {
  if (prefs) return prefs;
  const out = new Map<string, Prefecture>(PREFECTURES.map(([ja, slug, en]) => [slug, { ja, slug, en, cafes: [], areas: [] }]));
  const byJa = new Map([...out.values()].map((p) => [p.ja, p]));
  for (const c of getCafesInFile("JPN")) byJa.get(c.state)?.cafes.push(c);
  const cities = getPlaceIndex().cities;
  for (const p of out.values()) {
    const by = new Map<string, Cafe[]>();
    for (const c of p.cafes) by.set(c.city || "", [...(by.get(c.city || "") ?? []), c]);
    p.areas = [...by.entries()]
      .map(([city, cafes]) => {
        const e = city ? cities.get(`JP/${citySlug(city, "")}`) : undefined;
        return { city, cafes, page: e && e.cafes.length >= MIN_CAFES_FOR_CITY_PAGE ? e : null };
      })
      .sort((a, b) => b.cafes.length - a.cafes.length || a.city.localeCompare(b.city, "ja"));
  }
  prefs = out;
  return out;
}

// Districts visitors search for by name ("matcha asakusa", "gion matcha"), which are smaller than a ward and so had no place
// on the prefecture pages (2026-12-04). A café belongs to one only when its own street address names the district's town
// (町名) inside the right ward or city: nothing is taken from coordinates, and a café with a bare or foreign-format address
// is simply not listed. Latin spellings are matched too, because some addresses are stored romanised ("Jingumae, 3 Chome").
// Uji is the whole city. Add a district only with town names checked against real addresses in the data.
type District = { key: string; en: string; ja: string; pref: string; city: string; town: RegExp };
const DISTRICTS: District[] = [
  { key: "asakusa", en: "Asakusa", ja: "浅草", pref: "東京都", city: "台東区", town: /浅草(?!橋)|雷門|花川戸|Asakusa(?!bashi)|Kaminarimon/i },
  { key: "ginza", en: "Ginza", ja: "銀座", pref: "東京都", city: "中央区", town: /銀座|Ginza/i },
  { key: "shibuya", en: "Shibuya", ja: "渋谷", pref: "東京都", city: "渋谷区", town: /渋谷(?!区)|道玄坂|宇田川町|神南|Dogenzaka|Udagawa|Jinnan/i },
  { key: "harajuku", en: "Harajuku and Omotesando", ja: "原宿・表参道", pref: "東京都", city: "渋谷区", town: /神宮前|Jingumae/i },
  { key: "shinjuku", en: "Shinjuku", ja: "新宿", pref: "東京都", city: "新宿区", town: /新宿(?!区)|歌舞伎町|Kabukicho/i },
  { key: "ueno", en: "Ueno", ja: "上野", pref: "東京都", city: "台東区", town: /上野|Ueno/i },
  { key: "gion", en: "Gion", ja: "祇園", pref: "京都府", city: "京都市", town: /東山区.*祇園町/ },
  { key: "kiyomizu", en: "Kiyomizu and Higashiyama", ja: "清水・東山", pref: "京都府", city: "京都市", town: /東山区.*(清水|五条橋東|八坂)/ },
  { key: "arashiyama", en: "Arashiyama", ja: "嵐山・嵯峨", pref: "京都府", city: "京都市", town: /右京区嵯峨|西京区嵐山/ },
  { key: "kyoto-station", en: "Kyoto Station", ja: "京都駅", pref: "京都府", city: "京都市", town: /下京区.*(東塩小路|烏丸通塩小路)/ },
  { key: "uji", en: "Uji", ja: "宇治", pref: "京都府", city: "宇治市", town: /./ },
  { key: "namba", en: "Namba and Dotonbori", ja: "難波・道頓堀", pref: "大阪府", city: "大阪市", town: /中央区.*(難波|道頓堀|千日前)|浪速区難波中/ },
  { key: "shinsaibashi", en: "Shinsaibashi", ja: "心斎橋", pref: "大阪府", city: "大阪市", town: /中央区.*心斎橋/ },
  { key: "umeda", en: "Umeda", ja: "梅田", pref: "大阪府", city: "大阪市", town: /北区.*(梅田|角田町|芝田)/ },
];
export type VisitorArea = { key: string; en: string; ja: string; cafes: Cafe[] };
/** The visitor districts of a prefecture that have at least three cafés, in the order above. */
export function visitorAreas(p: Prefecture): VisitorArea[] {
  return DISTRICTS.filter((d) => d.pref === p.ja)
    .map((d) => ({ key: d.key, en: d.en, ja: d.ja, cafes: p.cafes.filter((c) => c.city === d.city && d.town.test(c.address)) }))
    .filter((a) => a.cafes.length >= 3);
}
/** "Asakusa (浅草)" for readers of Latin scripts, "浅草" for Japanese, Chinese and Korean readers. */
export const districtLabel = (a: { en: string; ja: string }, lang: string, both = true): string =>
  ["ja", "zh", "ko"].includes(lang) ? a.ja : both ? `${a.en} (${a.ja})` : a.en;

// Opening hours as the café's own website writes them (data/jp-hours.json, read by scripts/cafes/weekly/jp_hours.py from the text a visitor
// can see): h = the words after 営業時間, c = the words after 定休日, u = the page they were read on, d = the day we read it.
export type JpHours = { h: string[]; c?: string; u: string; d: string };
let hours: Record<string, JpHours> | null = null;
export function jpHours(id: string): JpHours | null {
  if (!hours) {
    try {
      hours = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "jp-hours.json"), "utf8")) as Record<string, JpHours>;
    } catch {
      hours = {};
    }
  }
  return hours[id] ?? null;
}

// The café's menu as its own website writes it (data/jp-menus.json, read by scripts/cafes/weekly/jp_menus.py, 2026-12-04):
// i = [heading, item name, price] in page order, nothing reworded and no descriptions; u = the page it was read on; d = the day;
// sh = the website is used by several listings, so the menu is the brand's and prices are not shown (they can differ by shop).
export type JpMenu = { i: [string, string, string][]; u: string; d: string; sh?: 1 };
let menus: Record<string, JpMenu> | null = null;
export function jpMenu(id: string): JpMenu | null {
  if (!menus) {
    try {
      menus = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "jp-menus.json"), "utf8")) as Record<string, JpMenu>;
    } catch {
      menus = {};
    }
  }
  const m = menus[id];
  if (!m) return null;
  const rows = matchaRows(m.i);  // matcha items only (src/lib/matcha-only.ts)
  return rows.length ? { ...m, i: rows } : null;
}
