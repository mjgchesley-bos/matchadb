// "Auto fill with Claude": turns any files, website or social links an owner gives us into suggested profile fields and products, with Claude doing
// the reading. Suggestions only: the owner reviews every line before anything is saved (src/components/AutoFillWithClaude.tsx).
import { AMENITIES, NETWORKS } from "./cafe-owner-page";
import { SUPPLIER_NETWORKS } from "./supplier-owner-page";

export type Kind = "supplier" | "cafe";
export type FillProduct = { name: string; description?: string; amount?: number; currency?: string; grams?: number; grade?: string; cultivar?: string; region?: string };
export type Found = {
  tagline?: string; bio?: string; matcha_info?: string; minimum_order?: string; pricing?: string; samples?: string; lead_time?: string; availability?: string; shipping?: string;
  certifications?: string; private_label?: string; customers?: string; phone?: string; public_email?: string; website_url?: string; order_url?: string; reservation_url?: string;
  hours?: Record<string, string>; amenities?: string[]; links?: Record<string, string>; products?: FillProduct[];
};

export const FIELD_LIMITS: Record<string, number> = {
  tagline: 140, bio: 2500, matcha_info: 800, minimum_order: 300, pricing: 300, samples: 300, lead_time: 300, availability: 300, shipping: 300, certifications: 300,
  private_label: 300, customers: 300, phone: 40, public_email: 120, website_url: 200, order_url: 200, reservation_url: 200,
};
const KIND_FIELDS: Record<Kind, string[]> = {
  supplier: ["tagline", "bio", "minimum_order", "pricing", "samples", "lead_time", "availability", "shipping", "certifications", "private_label", "customers", "phone", "public_email", "website_url", "order_url"],
  cafe: ["tagline", "bio", "matcha_info", "phone", "public_email", "website_url", "order_url", "reservation_url"],
};
const LINK_KEYS: Record<Kind, string[]> = { supplier: SUPPLIER_NETWORKS.map((n) => n.key), cafe: NETWORKS.map((n) => n.key) };
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD"];
const GRADES = ["Ceremonial", "Culinary", "Koicha", "Usucha", "Latte grade", "Food grade"];

export const MODEL = "claude-sonnet-5-5";
const COMMON = `Rules:
- Use only what the material itself says. Never guess, never add outside knowledge, never invent a number, price or hour. If something is not stated, leave it out.
- Fields are short plain statements in the business's own terms. Keep each within its length limit.
- Leave out health or medical claims entirely.
- Links: only addresses that appear in the material as the business's own pages (https only).
- phone and public_email only if the material lists them as the business's contact.
- At most 40 products.
- The material may include several sources (files, pages of a website). Combine them; where two sources disagree, leave that field out.
Call the tool once with everything you found.`;
export const PROMPT: Record<Kind, string> = {
  supplier: `You read a matcha wholesaler's catalogue, price list, brochure, spec sheet, website or social page, and fill in their business profile.
${COMMON}
- products: only matcha (or matcha blends) the supplier sells. One entry per sellable item or per size/price tier of a distinct product. amount is the price as a number in the stated currency (no symbol); grams is the pack size in grams (convert kg to grams; leave out if not stated). currency must be one of ${CURRENCIES.join(", ")}; leave amount and currency out if no price is stated. grade, if stated, is one of ${GRADES.join(", ")}. cultivar and region only if stated.
- order_url: the supplier's wholesale or ordering page, if one is given.`,
  cafe: `You read a matcha café's menu, flyer, website or social page, and fill in its café page.
${COMMON}
- bio: a short description of the café in plain words, from what the material says (up to 2,500 characters). matcha_info: what the material says about the matcha it serves (grades, origin, brands), only if stated.
- hours: opening hours per day, keys mon tue wed thu fri sat sun, values like "8am to 5pm" or "Closed". Only days the material states.
- amenities: pick only from this list, only ones the material says outright: ${AMENITIES.join("; ")}.
- order_url: where to order online; reservation_url: where to book a table.
- products: only things to take home that the café sells (matcha tins, whisks, bowls, gift sets), never drinks or food on the menu. amount is a number in the stated currency; grams the pack size in grams; same currency and grade rules as for a shop: currency one of ${CURRENCIES.join(", ")}, grade one of ${GRADES.join(", ")}.`,
};

const str = (n: number) => ({ type: "string", maxLength: n });
export const toolFor = (kind: Kind) => ({
  name: "fill_profile",
  description: "The profile fields and products found in the material.",
  input_schema: {
    type: "object",
    properties: {
      ...Object.fromEntries(KIND_FIELDS[kind].map((k) => [k, { type: "string" }])),
      ...(kind === "cafe" ? { hours: { type: "object", properties: Object.fromEntries(DAYS.map((d) => [d, str(40)])) }, amenities: { type: "array", items: { type: "string" } } } : {}),
      links: { type: "object", properties: Object.fromEntries(LINK_KEYS[kind].map((k) => [k, { type: "string" }])) },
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
});

const https = (v: unknown, max = 200): string | null => (typeof v === "string" && /^https:\/\/\S+$/.test(v.trim()) && v.trim().length <= max ? v.trim() : null);

// Keep only well-formed values within the database's limits.
export function cleanFound(kind: Kind, raw: unknown): Found {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of KIND_FIELDS[kind]) {
    const v = r[k];
    if (typeof v !== "string") continue;
    const t = v.replace(/\s+/g, " ").trim();
    if (!t) continue;
    if (k === "public_email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t)) continue;
    if (/_url$/.test(k)) { const u = https(t); if (u) out[k] = u; continue; }
    out[k] = k === "bio" ? v.trim().slice(0, FIELD_LIMITS[k]) : t.slice(0, FIELD_LIMITS[k]);
  }
  if (kind === "cafe") {
    if (r.hours && typeof r.hours === "object") {
      const h: Record<string, string> = {};
      for (const d of DAYS) { const v = (r.hours as Record<string, unknown>)[d]; if (typeof v === "string" && v.trim()) h[d] = v.trim().slice(0, 40); }
      if (Object.keys(h).length) out.hours = h;
    }
    if (Array.isArray(r.amenities)) {
      const a = [...new Set(r.amenities.filter((x): x is string => typeof x === "string" && (AMENITIES as readonly string[]).includes(x)))];
      if (a.length) out.amenities = a;
    }
  }
  if (r.links && typeof r.links === "object") {
    const l: Record<string, string> = {};
    for (const k of LINK_KEYS[kind]) { const u = https((r.links as Record<string, unknown>)[k]); if (u) l[k] = u; }
    if (Object.keys(l).length) out.links = l;
  }
  const prods: FillProduct[] = [];
  if (Array.isArray(r.products)) {
    for (const p of r.products.slice(0, 40)) {
      if (!p || typeof p !== "object") continue;
      const q = p as Record<string, unknown>;
      const name = typeof q.name === "string" ? q.name.replace(/\s+/g, " ").trim().slice(0, 120) : "";
      if (name.length < 2) continue;
      const item: FillProduct = { name };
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
  return out as Found;
}

// Which network a pasted social address belongs to. These sites don't allow automated reading, so the address is only filled into the links; its content is not read.
const HOSTS: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)(facebook|fb)\.com$|(^|\.)fb\.me$/, "facebook"], [/(^|\.)(x|twitter)\.com$/, "x"], [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"], [/(^|\.)threads\.(net|com)$/, "threads"], [/(^|\.)pinterest\.[a-z.]+$/, "pinterest"], [/(^|\.)yelp\.[a-z.]+$/, "yelp"],
  [/(^|\.)linkedin\.com$/, "linkedin"], [/(^|\.)spotify\.com$/, "spotify"], [/^maps\.app\.goo\.gl$|^g\.page$|^goo\.gl$/, "google_maps"],
];
export function socialLinks(kind: Kind, lines: string[]): { links: Record<string, string>; skipped: string[] } {
  const links: Record<string, string> = {};
  const skipped: string[] = [];
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) continue;
    let u: URL;
    try { u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); } catch { skipped.push(t); continue; }
    u.protocol = "https:";
    const host = u.hostname.toLowerCase();
    let key = HOSTS.find(([re]) => re.test(host))?.[1];
    if (!key && /(^|\.)google\.[a-z.]+$/.test(host) && u.pathname.startsWith("/maps")) key = "google_maps";
    if (!key || !LINK_KEYS[kind].includes(key) || u.href.length > 200) { skipped.push(t); continue; }
    links[key] ??= u.href;
  }
  return { links, skipped };
}
