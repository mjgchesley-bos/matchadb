import { caller, mayPay, payEnabled, payRpc, stripe } from "@/lib/pay-server";
import { chargeFee, type FeeInfo } from "@/lib/pay-fee";

// The café says it has paid (or received its order) for an order paid another way. That is enough: MatchaDB's fee is charged
// to the wholesaler's card on file and the order becomes paid, so a wholesaler who never marks anything paid cannot dodge the fee.
// If the card fails the claim is kept and the fee is retried (fee-retry); the café is never shown a card problem.
export async function POST(req: Request) {
  if (!payEnabled) return Response.json({ ok: false }, { status: 404 });
  const me = await caller(req);
  if (!me || !(await mayPay(me))) return Response.json({ ok: false }, { status: 404 });
  const order = ((await req.json().catch(() => ({}))) as { order?: string }).order ?? "";
  if (!/^[0-9a-f-]{36}$/.test(order)) return Response.json({ ok: false }, { status: 400 });
  try {
    const info = await payRpc<FeeInfo | null>("pay_claim_info", { p_order: order, p_user: me.id });
    if (!info) return Response.json({ ok: false, error: "unavailable" }, { status: 409 });
    if (info.error) return Response.json({ ok: true });   // no card on file: recorded as an unpaid fee (fee_unpaid)
    const res = await chargeFee(info, order);
    if (!res.ok) {
      await payRpc("pay_fee_failed", { p_order: order });
      return Response.json({ ok: true });
    }
    const done = await payRpc<boolean>("pay_claim_done", { p_order: order, p_fee: info.fee_cents, p_charge: res.charge });
    if (!done && res.charge) await stripe().refunds.create({ payment_intent: res.charge });
    return Response.json({ ok: true });
  } catch (e) {
    console.error("pay/cafe-paid", e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 502 });
  }
}
