import Stripe from "stripe";
import { caller, isTestKey, mayPay, payEnabled, payRpc, stripe } from "@/lib/pay-server";

// A wholesaler says an order paid another way has been paid. MatchaDB's fee is CHARGED TO THEIR CARD ON FILE FIRST; only if that
// works does the order become "paid". So the fee is never left to trust. The amount comes from the database, never the browser.
type Info = { error?: string; number: number; fee_cents: number; customer: string; payment_method: string; livemode: boolean } | null;
export async function POST(req: Request) {
  if (!payEnabled) return Response.json({ ok: false }, { status: 404 });
  const me = await caller(req);
  if (!me || !(await mayPay(me))) return Response.json({ ok: false }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { order?: string; method?: string; reference?: string };
  const order = body.order ?? "";
  const method = (body.method ?? "").trim().slice(0, 80);
  if (!/^[0-9a-f-]{36}$/.test(order) || method.length < 2) return Response.json({ ok: false, error: "input" }, { status: 400 });
  try {
    const info = await payRpc<Info>("pay_markpaid_info", { p_order: order, p_user: me.id });
    if (!info) return Response.json({ ok: false, error: "unavailable" }, { status: 409 });
    if (info.error === "no_card") return Response.json({ ok: false, error: "no_card" }, { status: 409 });
    if (info.livemode !== !isTestKey) return Response.json({ ok: false, error: "unavailable" }, { status: 409 });
    let charge: string | null = null;
    if (info.fee_cents > 0) {
      try {
        const pi = await stripe().paymentIntents.create(
          { amount: info.fee_cents, currency: "usd", customer: info.customer, payment_method: info.payment_method, off_session: true, confirm: true,
            description: `MatchaDB fee, order #${info.number}`, metadata: { order, kind: "fee" } },
          { idempotencyKey: `fee-${order}` },
        );
        if (pi.status !== "succeeded") return Response.json({ ok: false, error: "card" }, { status: 402 });
        charge = pi.id;
      } catch (e) {
        if (e instanceof Stripe.errors.StripeCardError) return Response.json({ ok: false, error: "card" }, { status: 402 });
        throw e;
      }
    }
    const done = await payRpc<boolean>("pay_markpaid_done", { p_order: order, p_user: me.id, p_method: method, p_reference: body.reference ?? "", p_fee: info.fee_cents, p_charge: charge });
    if (!done) {
      // the fee was charged but the order did not update: put the money back rather than keep a fee with no order
      if (charge) await stripe().refunds.create({ payment_intent: charge });
      return Response.json({ ok: false, error: "unavailable" }, { status: 409 });
    }
    return Response.json({ ok: true });
  } catch (e) {
    console.error("pay/mark-paid", e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 502 });
  }
}
