import { caller, isTestKey, mayPay } from "@/lib/pay-server";

// Whether to show anything about payments at all. No secrets, only two yes/no answers.
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const me = await caller(req);
  const enabled = await mayPay(me);
  // the "paid another way" route has its own switch in the database (orders_switch), independent of Stripe
  const other = me ? ((await me.sb.rpc("orders_other_on")).data === true) : false;
  return Response.json({ enabled, other, test: enabled && isTestKey }, { headers: { "Cache-Control": "private, no-store" } });
}
