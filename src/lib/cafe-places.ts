import fs from "node:fs";
import path from "node:path";
import { getAllCafes } from "@/lib/cafes";
import type { Cafe } from "@/lib/cafe-types";

// Places hubs: /cafes/in (countries) -> /cafes/in/<cc> (cities) -> /cafes/in/<cc>/<city> (cafés). They give search engines real links
// to follow to every café page, and give visitors a way to browse by place without the map.
export const MIN_CAFES_FOR_CITY_PAGE = 3;

export const citySlug = (city: string, state: string): string => {
  const base = city.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  const st = state ? "-" + state.toLowerCase().replace(/[^a-z0-9]+/g, "") : "";
  return (base || "place") + st;
};

export type CityEntry = { cc: string; city: string; state: string; slug: string; cafes: Cafe[] };
type Index = { countries: Map<string, number>; cities: Map<string, CityEntry>; byCountry: Map<string, CityEntry[]> };
let index: Index | null = null;

export function getPlaceIndex(): Index {
  if (index) return index;
  const countries = new Map<string, number>();
  const cities = new Map<string, CityEntry>();
  for (const c of getAllCafes()) {
    const cc = (c.cc || "US").toUpperCase();
    countries.set(cc, (countries.get(cc) ?? 0) + 1);
    if (!c.city) continue;
    const slug = citySlug(c.city, cc === "US" ? c.state : "");
    const key = `${cc}/${slug}`;
    const e = cities.get(key) ?? { cc, city: c.city, state: cc === "US" ? c.state : "", slug, cafes: [] };
    e.cafes.push(c);
    cities.set(key, e);
  }
  const byCountry = new Map<string, CityEntry[]>();
  for (const e of cities.values()) {
    if (e.cafes.length < MIN_CAFES_FOR_CITY_PAGE) continue;
    byCountry.set(e.cc, [...(byCountry.get(e.cc) ?? []), e]);
  }
  for (const list of byCountry.values()) list.sort((a, b) => b.cafes.length - a.cafes.length || a.city.localeCompare(b.city));
  index = { countries, cities, byCountry };
  return index;
}

// Cafés in towns too small for their own city page (or with no city on record). Without this they are linked from nowhere but the sitemap and "nearby".
export const OTHER_CHUNK = 250;
export function otherCafes(cc: string): Cafe[] {
  const up = cc.toUpperCase();
  const idx = getPlaceIndex();
  const hubbed = new Set((idx.byCountry.get(up) ?? []).map((e) => e.slug));
  return getAllCafes()
    .filter((c) => (c.cc || "US").toUpperCase() === up && !(c.city && hubbed.has(citySlug(c.city, up === "US" ? c.state : ""))))
    .sort((a, b) => (a.state || "").localeCompare(b.state || "") || (a.city || "").localeCompare(b.city || "") || a.name.localeCompare(b.name));
}
export const otherPages = (cc: string): number => Math.ceil(otherCafes(cc).length / OTHER_CHUNK);

export const cityPath = (e: Pick<CityEntry, "cc" | "slug">): string => `/cafes/in/${e.cc.toLowerCase()}/${encodeURIComponent(e.slug)}`;

// Japanese cities are filed under their Japanese name; pages in a Latin-script language show both, "Kyoto (京都市)", because that is how visitors search.
// Only names that mean one place: 中央区 / 北区 / 港区 exist in several cities and stay as written.
const CITY_EN: Record<string, string> = {
  京都市: "Kyoto", 大阪市: "Osaka", 名古屋市: "Nagoya", 横浜市: "Yokohama", 福岡市: "Fukuoka", 札幌市: "Sapporo", 神戸市: "Kobe", 広島市: "Hiroshima", 仙台市: "Sendai", 奈良市: "Nara", 金沢市: "Kanazawa",
  宇治市: "Uji", 鎌倉市: "Kamakura", 川崎市: "Kawasaki", さいたま市: "Saitama", 千葉市: "Chiba", 静岡市: "Shizuoka", 浜松市: "Hamamatsu", 新潟市: "Niigata", 岡山市: "Okayama", 熊本市: "Kumamoto",
  那覇市: "Naha", 北九州市: "Kitakyushu", 堺市: "Sakai", 相模原市: "Sagamihara", 渋谷区: "Shibuya, Tokyo", 新宿区: "Shinjuku, Tokyo", 台東区: "Taito, Tokyo", 千代田区: "Chiyoda, Tokyo", 目黒区: "Meguro, Tokyo",
  世田谷区: "Setagaya, Tokyo", 豊島区: "Toshima, Tokyo", 江東区: "Koto, Tokyo", 墨田区: "Sumida, Tokyo", 文京区: "Bunkyo, Tokyo", 品川区: "Shinagawa, Tokyo", 杉並区: "Suginami, Tokyo", 中野区: "Nakano, Tokyo",
};
export const cityLabel = (e: Pick<CityEntry, "cc" | "city">, lang: string): string => {
  const en = e.cc === "JP" && !["ja", "zh", "ko"].includes(lang) ? CITY_EN[e.city] : undefined;
  return en ? `${en} (${e.city})` : e.city;
};

// A city page whose cafés were folded into another name ("Prague" into "Praha", a Kyoto ward into Kyoto) forwards there.
// data/city-redirects.json is written by scripts/cafes/weekly/city_hygiene.py: "CC/old-slug" -> "new-slug".
let cityRedirects: Record<string, string> | null = null;
export function cityRedirect(cc: string, slug: string): CityEntry | null {
  if (!cityRedirects) {
    try {
      cityRedirects = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "city-redirects.json"), "utf8")) as Record<string, string>;
    } catch {
      cityRedirects = {};
    }
  }
  const to = cityRedirects[`${cc.toUpperCase()}/${slug}`];
  const e = to ? getPlaceIndex().cities.get(`${cc.toUpperCase()}/${to}`) : undefined;
  return e && e.cafes.length >= MIN_CAFES_FOR_CITY_PAGE ? e : null;
}
