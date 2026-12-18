// "Read my catalogue": turns any file or page an owner gives us into suggested profile fields and products, with Claude doing the reading.
// Suggestions only: the owner reviews every line before anything is saved (src/components/CatalogReader.tsx).
export type CatalogProduct = { name: string; description?: string; amount?: number; currency?: string; grams?: number; grade?: string; cultivar?: string; region?: string };
export type CatalogFound = {
  tagline?: string; bio?: string; minimum_order?: string; pricing?: string; samples?: string; lead_time?: string; availability?: string; shipping?: string;
  certifications?: string; private_label?: string; customers?: string; phone?: string; public_email?: string; products?: CatalogProduct[];
};

export const FIELD_LIMITS: Record<string, number> = { tagline: 140, bio: 2500, minimum_order: 300, pricing: 300, samples: 300, lead_time: 300, availability: 300, shipping: 300, certifications: 300, private_label: 300, customers: 300, phone: 40, public_email: 120 };
const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD"];
const GRADES = ["Ceremonial", "Culinary", "Koicha", "Usucha", "Latte grade", "Food grade"];

export const MODEL = "claude-sonnet-5-5";
export const PROMPT = `You read a matcha wholesaler's catalogue, price list, brochure, spec sheet or web page, and fill in their business profile.
Rules:
- Use only what the document itself says. Never guess, never add outside knowledge, never invent a number. If a field is not stated, leave it out.
- Fields are short plain statements in the supplier's own terms (for example minimum_order: "1 kg per grade; 5 kg per order"). Keep each within its length limit.
- Leave out health or medical claims entirely.
- products: only matcha (or matcha blends) the supplier sells. One entry per sellable item or per size/price tier of a distinct product. amount is the price as a number in the stated currency (no symbol); grams is the pack size in grams (convert kg to grams; leave out if not stated). currency must be one of ${CURRENCIES.join(", ")}; leave amount and currency out if no price is stated. grade, if stated, is one of ${GRADES.join(", ")}. cultivar and region only if stated.
- phone and public_email only if the document lists them as the business's contact.
- At most 40 products.
Call the tool once with everything you found.`;

export const TOOL = {
  name: "fill_profile",
  description: "The profile fields and products found in the document.",
  input_schema: {
    type: "object",
    properties: {
      tagline: { type: "string" }, bio: { type: "string" }, minimum_order: { type: "string" }, pricing: { type: "string" }, samples: { type: "string" }, lead_time: { type: "string" },
      availability: { type: "string" }, shipping: { type: "string" }, certifications: { type: "string" }, private_label: { type: "string" }, customers: { type: "string" },
      phone: { type: "string" }, public_email: { type: "string" },
      products: {
        type: "array",
        items: {
          type: "object",
          properties: { name: { type: "string" }, description: { type: "string" }, amount: { type: "number" }, currency: { type: "string" }, grams: { type: "number" }, grade: { type: "string" }, cultivar: { type: "string" }, region: { type: "string" } },
          required: ["name"],
        },
      },
    },
  },
} as const;

// Keep only well-formed values within the database's limits.
export function cleanFound(raw: unknown): CatalogFound {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, max] of Object.entries(FIELD_LIMITS)) {
    const v = r[k];
    if (typeof v !== "string") continue;
    const t = v.replace(/\s+/g, " ").trim();
    if (!t) continue;
    if (k === "public_email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t)) continue;
    out[k] = k === "bio" ? v.trim().slice(0, max) : t.slice(0, max);
  }
  const prods: CatalogProduct[] = [];
  if (Array.isArray(r.products)) {
    for (const p of r.products.slice(0, 40)) {
      if (!p || typeof p !== "object") continue;
      const q = p as Record<string, unknown>;
      const name = typeof q.name === "string" ? q.name.replace(/\s+/g, " ").trim().slice(0, 120) : "";
      if (name.length < 2) continue;
      const item: CatalogProduct = { name };
      if (typeof q.description === "string" && q.description.trim()) item.description = q.description.replace(/\s+/g, " ").trim().slice(0, 400);
      if (typeof q.amount === "number" && q.amount > 0 && q.amount < 1_000_000 && typeof q.currency === "string" && CURRENCIES.includes(q.currency.toUpperCase())) { item.amount = q.amount; item.currency = q.currency.toUpperCase(); }
      if (typeof q.grams === "number" && q.grams > 0 && q.grams < 10_000_000) item.grams = q.grams;
      if (typeof q.grade === "string" && GRADES.includes(q.grade)) item.grade = q.grade;
      if (typeof q.cultivar === "string" && q.cultivar.trim()) item.cultivar = q.cultivar.trim().slice(0, 60);
      if (typeof q.region === "string" && q.region.trim()) item.region = q.region.trim().slice(0, 60);
      prods.push(item);
    }
  }
  if (prods.length) out.products = prods;
  return out as CatalogFound;
}
