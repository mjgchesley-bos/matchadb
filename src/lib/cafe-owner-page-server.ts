import { DEMO_CAFE_ID, DEMO_FILES, DEMO_PAGE, DEMO_PHOTOS, DEMO_PRODUCTS } from "./demo-cafe-data";
import { supabaseAnon } from "@/lib/supabase-server";
import { mayHaveOwnerContent } from "@/lib/owned-cafes";
import type { PublicProduct } from "@/lib/business-products";
import type { OwnerMenuFile, OwnerPage, OwnerPhoto } from "@/lib/cafe-owner-page";

// What a café's verified owner has put on its page (public read; supabase/cafe_pages.sql). Null when the café has no owner page (or the tables are not set up yet).
export type OwnerProduct = PublicProduct;
export type OwnerData = { page: OwnerPage; photos: OwnerPhoto[]; files: OwnerMenuFile[]; products: OwnerProduct[] };
// True when an account owns the café (supabase/cafe_has_owner.sql). False until that has been run, so the page falls back to "has an owner page".
export async function cafeHasOwner(cafeId: string): Promise<boolean> {
  if (cafeId === DEMO_CAFE_ID) return true;
  if (!(await mayHaveOwnerContent(cafeId))) return false;   // not on the owned-cafés list: no question to ask
  try {
    const { data, error } = await supabaseAnon().rpc("cafe_has_owner", { p_cafe_id: cafeId });
    return !error && data === true;
  } catch {
    return false;
  }
}
export async function getOwnerData(cafeId: string): Promise<OwnerData | null> {
  if (cafeId === DEMO_CAFE_ID) return { page: DEMO_PAGE, photos: DEMO_PHOTOS, files: DEMO_FILES, products: DEMO_PRODUCTS };
  if (!(await mayHaveOwnerContent(cafeId))) return null;
  try {
    const sb = supabaseAnon();
    const { data: page, error } = await sb.from("cafe_pages").select("*").eq("cafe_id", cafeId).maybeSingle();
    if (error || !page) return null;
    const [ph, mf, pr] = await Promise.all([
      sb.from("cafe_photos").select("id, path, caption, sort").eq("cafe_id", cafeId).order("sort").order("created_at"),
      sb.from("cafe_menu_files").select("id, path, label, kind, sort").eq("cafe_id", cafeId).order("sort").order("created_at"),
      sb.rpc("cafe_products", { p_cafe_id: cafeId }),  // needs supabase/cafe_products.sql; quietly empty until it has been run
    ]);
    return { page: page as OwnerPage, photos: (ph.data ?? []) as OwnerPhoto[], files: (mf.data ?? []) as OwnerMenuFile[], products: pr.error ? [] : ((pr.data ?? []) as OwnerProduct[]) };
  } catch {
    return null;
  }
}

// The wholesalers a café's owner says it buys its matcha from (supabase/supplier_requests.sql). Empty until that has been run.
export async function getCafeSuppliers(cafeId: string): Promise<string[]> {
  if (cafeId === DEMO_CAFE_ID) return [];
  try {
    const { data, error } = await supabaseAnon().from("cafe_suppliers").select("slug").eq("cafe_id", cafeId).order("created_at");
    return error ? [] : (data as { slug: string }[]).map((r) => r.slug);
  } catch {
    return [];
  }
}

// How long the public page of a café that has an owner may be served from cache. Hosting keeps a cached page for as long as the page says
// (a day for ordinary café pages) and cannot be told to drop it early, so an owner's edits used to take up to a day to show.
// One cached read with a short lifetime lowers the whole page's lifetime to match; only pages with an owner pay for the extra renders.
export const OWNED_PAGE_SECONDS = 300;
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_dnmAgCJBuiLfaLYCOmv25w_AMkQd0dS";
// Call it from any page a business can change (café page, supplier page, a brand or product page with a business listing).
export async function ownedPageFreshness(cafeId?: string): Promise<void> {
  if (cafeId === DEMO_CAFE_ID) return;
  try {
    await fetch(`${SB_URL}/rest/v1/cafe_pages?select=cafe_id&limit=1`, { headers: { apikey: SB_KEY }, next: { revalidate: OWNED_PAGE_SECONDS } });
  } catch {
    // the page still renders; it just keeps the standard cache lifetime
  }
}
