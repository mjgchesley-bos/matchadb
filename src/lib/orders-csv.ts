// Orders as a plain CSV file, for a wholesaler's or café's own bookkeeping. Any accounting program
// (QuickBooks, Xero, Zoho Books, Wave, GnuCash, a spreadsheet) can import it. Built in the visitor's browser from
// orders they can already see; nothing is sent anywhere.
type Row = {
  number: number; created_at: string; side: string; other: string; items: { name: string; qty: number; unit_cents: number; unit?: string }[]; currency?: string; valid_until?: string | null; lead_days?: number | null; incoterm?: string | null;
  goods_cents: number; shipping_cents: number; tax_cents: number; total_cents: number; fee_cents: number | null; is_sample?: boolean;
  status: string; pay_route?: string; pay_method?: string | null; pay_reference?: string | null; tracking: string | null;
};

const cell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // a spreadsheet must never treat text as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const usd = (c: number | null) => (c === null || c === undefined ? "" : (c / 100).toFixed(2));

export function ordersCsv(orders: Row[]): string {
  const head = ["Order number", "Date", "Role", "Other business", "Items", "Currency", "Goods", "Shipping", "Tax", "Total", "MatchaDB fee", "Sample", "Status", "Paid via", "Payment method", "Payment reference", "Tracking", "Quote valid until", "Ready to ship (days)", "Trade term"];
  const lines = orders.map((o) => [
    o.number, o.created_at.slice(0, 10), o.side === "supplier" ? "Seller" : "Buyer", o.other,
    o.items.map((i) => `${i.qty} x ${i.name} @ ${usd(i.unit_cents)}${i.unit ? ` per ${i.unit}` : ""}`).join("; "),
    (o.currency ?? "usd").toUpperCase(), usd(o.goods_cents), usd(o.shipping_cents), usd(o.tax_cents), usd(o.total_cents), o.side === "supplier" ? usd(o.fee_cents) : "",
    o.is_sample ? "yes" : "no", o.status, o.pay_route === "other" ? "Paid another way" : "Stripe", o.pay_method ?? "", o.pay_reference ?? "", o.tracking ?? "",
    o.valid_until?.slice(0, 10) ?? "", o.lead_days ?? "", o.incoterm ?? "",
  ].map(cell).join(","));
  return "\uFEFF" + [head.map(cell).join(","), ...lines].join("\r\n") + "\r\n";
}

export function downloadOrdersCsv(orders: Row[]) {
  const url = URL.createObjectURL(new Blob([ordersCsv(orders)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `matchadb-orders-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
