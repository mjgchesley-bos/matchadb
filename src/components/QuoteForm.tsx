"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { usePayConfig } from "@/lib/use-pay";
import { goodsCents, money, toCents, type Item } from "@/lib/pay-money";

type Row = { name: string; qty: string; price: string };
const EMPTY: Row = { name: "", qty: "1", price: "" };

// "Send a quote" inside a conversation, for a wholesaler with Stripe connected writing to a café that wrote first.
// The database decides whether the button shows at all (order_quote_slug).
export function QuoteForm({ withName, onSent }: { withName: string; onSent: () => void }) {
  const { enabled, test } = usePayConfig();
  const [allowed, setAllowed] = useState(false);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([EMPTY]);
  const [shipping, setShipping] = useState("");
  const [tax, setTax] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void supabase().rpc("order_quote_slug", { p_with: withName }).then(({ data, error }) => live && setAllowed(!error && !!data));
    return () => { live = false; };
  }, [enabled, withName]);

  if (!enabled || !allowed) return null;

  const items: (Item | null)[] = rows.map((r) => {
    const unit = toCents(r.price);
    const qty = /^\d{1,4}$/.test(r.qty.trim()) ? Number(r.qty) : 0;
    return r.name.trim() && unit && qty ? { name: r.name.trim(), qty, unit_cents: unit } : null;
  });
  const ship = shipping.trim() ? toCents(shipping) : 0;
  const taxCents = tax.trim() ? toCents(tax) : 0;
  const valid = items.every(Boolean) && ship !== null && taxCents !== null;
  const total = valid ? goodsCents(items as Item[]) + ship! + taxCents! : null;
  const set = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const { data, error } = await supabase().rpc("order_create", { p_with: withName, p_items: items, p_shipping: ship, p_tax: taxCents, p_note: note });
    setBusy(false);
    if (error || !(data as { ok: boolean } | null)?.ok) return setError("The quote could not be sent. Check the amounts and try again.");
    setOpen(false);
    setRows([EMPTY]);
    setShipping("");
    setTax("");
    setNote("");
    onSent();
  }

  const box = "rounded-sm border border-line-strong bg-paper px-2.5 py-2 text-sm text-ink focus:border-matcha focus:outline-none";
  return (
    <div className="border-t border-line p-3">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-matcha px-4 py-1.5 text-sm font-medium text-forest hover:bg-matcha-soft">
          Send a quote
        </button>
      ) : (
        <form onSubmit={send} className="flex flex-col gap-3">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-forest">New quote (USD){test ? " · test mode" : ""}</p>
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_4rem_6rem] gap-2">
              <input value={r.name} onChange={(e) => set(i, "name", e.target.value)} maxLength={120} placeholder="Item, e.g. Ceremonial matcha 1 kg" aria-label="Item" className={`${box} min-w-0`} />
              <input value={r.qty} onChange={(e) => set(i, "qty", e.target.value)} inputMode="numeric" aria-label="Quantity" className={`${box} min-w-0`} />
              <input value={r.price} onChange={(e) => set(i, "price", e.target.value)} inputMode="decimal" placeholder="Price each" aria-label="Price each" className={`${box} min-w-0`} />
            </div>
          ))}
          <div className="flex flex-wrap gap-3 text-xs">
            {rows.length < 20 && <button type="button" onClick={() => setRows([...rows, EMPTY])} className="text-forest underline">Add item</button>}
            {rows.length > 1 && <button type="button" onClick={() => setRows(rows.slice(0, -1))} className="text-ink-faint underline">Remove last</button>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={shipping} onChange={(e) => setShipping(e.target.value)} inputMode="decimal" placeholder="Shipping" aria-label="Shipping" className={`${box} min-w-0`} />
            <input value={tax} onChange={(e) => setTax(e.target.value)} inputMode="decimal" placeholder="Sales tax, if any" aria-label="Sales tax" className={`${box} min-w-0`} />
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={600} rows={2} placeholder="Note (delivery time, terms)" aria-label="Note" className={box} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={!valid || busy} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">
              Send quote{total !== null ? ` · ${money(total)}` : ""}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-xs text-ink-faint underline">Cancel</button>
            {error && <span className="text-sm text-red-700" role="alert">{error}</span>}
          </div>
        </form>
      )}
    </div>
  );
}
