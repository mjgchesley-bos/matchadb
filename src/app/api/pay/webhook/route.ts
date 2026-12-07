import type Stripe from "stripe";
import { WEBHOOK_SECRET, payEnabled, payRpc, stripe } from "@/lib/pay-server";

// Stripe tells us what really happened (a Connect webhook: events on wholesalers' accounts). This is the ONLY way an order
// becomes paid. The signature is checked, and the database checks the session, account and amount again.
export async function POST(req: Request) {
  if (!payEnabled) return new Response("off", { status: 404 });
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", WEBHOOK_SECRET);
  } catch {
    return new Response("bad signature", { status: 400 });
  }
  const account = event.account ?? "";
  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.async_payment_failed": {
        const s = event.data.object;
        // a bank payment "completes" days before the money arrives: that is processing, not paid
        const outcome = event.type === "checkout.session.async_payment_failed" ? "failed" : s.payment_status === "paid" ? "paid" : "processing";
        const intent = typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? null);
        const result = await payRpc<string>("pay_session_event", { p_session: s.id, p_account: account, p_amount: s.amount_total, p_intent: intent, p_outcome: outcome });
        if (!["ok", "already", "ignored", "unknown_session"].includes(result)) console.error("pay/webhook refused", result, s.id);
        break;
      }
      case "charge.refunded": {
        const c = event.data.object;
        const intent = typeof c.payment_intent === "string" ? c.payment_intent : c.payment_intent?.id;
        if (!c.refunded) break;   // full refunds only
        // a fully refunded sale gives MatchaDB's fee back to the wholesaler (/terms#orders); a failure here makes Stripe retry
        const feeId = typeof c.application_fee === "string" ? c.application_fee : c.application_fee?.id;
        if (feeId) {
          const fee = await stripe().applicationFees.retrieve(feeId);
          if (!fee.refunded) await stripe().applicationFees.createRefund(feeId, {}, { idempotencyKey: `fee-back-${feeId}` });
        }
        if (intent) await payRpc("pay_refunded", { p_intent: intent, p_account: account });
        break;
      }
      case "account.updated": {
        const a = event.data.object;
        await payRpc("pay_account_update", { p_account: a.id, p_charges: !!a.charges_enabled, p_details: !!a.details_submitted });
        break;
      }
    }
  } catch (e) {
    console.error("pay/webhook", e instanceof Error ? e.message : e);
    return new Response("try again", { status: 500 });   // Stripe retries
  }
  return Response.json({ received: true });
}
