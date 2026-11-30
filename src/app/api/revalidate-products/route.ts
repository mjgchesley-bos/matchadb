import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { getCafeSlimIndex } from "@/lib/cafes";
import { cafeSlug } from "@/lib/cafe-types";
import { getBrandProducts, recheckOwnerListings } from "@/lib/db";
import { OWNER_ID_BASE } from "@/lib/b2c-overlay";
import { LOCALES } from "@/i18n/config";

// After a business saves or removes a product, or staff take one down, refresh the pages it shows on: the caller's own café and wholesale pages
// and, for the named brand, its brand page and product pages. The caller must be a business with its own page, or staff.
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_dnmAgCJBuiLfaLYCOmv25w_AMkQd0dS";

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const body = (await req.json().catch(() => ({}))) as { brand?: unknown; no?: unknown };
  const brand = typeof body.brand === "string" ? body.brand.trim().slice(0, 80) : "";
  const no = Number.isInteger(body.no) && (body.no as number) > 0 ? (body.no as number) : 0;
  if (!auth.startsWith("Bearer ")) return Response.json({ ok: false }, { status: 400 });
  const sb = createClient(URL, KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  // each of these reads only the caller's own rows
  const [cafes, sups, staff] = await Promise.all([sb.from("cafe_owners").select("cafe_id"), sb.from("supplier_owners").select("slug"), sb.rpc("is_staff")]);
  const cafeIds = ((cafes.data ?? []) as { cafe_id: string }[]).map((r) => r.cafe_id);
  const slugs = ((sups.data ?? []) as { slug: string }[]).map((r) => r.slug);
  if (!cafeIds.length && !slugs.length && staff.data !== true) return Response.json({ ok: false }, { status: 403 });

  const paths: string[] = slugs.map((s) => `/wholesale/${s}`);
  for (const id of cafeIds.slice(0, 20)) {
    const r = getCafeSlimIndex().get(id);
    if (r) paths.push(`/cafes/${cafeSlug({ id: r[0], name: r[1], city: r[3], state: r[4], cc: r[9] })}`);
  }
  recheckOwnerListings();
  if (no) paths.push(`/products/${OWNER_ID_BASE + no}`);   // its own page, also after it has been taken down
  if (brand) {
    const products = await getBrandProducts(brand);
    paths.push(`/brands/${brand}`, `/brands/${encodeURIComponent(brand)}`, ...products.map((p) => `/products/${p.id}`));
  }
  for (const p of paths) {
    revalidatePath(p);
    for (const lang of LOCALES) revalidatePath(`/${lang}${p}`);
  }
  return Response.json({ ok: true });
}
