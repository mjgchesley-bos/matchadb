// Money for orders is always whole cents. Shared by the quote form, the order list and the Checkout route.
// The date of the order terms on /terms#orders. Change it when those terms change: it is stored with each acceptance.
export const TERMS_VERSION = "2026-12-20.1";

export type Address = { name: string; line1: string; line2?: string | null; city: string; state?: string | null; postal: string; country: string };
export const addressLines = (a: Address) => [a.name, a.line1, a.line2, [a.city, a.state, a.postal].filter(Boolean).join(", "), a.country].filter(Boolean) as string[];

export type Item = { name: string; qty: number; unit_cents: number; unit?: string };

// Currencies a quote can be written in (the same list as currency_scale() in supabase/quote_terms.sql). Amounts are stored as
// hundredths of the main unit for every currency, yen included (¥3,500 is 350000), so Stripe amounts need converting at the edge.
// Paying on MatchaDB (Stripe) is US dollars only; the other currencies are for quotes paid another way.
export const CURRENCIES = ["usd", "eur", "gbp", "jpy", "cad", "aud", "nzd", "sgd", "hkd", "chf", "dkk", "sek", "nok", "thb"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const currencyOf = (c: string | null | undefined): Currency => (CURRENCIES as readonly string[]).includes((c ?? "").toLowerCase()) ? ((c as string).toLowerCase() as Currency) : "usd";
const WHOLE_UNIT = new Set<string>(["jpy"]);   // currencies with no small change: ¥3,500, never ¥3,500.50
export const isWholeUnit = (c: string) => WHOLE_UNIT.has(c.toLowerCase());

export const money = (cents: number, currency: string = "usd") => {
  const c = currencyOf(currency);
  return new Intl.NumberFormat("en-US", { style: "currency", currency: c.toUpperCase(), currencyDisplay: c === "usd" ? "symbol" : "code",
    minimumFractionDigits: isWholeUnit(c) ? 0 : 2, maximumFractionDigits: isWholeUnit(c) ? 0 : 2 }).format(cents / 100);
};

// "12", "12.5", "$1,200.00", "¥3,500" -> hundredths; anything unclear -> null (never guess an amount)
export function toCents(text: string, currency: string = "usd"): number | null {
  const s = text.trim().replace(/^[$¥€£]\s*/, "").replace(/,(?=\d{3}(\D|$))/g, "");
  const whole = isWholeUnit(currency);
  if (!(whole ? /^\d{1,8}$/ : /^\d{1,6}(\.\d{1,2})?$/).test(s)) return null;
  const [w, frac = ""] = s.split(".");
  return Number(w) * 100 + Number(frac.padEnd(2, "0"));
}

// Stripe wants whole yen, not hundredths of a yen
export const stripeAmount = (cents: number, currency: string) => (isWholeUnit(currency) ? Math.round(cents / 100) : cents);

export const goodsCents = (items: Item[]) => items.reduce((n, i) => n + i.qty * i.unit_cents, 0);

export function checkoutLines(items: Item[], shipping: number, tax: number, currency: string = "usd") {
  const line = (name: string, unit: number, qty: number) => ({ quantity: qty, price_data: { currency: currency.toLowerCase(), unit_amount: stripeAmount(unit, currency), product_data: { name } } });
  return [...items.map((i) => line(i.unit ? `${i.name} (${i.unit})` : i.name, i.unit_cents, i.qty)), ...(shipping > 0 ? [line("Shipping", shipping, 1)] : []), ...(tax > 0 ? [line("Tax", tax, 1)] : [])];
}
