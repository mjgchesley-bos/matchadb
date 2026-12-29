"use client";

import Link from "@/i18n/Link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";
import { payPost, usePayConfig } from "@/lib/use-pay";
import { TERMS_VERSION, addressLines, money, type Address, type Item } from "@/lib/pay-money";
import { AddressForm, addressReady } from "@/components/AddressForm";
import { AgreeTerms } from "@/components/AgreeTerms";
import { FeeCard } from "@/components/FeeCard";
import { trackingNumber, trackingUrl } from "@/lib/tracking";
import { downloadOrdersCsv } from "@/lib/orders-csv";

type Order = {
  id: string; number: number; side: "cafe" | "supplier"; other: string; other_handle: string; items: Item[];
  goods_cents: number; shipping_cents: number; tax_cents: number; total_cents: number; fee_cents: number | null; is_sample?: boolean;
  currency?: string; valid_until?: string | null; lead_days?: number | null; incoterm?: string | null;
  pay_route?: "stripe" | "other"; pay_instructions?: string | null; pay_method?: string | null; pay_reference?: string | null; fee_state?: string | null; cafe_paid_claim_at?: string | null; dispute_at?: string | null;
  note: string | null; status: string; tracking: string | null; created_at: string; ship_to: Address | null; reorder_asked_at: string | null;
};

const STATUS: Record<string, string> = {
  sent: "Awaiting payment", accepted: "Accepted, awaiting payment", processing: "Payment processing", paid: "Paid", failed: "Payment failed", shipped: "Shipped",
  refunded: "Refunded", declined: "Declined by café", cancelled: "Withdrawn",
};
const TERM: Record<string, string> = { EXW: "EXW (buyer collects)", FCA: "FCA (handed to buyer's carrier)", FOB: "FOB (loaded on the ship)", CIF: "CIF (seller pays freight and insurance)", DAP: "DAP (delivered, buyer pays import duty)", DDP: "DDP (delivered, duty paid)" };
// a quote nobody has accepted or paid before its date can no longer be (the database refuses it too)
const expired = (o: { status: string; valid_until?: string | null }) => (o.status === "sent" || o.status === "failed") && !!o.valid_until && Date.parse(o.valid_until) < Date.now();

// Quotes and orders, for the café and for the wholesaler (supabase/orders.sql). Paying happens on Stripe; an order only
// reads "Paid" once Stripe has told the server.
export function OrdersClient() {
  const { user, ready, signIn } = useAuth();
  const { enabled, other, test } = usePayConfig();
  const uid = user?.id ?? null;
  const retried = useRef(false);
  const search = useSearchParams();
  const focus = search.get("id");
  const justPaid = search.get("paid") === "1";
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [tracking, setTracking] = useState<Record<string, string>>({});
  const [asked, setAsked] = useState<string | null>(null);
  const [agreed, setAgreed] = useState<Record<string, boolean>>({});
  const [address, setAddress] = useState<Record<string, Address>>({});
  const [method, setMethod] = useState<Record<string, string>>({});
  const [reference, setReference] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const { data, error } = await supabase().rpc("orders_mine");
    const list = error ? [] : ((data as Order[]) ?? []);
    setOrders(list);
    // a MatchaDB fee that failed to charge earlier (card declined) is retried whenever a wholesaler opens their orders
    if (list.some((o) => o.side === "supplier" && o.fee_state === "failed") && !retried.current) {
      retried.current = true;
      void payPost("/api/pay/fee-retry", {}).then(() => supabase().rpc("orders_mine")).then((r) => r?.data && setOrders(r.data as Order[]));
    }
  }, []);
  useEffect(() => {
    if (!uid) return;
    void load();
    const t = setInterval(() => void load(), justPaid ? 4000 : 30000);
    return () => clearInterval(t);
  }, [uid, load, justPaid]);

  if (!ready) return null;
  if (!user) {
    return (
      <div className="mt-6">
        <p className="text-ink-muted">Sign in to see your quotes and orders.</p>
        <button type="button" onClick={() => signIn()} className="mt-4 rounded-full bg-matcha px-5 py-2.5 text-sm font-medium text-paper hover:bg-forest">Sign in</button>
      </div>
    );
  }
  if (!orders) return null;
  if (!orders.length) return <p className="mt-6 text-ink-muted">No quotes or orders yet.</p>;

  // the address on this order, else the last one this café used
  const lastAddress = orders.find((o) => o.side === "cafe" && o.ship_to)?.ship_to ?? null;
  const addressFor = (o: Order): Address => address[o.id] ?? o.ship_to ?? lastAddress ?? { name: "", line1: "", line2: "", city: "", state: "", postal: "", country: "US" };
  async function pay(o: Order) {
    setBusy(o.id);
    setError(null);
    const saved = await supabase().rpc("order_set_address", { p_id: o.id, p_addr: addressFor(o) });
    if (saved.error || !saved.data) {
      setBusy(null);
      return setError({ id: o.id, text: "Please check the delivery address." });
    }
    const r = await payPost<{ ok: boolean; url?: string; error?: string }>("/api/pay/checkout", { order: o.id, terms: TERMS_VERSION });
    if (r?.url) return window.location.assign(r.url);
    setBusy(null);
    setError({ id: o.id, text: r?.error === "already_paying" ? "A payment for this order is already going through." : "Payment could not be started. Please try again." });
  }
  // "paid another way": the café accepts (and gives an address), the wholesaler marks it paid when the money arrives
  async function accept(o: Order) {
    setBusy(o.id);
    setError(null);
    const sb = supabase();
    const saved = await sb.rpc("order_set_address", { p_id: o.id, p_addr: addressFor(o) });
    const agreedRes = saved.data ? await sb.rpc("terms_accept", { p_version: TERMS_VERSION, p_context: `order:${o.id}` }) : null;
    const ok = saved.data && agreedRes?.data ? await sb.rpc("order_accept", { p_id: o.id }) : null;
    setBusy(null);
    if (!ok || ok.error || !ok.data) setError({ id: o.id, text: "That did not work. Please check the delivery address and try again." });
    await load();
  }
  // marking paid charges MatchaDB's fee to the card on file first; a full refund returns it
  async function markPaid(o: Order) {
    setBusy(o.id);
    setError(null);
    const r = await payPost<{ ok: boolean; error?: string }>("/api/pay/mark-paid", { order: o.id, method: method[o.id] ?? "", reference: reference[o.id] ?? "" });
    setBusy(null);
    if (!r?.ok) setError({ id: o.id, text: r?.error === "card" ? "Your card for MatchaDB fees was declined, so the order was not marked paid. Change the card and try again." : r?.error === "no_card" ? "Add a card for MatchaDB fees first." : "That did not work. Please reload and try again." });
    await load();
  }
  // the café says it has paid / received: that alone charges the wholesaler's fee and marks the order paid
  async function cafePaid(o: Order) {
    setBusy(o.id);
    setError(null);
    const r = await payPost<{ ok: boolean }>("/api/pay/cafe-paid", { order: o.id });
    setBusy(null);
    if (!r?.ok) setError({ id: o.id, text: "That did not work. Please reload and try again." });
    await load();
  }
  async function refundOther(o: Order) {
    setBusy(o.id);
    setError(null);
    const r = await payPost<{ ok: boolean }>("/api/pay/fee-refund", { order: o.id });
    setBusy(null);
    if (!r?.ok) setError({ id: o.id, text: "That did not work. Please reload and try again." });
    await load();
  }
  async function act(o: Order, fn: "order_close" | "order_shipped" | "order_reorder" | "order_dispute") {
    setBusy(o.id);
    setError(null);
    const args = fn === "order_shipped" ? { p_id: o.id, p_tracking: tracking[o.id] ?? "" } : { p_id: o.id };
    const { data, error } = await supabase().rpc(fn, args);
    setBusy(null);
    if (error || !data) setError({ id: o.id, text: "That did not work. Please reload and try again." });
    else if (fn === "order_reorder") setAsked(o.id);
    await load();
  }

  const main = "rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50";
  const sorted = focus ? [...orders].sort((a, b) => Number(b.id === focus) - Number(a.id === focus)) : orders;

  return (
    <div className="mt-6 flex flex-col gap-5">
      {test && enabled && <p className="text-sm text-ink-muted">Test mode: no real money moves.</p>}
      {other && orders.some((o) => o.side === "supplier") && <FeeCard />}
      <p className="text-sm text-ink-muted"><button type="button" onClick={() => downloadOrdersCsv(orders)} className="underline hover:text-matcha">Download all orders as a spreadsheet (CSV)</button> for your accounting software.</p>
      {orders.some((o) => o.side === "cafe") && <p className="text-sm text-ink-muted"><Link href="/how-ordering-works" className="underline hover:text-matcha">How ordering works</Link></p>}
      {sorted.map((o) => (
        <article key={o.id} className={`rounded-sm border bg-paper-raised ${o.id === focus ? "border-matcha" : "border-line"}`}>
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="text-sm font-medium text-ink">
              {o.side === "cafe" ? "From " : "To "}
              <Link href={`/messages?with=${encodeURIComponent(o.other_handle)}`} className="underline hover:text-matcha">{o.other}</Link>
              <span className="ml-2 font-mono text-xs text-ink-faint">{o.is_sample ? "Sample · " : ""}#{o.number} · {new Date(o.created_at).toLocaleDateString("en-US", { dateStyle: "medium" })}</span>
            </p>
            <span className="rounded-full border border-line-strong px-3 py-0.5 font-mono text-xs uppercase tracking-wider text-forest">
              {justPaid && o.id === focus && o.status === "sent" ? "Confirming payment…" : (expired(o) ? "Quote expired" : (STATUS[o.status] ?? o.status))}
            </span>
          </header>
          <div className="px-4 py-3 text-sm text-ink">
            <ul className="divide-y divide-line">
              {o.items.map((i, n) => (
                <li key={n} className="flex justify-between gap-3 py-1.5">
                  <span className="min-w-0 break-words">{i.qty} × {i.name}{i.unit ? ` (${i.unit})` : ""}</span>
                  <span className="tabular-nums">{money(i.qty * i.unit_cents, o.currency)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-2 flex flex-col gap-0.5 border-t border-line-strong pt-2 tabular-nums">
              {o.shipping_cents > 0 && <div className="flex justify-between text-ink-muted"><dt>Shipping</dt><dd>{money(o.shipping_cents, o.currency)}</dd></div>}
              {o.tax_cents > 0 && <div className="flex justify-between text-ink-muted"><dt>Tax</dt><dd>{money(o.tax_cents, o.currency)}</dd></div>}
              <div className="flex justify-between font-semibold"><dt>Total</dt><dd>{money(o.total_cents, o.currency)}</dd></div>
              {o.side === "supplier" && o.fee_cents !== null && <div className="flex justify-between text-ink-faint"><dt>{o.status === "refunded" ? "MatchaDB fee (returned)" : o.pay_route === "other" ? "MatchaDB fee (charged to your card)" : "MatchaDB fee"}</dt><dd>{money(o.fee_cents, o.currency)}</dd></div>}
            </dl>
            {(o.lead_days !== null && o.lead_days !== undefined) || o.incoterm || (o.valid_until && (o.status === "sent" || o.status === "failed")) ? (
              <p className="mt-2 break-words text-ink-muted">
                {[
                  o.lead_days !== null && o.lead_days !== undefined ? `Ready to ship in ${o.lead_days} ${o.lead_days === 1 ? "day" : "days"}` : "",
                  o.incoterm ? `Trade term: ${TERM[o.incoterm] ?? o.incoterm}` : "",
                  o.valid_until && (o.status === "sent" || o.status === "failed") ? (expired(o) ? `Expired ${new Date(o.valid_until).toLocaleDateString("en-US", { dateStyle: "medium" })}` : `Valid until ${new Date(o.valid_until).toLocaleDateString("en-US", { dateStyle: "medium" })}`) : "",
                ].filter(Boolean).join(" · ")}
              </p>
            ) : null}
            {expired(o) && o.side === "cafe" && <p className="mt-2 rounded-sm border border-line-strong bg-paper px-3 py-2 text-ink-muted">This quote has expired. Ask {o.other} for a new one; prices and stock may have changed.</p>}
            {o.note && <p className="mt-2 whitespace-pre-wrap break-words text-ink-muted">{o.note}</p>}
            {o.pay_route === "other" && o.pay_instructions && !["refunded", "declined", "cancelled"].includes(o.status) && (
              <p className="mt-3 whitespace-pre-wrap break-words rounded-sm border border-line-strong bg-paper px-3 py-2 text-ink-muted">
                <span className="font-medium text-ink">{o.side === "cafe" ? `How to pay ${o.other} (outside MatchaDB): ` : "How you asked to be paid: "}</span>{o.pay_instructions}
              </p>
            )}
            {o.pay_route === "other" && o.pay_method && (
              <p className="mt-2 break-words text-ink-muted"><span className="font-medium text-ink">Paid by:</span> {o.pay_method}{o.pay_reference ? ` · ${o.pay_reference}` : ""}</p>
            )}
            {o.ship_to && o.status !== "sent" && o.status !== "failed" && (
              <p className="mt-2 break-words text-ink-muted"><span className="font-medium text-ink">Deliver to:</span> {addressLines(o.ship_to).join(" · ")}</p>
            )}
            {o.side === "supplier" && o.reorder_asked_at && (
              <p className="mt-3 flex flex-wrap items-center gap-3 rounded-sm border border-matcha bg-matcha-soft px-3 py-2">
                <span className="font-medium text-forest">{o.other} wants to reorder.</span>
                <Link href={`/messages?with=${encodeURIComponent(o.other_handle)}&quote=${o.id}`} className={main}>Review and send quote</Link>
              </p>
            )}
            {o.tracking && (
              <p className="mt-2 break-words text-ink-muted">
                Tracking: {o.tracking}
                {trackingNumber(o.tracking) && (
                  <> · <a href={trackingUrl(trackingNumber(o.tracking)!)} target="_blank" rel="noopener noreferrer" className="text-forest underline">Track this parcel</a></>
                )}
              </p>
            )}

            {o.side === "cafe" && !expired(o) && (o.pay_route === "other" ? other : enabled) && (o.status === "sent" || o.status === "failed") && (
              <div className="mt-3 flex flex-col gap-3">
                <AddressForm value={addressFor(o)} onChange={(a) => setAddress({ ...address, [o.id]: a })} />
                <AgreeTerms checked={!!agreed[o.id]} onChange={(v) => setAgreed({ ...agreed, [o.id]: v })}>
                  {o.pay_route === "other"
                    ? `This purchase is from ${o.other}, not MatchaDB. MatchaDB does not process this payment. ${o.other} is responsible for the goods, delivery, payment and refunds.`
                    : `This purchase is from ${o.other}, not MatchaDB. ${o.other} is responsible for the goods, delivery and refunds.`}
                </AgreeTerms>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {o.side === "cafe" && !expired(o) && o.pay_route !== "other" && enabled && (o.status === "sent" || o.status === "failed") && (
                <button type="button" disabled={busy === o.id || !agreed[o.id] || !addressReady(addressFor(o))} onClick={() => void pay(o)} className={main}>Accept and pay {money(o.total_cents, o.currency)}</button>
              )}
              {o.side === "cafe" && !expired(o) && o.pay_route === "other" && other && o.status === "sent" && (
                <button type="button" disabled={busy === o.id || !agreed[o.id] || !addressReady(addressFor(o))} onClick={() => void accept(o)} className={main}>Accept quote · {money(o.total_cents, o.currency)}</button>
              )}
              {o.side === "supplier" && o.pay_route === "other" && o.status === "accepted" && (
                <>
                  <input value={method[o.id] ?? ""} onChange={(e) => setMethod({ ...method, [o.id]: e.target.value })} maxLength={80} placeholder="Paid by (e.g. Wise, bank transfer)" aria-label="How you were paid" className="min-w-0 flex-1 rounded-sm border border-line-strong bg-paper px-2.5 py-2 text-sm" />
                  <input value={reference[o.id] ?? ""} onChange={(e) => setReference({ ...reference, [o.id]: e.target.value })} maxLength={120} placeholder="Reference (optional)" aria-label="Payment reference" className="min-w-0 flex-1 rounded-sm border border-line-strong bg-paper px-2.5 py-2 text-sm" />
                  <button type="button" disabled={busy === o.id || (method[o.id] ?? "").trim().length < 2} onClick={() => void markPaid(o)} className={main}>Mark paid (charges MatchaDB&apos;s fee)</button>
                </>
              )}
              {o.side === "cafe" && o.pay_route === "other" && o.status === "accepted" && (
                o.cafe_paid_claim_at ? (
                  <span className="text-sm text-forest" role="status">You told {o.other} you have paid.</span>
                ) : (
                  <>
                    <button type="button" disabled={busy === o.id} onClick={() => void cafePaid(o)} className="rounded-full border border-matcha px-4 py-1.5 text-sm font-medium text-forest hover:bg-matcha-soft">I have paid</button>
                    <button type="button" disabled={busy === o.id} onClick={() => void cafePaid(o)} className="text-xs text-ink-faint underline">I received my order</button>
                  </>
                )
              )}
              {o.side === "supplier" && o.pay_route === "other" && o.status === "accepted" && o.cafe_paid_claim_at && (
                <span className="basis-full text-sm font-medium text-forest">{o.other} says it has paid. Check your account, then mark the order paid.</span>
              )}
              {o.side === "supplier" && o.pay_route === "other" && o.cafe_paid_claim_at && !o.dispute_at && (o.status === "accepted" || o.status === "paid") && (
                <button type="button" disabled={busy === o.id} onClick={() => void act(o, "order_dispute")} className="text-xs text-ink-faint underline">I was not paid</button>
              )}
              {o.side === "supplier" && o.dispute_at && <span className="basis-full text-xs text-ink-faint">You said you were not paid. MatchaDB will review this.</span>}
              {o.side === "supplier" && o.pay_route === "other" && (o.status === "paid" || o.status === "shipped") && (
                <button type="button" disabled={busy === o.id} onClick={() => void refundOther(o)} className="text-xs text-ink-faint underline">Refunded in full</button>
              )}
              {(o.status === "sent" || o.status === "failed" || o.status === "accepted") && (
                <button type="button" disabled={busy === o.id} onClick={() => void act(o, "order_close")} className="text-xs text-ink-faint underline">
                  {o.side === "cafe" ? "Decline" : "Withdraw quote"}
                </button>
              )}
              {o.side === "supplier" && o.status === "paid" && (
                <>
                  <input value={tracking[o.id] ?? ""} onChange={(e) => setTracking({ ...tracking, [o.id]: e.target.value })} maxLength={200} placeholder="Carrier and tracking number (optional)" aria-label="Tracking number" className="min-w-0 flex-1 rounded-sm border border-line-strong bg-paper px-2.5 py-2 text-sm" />
                  <button type="button" disabled={busy === o.id} onClick={() => void act(o, "order_shipped")} className={main}>Mark shipped</button>
                </>
              )}
              {o.side === "cafe" && (o.status === "paid" || o.status === "shipped") &&
                (asked === o.id ? (
                  <span className="text-sm text-forest" role="status">Reorder request sent.</span>
                ) : (
                  <button type="button" disabled={busy === o.id} onClick={() => void act(o, "order_reorder")} className="rounded-full border border-matcha px-4 py-1.5 text-sm font-medium text-forest hover:bg-matcha-soft">Reorder</button>
                ))}
              {error?.id === o.id && <span className="text-sm text-red-700" role="alert">{error.text}</span>}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
