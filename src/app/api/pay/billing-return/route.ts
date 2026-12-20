import { SITE, isTestKey, payEnabled, payRpc, stripe } from "@/lib/pay-server";

// Stripe sends the wholesaler back here after they saved a card. The session id is checked with Stripe, and only a customer
// that MatchaDB itself created for a wholesaler (supplier_billing) can receive the card.
export const dynamic = "force-dynamic";
type Billing = { slug: string; stripe_customer: string } | null;
export async function GET(req: Request) {
  const back = (q: string) => Response.redirect(`${SITE}/orders?${q}`, 303);
  if (!payEnabled) return back("card=0");
  const id = new URL(req.url).searchParams.get("session_id") ?? "";
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return back("card=0");
  try {
    const session = await stripe().checkout.sessions.retrieve(id, { expand: ["setup_intent.payment_method"] });
    const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
    const si = session.setup_intent && typeof session.setup_intent !== "string" ? session.setup_intent : null;
    const pm = si?.payment_method && typeof si.payment_method !== "string" ? si.payment_method : null;
    if (session.mode !== "setup" || session.status !== "complete" || !customer || !pm || si?.status !== "succeeded") return back("card=0");
    const b = await payRpc<Billing>("pay_billing_by_customer", { p_customer: customer });
    if (!b) return back("card=0");
    await payRpc("pay_billing_set", { p_slug: b.slug, p_customer: customer, p_pm: pm.id, p_brand: pm.card?.brand ?? null, p_last4: pm.card?.last4 ?? null, p_live: !isTestKey });
    return back("card=1");
  } catch (e) {
    console.error("pay/billing-return", e instanceof Error ? e.message : e);
    return back("card=0");
  }
}
