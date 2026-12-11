// The sizes a product is sold in, for the drawn package on its page. Only what the seller lists: the priced sizes in product_prices, widened with
// the product page's own size list (which also says tin or bag) when that list agrees with every one of those prices.
export type PackageOption = { grams: number; kind: "tin" | "bag" | "box" | null; native: number | null; currency: string | null; usd: number | null };
type Variant = { size_grams: number | null; price_native: number | null; price_currency: string | null; price_usd?: number | null; needs_review: number };

const kindOf = (s: string): PackageOption["kind"] => (/can\b|tin\b|canister|_can/i.test(s) ? "tin" : /bag|pouch|packet|sachet/i.test(s) ? "bag" : /box/i.test(s) ? "box" : null);
const gramsOf = (s: string): number | null => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*g(?![a-z])/i.exec(s);
  return m ? Number(m[1]) : null;
};

function fromPage(disclosed: Record<string, unknown>): PackageOption[] {
  const out: PackageOption[] = [];
  for (const [key, value] of Object.entries(disclosed)) {
    const m = /^sizes_and_prices(?:_([A-Z]{3}))?$/.exec(key);
    if (!m || !value || typeof value !== "object") continue;
    const rows: [string, unknown, string | undefined][] = Array.isArray(value)
      ? value.map((r) => [String(r?.size ?? ""), r?.price_usd, "USD"])
      : Object.entries(value).map(([k, v]) => [k, v, m[1]]);
    for (const [label, raw, cur] of rows) {
      const grams = gramsOf(label);
      const dollars = typeof raw === "string" ? /^\$(\d+(?:\.\d+)?)$/.exec(raw) : null;
      const native = typeof raw === "number" ? raw : dollars ? Number(dollars[1]) : null;
      const currency = dollars ? "USD" : cur ?? null;
      if (grams && native && currency) out.push({ grams, kind: kindOf(label), native, currency, usd: currency === "USD" ? native : null });
    }
  }
  return out;
}

export function packageOptions(variants: Variant[], disclosed: Record<string, unknown>, listedGrams: number | null): PackageOption[] {
  const priced: PackageOption[] = variants
    .filter((v) => v.size_grams)
    .map((v) => ({ grams: v.size_grams as number, kind: null, native: v.needs_review ? null : v.price_native, currency: v.needs_review ? null : v.price_currency, usd: v.needs_review ? null : v.price_usd ?? null }));
  const page = fromPage(disclosed);
  const agrees = page.length > 0 && priced.every((p) => p.native === null || page.some((x) => x.grams === p.grams && x.native === p.native && x.currency === p.currency));
  const list = agrees ? page.map((x) => ({ ...x, usd: x.usd ?? priced.find((p) => p.grams === x.grams && p.native === x.native)?.usd ?? null })) : priced;
  if (!list.length && listedGrams) list.push({ grams: listedGrams, kind: null, native: null, currency: null, usd: null });
  const seen = new Set<string>();
  return list.filter((o) => !seen.has(`${o.grams}${o.kind}`) && seen.add(`${o.grams}${o.kind}`)).sort((a, b) => a.grams - b.grams).slice(0, 6);
}
