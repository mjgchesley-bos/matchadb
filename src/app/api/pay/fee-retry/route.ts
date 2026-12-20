import { caller, mayPay, payEnabled, payRpc, stripe } from "@/lib/pay-server";
import { chargeFee, type FeeInfo } from "@/lib/pay-fee";

// A wholesaler's fee failed to charge earlier (card declined or missing). Called whenever they open Orders or change the card.
export async function POST(req: Request) {
  if (!payEnabled) return Response.json({ ok: false }, { status: 404 });
  const me = await caller(req);
  if (!me || !(await mayPay(me))) return Response.json({ ok: false }, { status: 404 });
  try {
    const ids = await payRpc<string[]>("pay_fees_failed", { p_user: me.id });
    let cleared = 0;
    for (const order of ids) {
      const info = await payRpc<FeeInfo | null>("pay_retry_info", { p_order: order, p_user: me.id });
      if (!info || info.error) continue;
      const res = await chargeFee(info, order);
      if (!res.ok) continue;
      const done = await payRpc<boolean>("pay_claim_done", { p_order: order, p_fee: info.fee_cents, p_charge: res.charge });
      if (done) cleared++;
      else if (res.charge) await stripe().refunds.create({ payment_intent: res.charge });
    }
    return Response.json({ ok: true, pending: ids.length - cleared });
  } catch (e) {
    console.error("pay/fee-retry", e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 502 });
  }
}
