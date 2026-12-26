import type { PublicProduct } from "./business-products";

// The owner-managed wholesale page (supabase/supplier_pages.sql): shared types, used by the wholesaler's editor and by the public /wholesale/<slug> page.
export type SupplierPage = {
  slug: string;
  tagline: string | null;
  bio: string | null;
  logo_path: string | null;
  cover_path: string | null;
  minimum_order: string | null;
  samples: string | null;
  sample_policy?: "free" | "paid" | "none" | null;   // added 2026-12-26 (supabase/supplier_sample_terms.sql)
  sample_size?: string | null;
  sample_price_cents?: number | null;
  sample_note?: string | null;
  shipping: string | null;
  certifications: string | null;
  private_label: string | null;
  pricing: string | null;
  customers: string | null;
  lead_time?: string | null;       // added 2026-12-03 (supabase/supplier_requests.sql)
  availability?: string | null;
  phone: string | null;
  public_email: string | null;
  website_url: string | null;
  order_url: string | null;
  links: Record<string, string>;
  section_order?: string[] | null;   // the owner's card order (null: standard)
  certificates?: SupplierCertificate[] | null;   // shown at the top of the page (supabase/supplier_certificates.sql)
};
export type SupplierCertificate = { path: string; name: string };
export const MAX_CERTIFICATES = 8;
export type SupplierPhoto = { id: string; path: string; caption: string | null; sort: number };
export type SupplierFile = { id: string; path: string; label: string; kind: "pdf" | "image"; sort: number };
export type SupplierProduct = PublicProduct;
export type SupplierOwnerData = { page: SupplierPage; photos: SupplierPhoto[]; files: SupplierFile[]; products: SupplierProduct[] };

export const SUPPLIER_NETWORKS: { key: string; label: string }[] = [
  { key: "linkedin", label: "LinkedIn" },
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
  { key: "x", label: "X" },
  { key: "youtube", label: "YouTube" },
  { key: "tiktok", label: "TikTok" },
  { key: "threads", label: "Threads" },
  { key: "pinterest", label: "Pinterest" },
];

// The ordering terms a supplier can state, in the order they are shown.
export const SUPPLIER_TERMS: { key: keyof SupplierPage; label: string; hint: string }[] = [
  { key: "minimum_order", label: "Minimum order", hint: "e.g. 1 kg per grade, 5 kg per order" },
  { key: "pricing", label: "Pricing", hint: "e.g. published per kg; volume quotes on request" },
  { key: "samples", label: "Samples", hint: "e.g. paid 30 g tasting kits, shipping included" },
  { key: "lead_time", label: "Lead time", hint: "e.g. ships within 3 business days; 4 weeks for private label" },
  { key: "availability", label: "Availability", hint: "e.g. all grades in stock; 2026 first harvest from June" },
  { key: "shipping", label: "Shipping", hint: "e.g. ships worldwide from Tokyo by DHL or FedEx" },
  { key: "certifications", label: "Certifications and documents", hint: "e.g. JAS organic, certificate of analysis on request" },
  { key: "private_label", label: "Private label / OEM", hint: "e.g. your brand on cans from 100 units" },
  { key: "customers", label: "Who you sell to", hint: "e.g. cafés, brands, manufacturers" },
];

// One line for the sample terms, written from the structured fields (the owner's note comes last). Prices are USD: samples are quoted in dollars.
export function sampleLine(p: Pick<SupplierPage, "sample_policy" | "sample_size" | "sample_price_cents" | "sample_note">): string | null {
  const size = p.sample_size?.trim();
  const note = p.sample_note?.trim();
  let head: string | null = null;
  if (p.sample_policy === "free") head = ["Free sample", size].filter(Boolean).join(" · ");
  else if (p.sample_policy === "paid") head = ["Paid sample", size, p.sample_price_cents ? `$${(p.sample_price_cents / 100).toFixed(p.sample_price_cents % 100 ? 2 : 0)}` : null].filter(Boolean).join(" · ");
  else if (p.sample_policy === "none") head = "No samples at the moment";
  return [head, note].filter(Boolean).join(" · ") || null;
}
