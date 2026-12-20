import { SITE, caller, isTestKey, mayPay, payEnabled, payRpc, stripe } from "@/lib/pay-server";

// A wholesaler puts a card on file for MatchaDB's fee (Stripe Checkout in "setup" mode on MatchaDB's own Stripe account).
// This is only ever used to charge MatchaDB's fee on orders paid another way. The card number never touches our site.
type Billing = { stripe_customer: string; payment_method: string | null } | null;
export async function POST(req: Request) {
  if (!payEnabled) return Response.json({ ok: false }, { status: 404 });
  const me = await caller(req);
  if (!me || !(await mayPay(me))) return Response.json({ ok: false }, { status: 404 });
  try {
    const slug = await payRpc<string | null>("pay_supplier_slug", { p_user: me.id });
    if (!slug) return Response.json({ ok: false, error: "not_wholesaler" }, { status: 403 });
    let b = await payRpc<Billing>("pay_billing_get", { p_slug: slug });
    let customer = b?.stripe_customer;
    if (!customer) {
      const c = await stripe().customers.create({ email: me.email, metadata: { slug, purpose: "matchadb_fees" } });
      customer = c.id;
      await payRpc("pay_billing_set", { p_slug: slug, p_customer: customer, p_pm: null, p_brand: null, p_last4: null, p_live: !isTestKey });
    }
    const session = await stripe().checkout.sessions.create({
      mode: "setup",
      currency: "usd",
      customer,
      success_url: `${SITE}/api/pay/billing-return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE}/orders`,
    });
    return Response.json({ ok: true, url: session.url });
  } catch (e) {
    console.error("pay/billing-setup", e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 502 });
  }
}
