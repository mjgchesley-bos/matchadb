import { getBrandProducts } from "@/lib/db";
import { OWNER_ID_BASE } from "@/lib/b2c-overlay";
import { SUPPLIERS } from "@/lib/suppliers";

// What the product database already holds for the brands a wholesale listing sells (?slugs=), so its owner can take those entries over instead
// of adding them twice; with ?brand= whether a brand name is already in the database (shown to staff when they approve a product).
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const name = (q.get("brand") ?? "").trim().slice(0, 80);
  const slugs = new Set((q.get("slugs") ?? "").split(",").filter((s) => /^[a-z0-9-]{2,80}$/.test(s)).slice(0, 20));
  const brands = [...new Set(SUPPLIERS.filter((s) => slugs.has(s.slug)).flatMap((s) => s.brands))];
  const rows = (await Promise.all(brands.map((b) => getBrandProducts(b)))).flat();
  const products = rows.filter((p) => p.id < OWNER_ID_BASE).map((p) => ({
    id: p.id, brand: p.brand_name, name: p.product_name, price: p.price_native, currency: p.price_currency, size: p.price_size_grams, grade: p.grade, cultivar: p.cultivar, region: p.region, url: p.source_url,
  }));
  return Response.json({ brands, products, known: name ? (await getBrandProducts(name)).length : 0 });
}
