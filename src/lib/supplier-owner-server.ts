import { supabaseAnon } from "@/lib/supabase-server";
import { DEMO_SUPPLIER_OWNER, DEMO_SUPPLIER_SLUG } from "@/lib/demo-supplier-data";
import type { SupplierFile, SupplierOwnerData, SupplierPage, SupplierPhoto, SupplierProduct } from "@/lib/supplier-owner-page";

// What a supplier's verified owner has put on its wholesale page (public read; supabase/supplier_pages.sql). Null when the supplier has no owner page
// (or the tables are not set up yet), in which case the page shows only the details MatchaDB collected from the supplier's own website.
export async function getSupplierOwnerData(slug: string): Promise<SupplierOwnerData | null> {
  if (slug === DEMO_SUPPLIER_SLUG) return DEMO_SUPPLIER_OWNER;
  try {
    const sb = supabaseAnon();
    const { data: page, error } = await sb.from("supplier_pages").select("*").eq("slug", slug).maybeSingle();
    if (error || !page) return null;
    const [ph, f, pr] = await Promise.all([
      sb.from("supplier_photos").select("id, path, caption, sort").eq("slug", slug).order("sort").order("created_at"),
      sb.from("supplier_files").select("id, path, label, kind, sort").eq("slug", slug).order("sort").order("created_at"),
      sb.rpc("supplier_products", { p_slug: slug }),
    ]);
    return { page: page as SupplierPage, photos: (ph.data ?? []) as SupplierPhoto[], files: (f.data ?? []) as SupplierFile[], products: pr.error ? [] : ((pr.data ?? []) as SupplierProduct[]) };
  } catch {
    return null;
  }
}

// True when an account owns the supplier listing (so the page can say "verified supplier account").
export async function supplierHasOwner(slug: string): Promise<boolean> {
  if (slug === DEMO_SUPPLIER_SLUG) return true;
  try {
    const { data, error } = await supabaseAnon().rpc("supplier_has_owner", { p_slug: slug });
    return !error && data === true;
  } catch {
    return false;
  }
}
