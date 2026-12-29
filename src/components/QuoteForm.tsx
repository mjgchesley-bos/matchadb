"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { usePayConfig } from "@/lib/use-pay";
import { FeeCard } from "@/components/FeeCard";
import { CURRENCIES, currencyOf, goodsCents, isWholeUnit, money, toCents, type Item } from "@/lib/pay-money";

type Row = { name: string; qty: string; price: string; unit: string };
const EMPTY: Row = { name: "", qty: "1", price: "", unit: "" };
const INCOTERMS: [string, string][] = [["", "No trade term"], ["EXW", "EXW · buyer collects"], ["FCA", "FCA · handed to buyer's carrier"], ["FOB", "FOB · loaded on the ship"], ["CIF", "CIF · seller pays freight and insurance"], ["DAP", "DAP · delivered, buyer pays import duty"], ["DDP", "DDP · delivered, duty paid"]];
type Past = { id: string; items: Item[]; shipping_cents: number; tax_cents: number; currency?: string };

// "Send a quote" inside a conversation, for a wholesaler with Stripe connected writing to a café that wrote first.
// The database decides whether the button shows at all (order_quote_slug).
export function QuoteForm({ withName, handle, from, onSent }: { withName: string; handle: string; from: string | null; onSent: () => void }) {
  const { enabled, other, test } = usePayConfig();
  const [stripeOk, setStripeOk] = useState(false);   // has this wholesaler connected Stripe?
  const [route, setRoute] = useState<"stripe" | "other">("other");
  const [instructions, setInstructions] = useState("");
  const [hasCard, setHasCard] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([EMPTY]);
  const [shipping, setShipping] = useState("");
  const [tax, setTax] = useState("");
  const [note, setNote] = useState("");
  const [sample, setSample] = useState(false);
  const [currency, setCurrency] = useState("usd");   // paying on MatchaDB (Stripe) is US dollars only
  const [validDays, setValidDays] = useState("14");
  const [leadDays, setLeadDays] = useState("");
  const [incoterm, setIncoterm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [products, setProducts] = useState<{ name: string; price: string }[]>([]);
  const [last, setLast] = useState<Past | null>(null);

  useEffect(() => {
    if (!enabled && !other) return;
    let live = true;
    void (async () => {
      const sb = supabase();
      const { data, error } = await sb.rpc("order_quote_slug", { p_with: withName });
      if (!live || error || !data) return;
      setAllowed(true);
      const st = enabled ? await sb.from("supplier_payments").select("charges_enabled").maybeSingle() : null;
      const ok = (st?.data as { charges_enabled?: boolean } | null)?.charges_enabled === true;
      if (live) { setStripeOk(ok); setRoute(ok ? "stripe" : "other"); }
      const hint = await sb.rpc("order_sample_hint", { p_with: withName });   // the café asked for a sample: tick it for them
      if (live && hint.data === true) {
        setSample(true);
        // the wholesaler's own sample terms, from their page: one sample at their price
        const own = await sb.from("supplier_owners").select("slug").limit(1).maybeSingle();
        const sl = (own.data as { slug: string } | null)?.slug;
        const pg = sl ? await sb.from("supplier_pages").select("sample_policy, sample_size, sample_price_cents").eq("slug", sl).maybeSingle() : null;
        const t = pg?.data as { sample_policy: string | null; sample_size: string | null; sample_price_cents: number | null } | null;
        if (live && t?.sample_policy === "paid" && t.sample_price_cents) setRows([{ name: `Sample${t.sample_size ? ` (${t.sample_size})` : ""}`.slice(0, 120), qty: "1", price: (t.sample_price_cents / 100).toFixed(2), unit: "" }]), setCurrency("usd");
      }
      // one tap instead of retyping: their listed products, and the last quote to this café
      const [mine, past] = await Promise.all([sb.from("business_products").select("name, price").order("created_at"), sb.rpc("orders_mine")]);
      if (!live) return;
      setProducts((mine.data as { name: string; price: string }[] | null) ?? []);
      const sent = ((past.data as (Past & { side: string; other_handle: string })[] | null) ?? []).filter((o) => o.side === "supplier");
      const asked = from ? sent.find((o) => o.id === from) : undefined;
      setLast(asked ?? sent.find((o) => o.other_handle === handle) ?? null);
      if (asked) {   // arrived from "wants to reorder": ready to check and send
        copy(asked);
        setOpen(true);
      }
    })();
    return () => { live = false; };
  }, [enabled, other, withName, handle, from]);

  function copy(o: Past) {
    const cur = currencyOf(o.currency);
    if (!stripeOnly) setCurrency(cur);
    setRows(o.items.map((i) => ({ name: i.name, qty: String(i.qty), price: isWholeUnit(cur) ? String(Math.round(i.unit_cents / 100)) : (i.unit_cents / 100).toFixed(2), unit: i.unit ?? "" })));
    const amt = (c: number) => (isWholeUnit(cur) ? String(Math.round(c / 100)) : (c / 100).toFixed(2));
    setShipping(o.shipping_cents ? amt(o.shipping_cents) : "");
    setTax(o.tax_cents ? amt(o.tax_cents) : "");
  }
  function addProduct(p: { name: string; price: string }) {
    // a listed price is free text; only a plain amount is carried over
    const cents = toCents(p.price.trim().replace(/^\$/, ""), currency);
    const row = { name: p.name.slice(0, 120), qty: "1", price: cents ? (isWholeUnit(currency) ? String(Math.round(cents / 100)) : (cents / 100).toFixed(2)) : "", unit: "" };
    setRows((r) => (r.length === 1 && !r[0].name.trim() ? [row] : r.length < 20 ? [...r, row] : r));
  }

  if ((!enabled && !other) || !allowed) return null;
  const byOther = route === "other";
  const stripeOnly = route === "stripe";   // paying on MatchaDB is US dollars only
  const cur = stripeOnly ? "usd" : currency;

  const items: (Item | null)[] = rows.map((r) => {
    const unit = toCents(r.price, cur);
    const qty = /^\d{1,4}$/.test(r.qty.trim()) ? Number(r.qty) : 0;
    return r.name.trim() && unit && qty ? { name: r.name.trim(), qty, unit_cents: unit, ...(r.unit.trim() ? { unit: r.unit.trim().slice(0, 24) } : {}) } : null;
  });
  const ship = shipping.trim() ? toCents(shipping, cur) : 0;
  const taxCents = tax.trim() ? toCents(tax, cur) : 0;
  const lead = leadDays.trim() === "" ? null : /^\d{1,3}$/.test(leadDays.trim()) && Number(leadDays) <= 365 ? Number(leadDays) : undefined;
  const valid = items.every(Boolean) && ship !== null && taxCents !== null && lead !== undefined && (!byOther || (instructions.trim().length >= 3 && hasCard));
  const total = valid ? goodsCents(items as Item[]) + ship! + taxCents! : null;
  const set = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const { data, error } = await supabase().rpc("order_create", { p_with: withName, p_items: items, p_shipping: ship, p_tax: taxCents, p_note: note, p_sample: sample, p_route: route, p_instructions: byOther ? instructions : null, p_currency: cur, p_valid_days: Number(validDays), p_lead_days: lead ?? null, p_incoterm: incoterm || null });
    setBusy(false);
    const res = data as { ok: boolean; error?: string } | null;
    if (error || !res?.ok) return setError(res?.error === "sample_size" ? "A sample can be at most about US$100 of goods. Send it as a regular quote instead." : res?.error === "fee_overdue" ? "A MatchaDB fee on an earlier order could not be charged. Update your card for fees, then try again." : res?.error === "shipping_high" ? "Shipping and tax look too high for this order. Put what you charge for the tea in the item lines, and keep shipping to the real cost." : res?.error === "stripe_usd" ? "Paying on MatchaDB is in US dollars only. Choose \"Paid another way\" to quote in another currency." : res?.error === "no_card" ? "Add a card for MatchaDB fees first (above)." : res?.error === "instructions" ? "Write how the café should pay you (bank details, Wise, PayPal, an invoice, anything you use)." : res?.error === "sample_limit" ? "You have already sent this café 3 samples. Send a regular quote instead." : "The quote could not be sent. Check the amounts and try again.");
    setOpen(false);
    setRows([EMPTY]);
    setShipping("");
    setTax("");
    setNote("");
    setSample(false);
    setInstructions("");
    setLeadDays("");
    setIncoterm("");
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
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{sample ? "New sample quote" : "New quote"} ({cur.toUpperCase()}){test ? " · test mode" : ""}</p>
          {(products.length > 0 || last) && (
            <div className="flex flex-wrap gap-2">
              {last && <button type="button" onClick={() => copy(last)} className="rounded-full border border-matcha bg-matcha-soft px-3 py-1 text-xs font-medium text-forest">Same as last time</button>}
              {products.slice(0, 12).map((p, i) => (
                <button key={i} type="button" onClick={() => addProduct(p)} className="max-w-full truncate rounded-full border border-line-strong bg-paper px-3 py-1 text-xs text-ink hover:bg-matcha-soft">+ {p.name}</button>
              ))}
            </div>
          )}
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_4rem_6rem]">
              <input value={r.name} onChange={(e) => set(i, "name", e.target.value)} maxLength={120} placeholder="Item, e.g. Ceremonial matcha 1 kg" aria-label="Item" className={`${box} col-span-2 min-w-0 sm:col-span-1`} />
              <input value={r.unit} onChange={(e) => set(i, "unit", e.target.value)} maxLength={24} placeholder="Unit, e.g. kg" aria-label="Unit" className={`${box} min-w-0`} />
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
            <input value={tax} onChange={(e) => setTax(e.target.value)} inputMode="decimal" placeholder="Tax or VAT, if any" aria-label="Tax" className={`${box} min-w-0`} />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-xs text-ink-muted">Currency
              <select value={cur} disabled={stripeOnly} onChange={(e) => { setCurrency(e.target.value); setRows(rows.map((r) => ({ ...r, price: "" }))); setShipping(""); setTax(""); }} className={box}>
                {(stripeOnly ? ["usd"] : CURRENCIES).map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-muted">Quote valid for
              <select value={validDays} onChange={(e) => setValidDays(e.target.value)} className={box}>
                {[["7", "7 days"], ["14", "14 days"], ["30", "30 days"], ["60", "60 days"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-muted">Ready to ship in (days)
              <input value={leadDays} onChange={(e) => setLeadDays(e.target.value)} inputMode="numeric" maxLength={3} placeholder="Optional" className={box} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-muted">Trade term
              <select value={incoterm} onChange={(e) => setIncoterm(e.target.value)} className={box}>
                {INCOTERMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          </div>
          {stripeOk && other && (
            <div className="flex flex-wrap gap-4 text-sm text-ink" role="radiogroup" aria-label="How the café pays">
              <label className="flex items-center gap-2"><input type="radio" name="route" checked={route === "stripe"} onChange={() => setRoute("stripe")} /> Pay on MatchaDB (Stripe)</label>
              <label className="flex items-center gap-2"><input type="radio" name="route" checked={route === "other"} onChange={() => setRoute("other")} /> Paid another way</label>
            </div>
          )}
          {byOther && (
            <div className="flex flex-col gap-2">
              <FeeCard onChange={setHasCard} />
              <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={600} rows={3} placeholder="How should the café pay you? e.g. bank transfer details, Wise, PayPal, or your own invoice" aria-label="How to pay" className={box} />
              <p className="text-xs text-ink-faint">The café pays you directly, outside MatchaDB. You mark the order paid when the money arrives. MatchaDB's fee (10% of goods) is charged to your card on file when you mark the order paid.</p>
            </div>
          )}
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} className="mt-1" />
            <span>This is a sample (up to about US$100 of goods). No MatchaDB fee.</span>
          </label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={600} rows={2} placeholder="Note (delivery time, terms)" aria-label="Note" className={box} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={!valid || busy} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">
              {sample ? "Send sample quote" : "Send quote"}{total !== null ? ` · ${money(total)}` : ""}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-xs text-ink-faint underline">Cancel</button>
            {error && <span className="text-sm text-red-700" role="alert">{error}</span>}
          </div>
        </form>
      )}
    </div>
  );
}
