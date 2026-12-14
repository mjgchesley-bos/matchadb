// Listings that are not plain matcha (hojicha, genmaicha, latte mixes, flavoured powders, blends, sets). They stay listed with a
// label, but their price per 30 g is left out of every comparison. data/product-kinds.json, keyed "Brand||Product".
import kinds from "../../data/product-kinds.json";

export type ProductKind = "hojicha" | "genmaicha" | "mix" | "flavoured" | "blend" | "set" | "other";

const KINDS = kinds as Record<string, string>;

export function productKind(brand: string, name: string): ProductKind | null {
  return (KINDS[`${brand}||${name}`] as ProductKind | undefined) ?? null;
}

export const PRODUCT_KIND_ENTRIES = Object.keys(KINDS).map((k) => k.split("||") as [string, string]);

const LABELS: Record<ProductKind, Record<string, string>> = {
  hojicha: { en: "Hojicha (roasted tea)", ja: "ほうじ茶", ko: "호지차", zh: "焙茶", es: "Hojicha (té tostado)", fr: "Hojicha (thé torréfié)", de: "Hojicha (Rösttee)" },
  genmaicha: { en: "Genmaicha (tea with rice)", ja: "玄米茶", ko: "현미녹차", zh: "玄米茶", es: "Genmaicha (té con arroz)", fr: "Genmaicha (thé au riz)", de: "Genmaicha (Tee mit Reis)" },
  mix: { en: "Latte or sweetened mix", ja: "ラテ・加糖ミックス", ko: "라떼·가당 믹스", zh: "拿铁或加糖冲调粉", es: "Mezcla para latte o endulzada", fr: "Préparation latte ou sucrée", de: "Latte- oder gesüßte Mischung" },
  flavoured: { en: "Flavoured matcha", ja: "フレーバー抹茶", ko: "가향 말차", zh: "调味抹茶", es: "Matcha aromatizado", fr: "Matcha aromatisé", de: "Aromatisierter Matcha" },
  blend: { en: "Tea blend with matcha", ja: "抹茶入りブレンド茶", ko: "말차 블렌드 차", zh: "含抹茶的拼配茶", es: "Mezcla de té con matcha", fr: "Mélange de thé au matcha", de: "Teemischung mit Matcha" },
  set: { en: "Set or sampler", ja: "セット・飲み比べ", ko: "세트·샘플러", zh: "套装或试饮装", es: "Set o muestrario", fr: "Coffret ou assortiment", de: "Set oder Probierpaket" },
  other: { en: "Matcha food or supplement", ja: "抹茶入り食品・サプリ", ko: "말차 식품·보충제", zh: "抹茶食品或补充剂", es: "Alimento o suplemento con matcha", fr: "Aliment ou complément au matcha", de: "Lebensmittel oder Ergänzung mit Matcha" },
};

export const productKindLabel = (kind: ProductKind, lang: string): string => LABELS[kind][lang] ?? LABELS[kind].en;
