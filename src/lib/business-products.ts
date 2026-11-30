// The products a business adds in its page editor (table business_products, supabase/b2c_products.sql): shared by the editor, the public
// business pages, the staff dashboard and the public product database.
export const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD"] as const;
export const GRADES = ["Ceremonial", "Culinary", "Koicha", "Usucha", "Latte grade", "Food grade"] as const;
// The same spellings the product database uses, so owners' products land in the existing filters.
export const ORIGINS = ["Uji", "Kyoto", "Wazuka", "Shirakawa", "Nishio", "Aichi", "Kagoshima", "Yame", "Kyushu", "Shizuoka", "Kakegawa", "Nara", "Miyazaki", "Sonogi", "Nagasaki", "China", "Zhejiang", "Korea", "Jeju", "Taiwan", "Vietnam"] as const;
export const CULTIVARS = ["Yabukita", "Samidori", "Okumidori", "Saemidori", "Asahi", "Gokou", "Uji hikari", "Tsuyuhikari", "Kanayamidori", "Yutakamidori", "Seimei", "Zairai", "Sayamakaori", "Meiryoku"] as const;

export type BusinessProduct = {
  id: string; name: string; description: string; price: string; url: string | null;
  price_amount: number | null; currency: string | null; size_grams: number | null; grade: string | null; cultivar: string | null; region: string | null;
  photo_path: string | null; brand: string | null; link_name: string | null; b2c: boolean; b2c_status: "pending" | "approved" | "declined" | null;
  b2c_live: ProductSnapshot | null; b2c_no?: number;
};
// What a public business page reads (cafe_products / supplier_products).
export type PublicProduct = { id: string; name: string; description: string; price: string; url: string | null; photo_path?: string | null; grade?: string | null; cultivar?: string | null; region?: string | null };
export type ProductSnapshot = {
  name: string; description: string; url: string | null; brand: string; link_name: string | null; price_amount: number | null; currency: string | null;
  size_grams: number | null; grade: string | null; cultivar: string | null; region: string | null; photo_path: string | null;
};
export const PRODUCT_COLUMNS = "id, name, description, price, url, price_amount, currency, size_grams, grade, cultivar, region, photo_path, brand, link_name, b2c, b2c_status, b2c_live, b2c_no";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
export const productPhotoUrl = (path: string): string => (/^(blob:|data:)/.test(path) ? path : `${SUPABASE_URL}/storage/v1/object/public/business-banners/${path}`);

// "€39.90 / 70 g": how the price reads on the business's own page.
export function priceText(amount: number | null, currency: string | null, grams: number | null): string {
  if (amount == null) return "";
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: currency ?? "USD" }).format(amount);
  return grams ? `${money} / ${Number(grams)} g` : money;
}
