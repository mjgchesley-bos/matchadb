// Where a product's own seller says its tea is grown, for products the database couldn't place in a growing region: a country or prefecture
// named in the page's origin fields, or "Japanese" in the product's own name. Nothing is guessed: no named place, no answer.
const KEYS = /^(origin|origin_country|region|region_farm|farm_region|region_farm_cultivar|farm)$/i;
const COUNTRIES = ["Japan", "China", "Taiwan", "Korea", "Vietnam", "Kenya", "Sri Lanka", "India", "Paraguay", "South Africa", "Thailand"];
const PREFECTURES = ["Mie", "Fukuoka", "Saitama", "Shiga", "Kumamoto", "Miyazaki", "Saga", "Nagasaki", "Gifu", "Ishikawa", "Kyoto", "Kagoshima", "Shizuoka", "Aichi", "Nara"];
const named = (text: string, list: string[]) => list.filter((p) => new RegExp(`\\b${p}\\b`).test(text));

export function statedOrigin(disclosedJson: string | null | undefined, productName: string): string | null {
  let facts: Record<string, unknown> = {};
  try {
    facts = JSON.parse(disclosedJson || "{}");
  } catch { /* unreadable: fall through to the name */ }
  for (const [key, value] of Object.entries(facts)) {
    if (!KEYS.test(key) || typeof value !== "string" || /^\s*(not\b|unknown|n\/a|none)/i.test(value)) continue;
    const text = value.replace(/\bJapanese\b/g, "Japan");
    const countries = named(text, COUNTRIES), places = named(text, PREFECTURES);
    if (places.length && places.length <= 2 && countries.every((c) => c === "Japan")) return `${places.join(" & ")}, Japan`;
    if (countries.length && countries.length <= 3) return countries.join(" & ");
  }
  return /\bJapanese\b/i.test(productName) ? "Japan" : null;
}
