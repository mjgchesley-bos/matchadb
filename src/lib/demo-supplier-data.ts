import type { Supplier } from "./suppliers";
import type { SupplierFile, SupplierOwnerData, SupplierPage, SupplierPhoto, SupplierProduct } from "./supplier-owner-page";

// The made-up wholesaler used by the staff demo of the wholesaler experience (/admin/demo-wholesale). Same idea as demo-cafe-data.ts: the in-memory fake database
// starts from this, and the real public wholesale page renders it too (/wholesale/<DEMO_SUPPLIER_SLUG>, hidden from search engines and the directory).
export const DEMO_SUPPLIER_SLUG = "demo-matcha-supply-co";
export const DEMO_SUPPLIER: Supplier = {
  slug: DEMO_SUPPLIER_SLUG,
  name: "Demo Matcha Supply Co.",
  website: "https://example.com",
  url: "https://example.com/wholesale",
  brands: [],
  tags: ["bulk", "cafe", "private-label"],
  how: ["form", "email"],
  serves: ["us", "intl"],
  summary: "A made-up matcha supplier that exists only so MatchaDB staff can preview what a wholesaler's page looks like.",
  facts: [],
  sources: [{ label: "Demo", url: "https://example.com" }],
  verified: "2026-11-29",
  hq: "Nowhere",
};

export const DEMO_SUPPLIER_PAGE: SupplierPage = {
  slug: DEMO_SUPPLIER_SLUG,
  tagline: "Single-origin Uji matcha for cafés and brands",
  bio: "We are a made-up wholesaler. Everything on this page is sample content so you can see how a supplier's logo, cover photo, story, ordering terms, photos, catalogs and products are laid out for buyers.",
  logo_path: "demo/sup-logo.png",
  cover_path: "demo/sup-cover.jpg",
  minimum_order: "1 kg per grade, 5 kg per order",
  pricing: "Published per kg; volume quotes on request",
  samples: "Paid 30 g tasting kits, shipping included",
  shipping: "Ships worldwide from Kyoto by DHL or FedEx",
  certifications: "JAS organic on selected lots; certificate of analysis on request",
  private_label: "Your brand on tins from 100 units",
  customers: "Cafés, brands and manufacturers",
  phone: "(555) 010-0142",
  public_email: "orders@demomatchasupply.example",
  website_url: "https://example.com",
  order_url: "https://example.com/apply",
  links: { linkedin: "https://linkedin.com/company/demo-matcha-supply", instagram: "https://instagram.com/demomatchasupply" },
};
export const DEMO_SUPPLIER_PHOTOS: SupplierPhoto[] = [
  { id: "demo-sp1", path: "demo/sup-p1.jpg", caption: "Our tea fields", sort: 0 },
  { id: "demo-sp2", path: "demo/sup-p2.jpg", caption: "Packed tins", sort: 1 },
  { id: "demo-sp3", path: "demo/sup-p3.jpg", caption: "Bulk bags ready to ship", sort: 2 },
];
export const DEMO_SUPPLIER_FILES: SupplierFile[] = [];
export const DEMO_SUPPLIER_PRODUCTS: SupplierProduct[] = [
  { id: "w1", name: "Ceremonial matcha, 1 kg bulk bag", description: "First-flush Uji, stone-ground. Light-proof foil bag, nitrogen flushed. Pallet pricing on request.", price: "$310 / kg", url: "https://example.com/bulk-ceremonial" },
  { id: "w2", name: "Culinary matcha, 500 g", description: "Bright and bold for lattes and baking. Our best seller with cafés.", price: "$68 / 500 g", url: "https://example.com/culinary" },
  { id: "w3", name: "Café starter kit (whisks, bowls, scoops)", description: "Everything a new matcha bar needs, packed for 10 seats.", price: "$240", url: null },
];
export const DEMO_SUPPLIER_OWNER: SupplierOwnerData = { page: DEMO_SUPPLIER_PAGE, photos: DEMO_SUPPLIER_PHOTOS, files: DEMO_SUPPLIER_FILES, products: DEMO_SUPPLIER_PRODUCTS };
