import { SITE, caller, isTestKey, mayPay, payEnabled, payRpc, stripe } from "@/lib/pay-server";
import { TERMS_VERSION, checkoutLines, stripeAmount, type Address, type Item } from "@/lib/pay-money";

type Info = { number: number; items: Item[]; shipping_cents: number; tax_cents: number; total_cents: number; currency?: string; fee_cents: number; stripe_account: string; livemode: boolean; ship_to: Address | null; open_sessions: string[] };

// The café pays a quote: a Stripe Checkout page made ON the wholesaler's account, with MatchaDB's fee taken from it.
// Every amount comes from the database; the browser only says which order.
export async function POST(req: Request) {
  if (!payEnabled) return Response.json({ ok: false }, { status: 404 });
  const me = await caller(req);
  if (me && !(await mayPay(me))) return Response.json({ ok: false }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { order?: string; terms?: string };
  const order = body.order ?? "";
  if (!me || !/^[0-9a-f-]{36}$/.test(order)) return Response.json({ ok: false }, { status: 400 });
  if (body.terms !== TERMS_VERSION) return Response.json({ ok: false, error: "terms" }, { status: 400 });
  try {
    const info = await payRpc<Info | null>("pay_checkout_info", { p_order: order, p_user: me.id });
    if (!info || info.livemode !== !isTestKey) return Response.json({ ok: false, error: "unavailable" }, { status: 409 });
    if (!info.ship_to) return Response.json({ ok: false, error: "address" }, { status: 409 });
    const to = info.ship_to;
    const agreed = await me.sb.rpc("terms_accept", { p_version: TERMS_VERSION, p_context: `pay:${order}` });
    if (agreed.error || !agreed.data) throw new Error("terms not recorded");
    const on = { stripeAccount: info.stripe_account };
    // never two payable pages for one order: close the earlier ones first
    for (const id of info.open_sessions) {
      const s = await stripe().checkout.sessions.retrieve(id, {}, on);
      if (s.status === "complete") return Response.json({ ok: false, error: "already_paying" }, { status: 409 });
      if (s.status === "open") await stripe().checkout.sessions.expire(id, {}, on);
    }
    const session = await stripe().checkout.sessions.create(
      {
        mode: "payment",
        line_items: checkoutLines(info.items, info.shipping_cents, info.tax_cents, info.currency ?? "usd"),
        payment_intent_data: { description: `MatchaDB order #${info.number}`, metadata: { order },
          shipping: { name: to.name, address: { line1: to.line1, line2: to.line2 ?? undefined, city: to.city, state: to.state ?? undefined, postal_code: to.postal, country: to.country } }, ...(info.fee_cents > 0 ? { application_fee_amount: stripeAmount(info.fee_cents, info.currency ?? "usd") } : {}) },
        metadata: { order },
        customer_email: me.email,
        success_url: `${SITE}/orders?id=${order}&paid=1`,
        cancel_url: `${SITE}/orders?id=${order}`,
      },
      on,
    );
    await payRpc("pay_session_add", { p_order: order, p_session: session.id, p_amount: info.total_cents, p_fee: info.fee_cents });
    return Response.json({ ok: true, url: session.url });
  } catch (e) {
    console.error("pay/checkout", e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 502 });
  }
}
