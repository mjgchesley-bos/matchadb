// Money for orders is always whole cents. Shared by the quote form, the order list and the Checkout route.
// The date of the order terms on /terms#orders. Change it when those terms change: it is stored with each acceptance.
export const TERMS_VERSION = "2026-12-07.3";

export type Address = { name: string; line1: string; line2?: string | null; city: string; state?: string | null; postal: string; country: string };
export const addressLines = (a: Address) => [a.name, a.line1, a.line2, [a.city, a.state, a.postal].filter(Boolean).join(", "), a.country].filter(Boolean) as string[];

export type Item = { name: string; qty: number; unit_cents: number };

export const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// "12", "12.5", "$1,200.00" -> cents; anything unclear -> null (never guess an amount)
export function toCents(text: string): number | null {
  const s = text.trim().replace(/^\$/, "").replace(/,(?=\d{3}(\D|$))/g, "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export const goodsCents = (items: Item[]) => items.reduce((n, i) => n + i.qty * i.unit_cents, 0);

export function checkoutLines(items: Item[], shipping: number, tax: number) {
  const line = (name: string, unit: number, qty: number) => ({ quantity: qty, price_data: { currency: "usd", unit_amount: unit, product_data: { name } } });
  return [...items.map((i) => line(i.name, i.unit_cents, i.qty)), ...(shipping > 0 ? [line("Shipping", shipping, 1)] : []), ...(tax > 0 ? [line("Sales tax", tax, 1)] : [])];
}
