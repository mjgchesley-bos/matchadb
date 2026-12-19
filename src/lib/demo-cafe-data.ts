import type { Cafe } from "./cafe-types";
import type { OwnerMenuFile, OwnerPage, OwnerPhoto } from "./cafe-owner-page";

// The made-up café used by the staff demo of the café-owner experience (/admin/demo-cafe). One source of truth: the in-memory fake database
// (src/lib/demo.tsx) starts from this, and the real public café page renders it too (/cafes/<DEMO_SLUG>, hidden from search engines),
// so staff see exactly what a visitor sees. Pictures are the generated files in public/demo (paths starting "demo/").
export const DEMO_CAFE_ID = "de00c0ffee";
export const DEMO_SLUG = "the-demo-matcha-house-nowhere-zz-de00c0ffee";
export const DEMO_CAFE_REC: Cafe = {
  id: DEMO_CAFE_ID,
  name: "The Demo Matcha House",
  cat: "cafe",
  cc: "US",
  address: "1 Demo Street",
  city: "Nowhere",
  state: "ZZ",
  zip: "00000",
  lat: 0,
  lng: 0,
  url: "https://example.com",
  phone: "(555) 010-0199",
  focus: true,
  ev: [],
  via: "web",
  menu: null,
  platform: null,
  pdf: null,
  checked: "2026-11-29",
  shared: 1,
};

export const DEMO_PAGE: OwnerPage = {
  cafe_id: DEMO_CAFE_ID,
  tagline: "Ceremonial matcha, whisked to order",
  accent: "green",
  bio: "We are a tiny, made-up matcha bar that exists only to show café owners what their page can do. Everything on this screen is editable and nothing is saved anywhere.",
  matcha_info: "Ceremonial grade from Uji, Kyoto, stone-ground and whisked to order",
  announcement: "Demo special: iced strawberry matcha, two for one on Fridays.",
  cover_path: "demo/cover.jpg",
  logo_path: "demo/logo.png",
  hours: { mon: "8am to 4pm", tue: "8am to 4pm", wed: "8am to 4pm", thu: "8am to 6pm", fri: "8am to 6pm", sat: "9am to 6pm", sun: "Closed" },
  phone: "(555) 010-0199",
  public_email: "hello@demomatchahouse.example",
  website_url: "https://example.com",
  order_url: "https://order.toasttab.com/online/demo-matcha-house",
  reservation_url: null,
  links: { instagram: "https://instagram.com/demomatchahouse", tiktok: "https://tiktok.com/@demomatchahouse" },
  amenities: ["Ceremonial matcha", "Oat milk", "Seating", "Takeaway"],
};

export const DEMO_PHOTOS: OwnerPhoto[] = [
  { id: "demo-ph1", path: "demo/p1.jpg", caption: "The house bowl", sort: 0 },
  { id: "demo-ph2", path: "demo/p2.jpg", caption: "Three ways to drink it", sort: 1 },
  { id: "demo-ph3", path: "demo/p3.jpg", caption: "Whisked to order", sort: 2 },
];
export const DEMO_FILES: OwnerMenuFile[] = [];

export const DEMO_PRODUCTS = [
  { id: "p1", name: "House ceremonial matcha, 30 g tin", description: "The matcha we serve at the bar, packed in a light-proof tin.", price: "$28 / 30 g", url: "https://example.com/matcha" },
  { id: "p2", name: "Bamboo whisk and scoop set", description: "Hand-carved chasen with a matching chashaku.", price: "$22", url: null },
  { id: "p3", name: "Gift box: tin, whisk, bowl", description: "Everything to make a first bowl at home.", price: "$64", url: "https://example.com/gift" },
];
