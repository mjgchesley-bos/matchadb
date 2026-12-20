import { caller, mayPay, payEnabled, payRpc, stripe } from "@/lib/pay-server";

// A wholesaler refunded the café in full for an order paid another way: MatchaDB's fee goes back to their card.
// (Partial refunds and chargebacks do not return the fee.)
type Info = { number: number; charge: string | null; fee_cents: number } | null;
export async function POST(req: Request) {
  if (!payEnabled) return Response.json({ ok: false }, { status: 404 });
  const me = await caller(req);
  if (!me || !(await mayPay(me))) return Response.json({ ok: false }, { status: 404 });
  const order = ((await req.json().catch(() => ({}))) as { order?: string }).order ?? "";
  if (!/^[0-9a-f-]{36}$/.test(order)) return Response.json({ ok: false }, { status: 400 });
  try {
    const info = await payRpc<Info>("pay_feerefund_info", { p_order: order, p_user: me.id });
    if (!info) return Response.json({ ok: false, error: "unavailable" }, { status: 409 });
    if (info.charge && info.fee_cents > 0) await stripe().refunds.create({ payment_intent: info.charge }, { idempotencyKey: `fee-refund-${order}` });
    const done = await payRpc<boolean>("pay_feerefund_done", { p_order: order, p_user: me.id });
    return Response.json({ ok: !!done });
  } catch (e) {
    console.error("pay/fee-refund", e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 502 });
  }
}
