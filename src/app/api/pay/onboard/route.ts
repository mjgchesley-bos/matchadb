import { SITE, caller, isTestKey, mayPay, payEnabled, payRpc, stripe } from "@/lib/pay-server";
import { TERMS_VERSION } from "@/lib/pay-money";

// A wholesaler connects its own Stripe account (full dashboard: Stripe collects its identity and bank details, it gets its own
// dashboard, and it is the seller). POST {slug} returns a Stripe link; {slug, check: true} re-reads the account's status.
export async function POST(req: Request) {
  if (!payEnabled) return Response.json({ ok: false }, { status: 404 });
  const me = await caller(req);
  if (me && !(await mayPay(me))) return Response.json({ ok: false }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { slug?: string; check?: boolean; terms?: string };
  const slug = body.slug ?? "";
  if (!me || !/^[a-z0-9-]{2,80}$/.test(slug)) return Response.json({ ok: false }, { status: 400 });
  const { data: own } = await me.sb.from("supplier_owners").select("slug").eq("slug", slug).eq("user_id", me.id).maybeSingle();
  if (!own) return Response.json({ ok: false }, { status: 403 });
  try {
    const row = await payRpc<{ stripe_account: string; livemode: boolean } | null>("pay_account_get", { p_slug: slug });
    // a test account means nothing to a live key and the other way round
    let account = row && row.livemode === !isTestKey ? row.stripe_account : null;
    if (body.check) {
      if (!account) return Response.json({ ok: true, ready: false });
      const a = await stripe().accounts.retrieve(account);
      await payRpc("pay_account_set", { p_slug: slug, p_account: account, p_charges: !!a.charges_enabled, p_details: !!a.details_submitted, p_live: !isTestKey });
      return Response.json({ ok: true, ready: !!a.charges_enabled });
    }
    // no Stripe link without a recorded "I agree"
    if (body.terms !== TERMS_VERSION) return Response.json({ ok: false, error: "terms" }, { status: 400 });
    const agreed = await me.sb.rpc("terms_accept", { p_version: TERMS_VERSION, p_context: `connect:${slug}` });
    if (agreed.error || !agreed.data) throw new Error("terms not recorded");
    if (!account) {
      // Accounts v2 (Stripe refuses the older call for new platforms). The same arrangement as a "standard" account: the wholesaler
      // gets Stripe's full dashboard, and Stripe collects its own fees and carries the losses. US only, like the quotes (US dollars).
      const a = await stripe().v2.core.accounts.create({
        contact_email: me.email,
        dashboard: "full",
        identity: { country: "us" },
        configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
        defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
        metadata: { matchadb_slug: slug },
      });
      account = a.id;
      await payRpc("pay_account_set", { p_slug: slug, p_account: account, p_charges: false, p_details: false, p_live: !isTestKey });
    }
    const link = await stripe().accountLinks.create({ account, type: "account_onboarding", refresh_url: `${SITE}/business?payments=again`, return_url: `${SITE}/business?payments=done` });
    return Response.json({ ok: true, url: link.url });
  } catch (e) {
    console.error("pay/onboard", e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 502 });
  }
}
