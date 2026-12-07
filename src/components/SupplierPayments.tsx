"use client";

import Link from "@/i18n/Link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";
import { payPost, usePayConfig } from "@/lib/use-pay";
import { TERMS_VERSION } from "@/lib/pay-money";
import { AgreeTerms } from "@/components/AgreeTerms";

// On a wholesaler's business page: connect Stripe so cafés can pay quotes here. Hidden until payments are set up on the site.
export function SupplierPayments() {
  const { enabled, test } = usePayConfig();
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [slug, setSlug] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "none" | "unfinished" | "ready">("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    if (!enabled || !uid) return;
    let live = true;
    void (async () => {
      const own = await supabase().from("supplier_owners").select("slug").eq("user_id", uid).limit(1).maybeSingle();
      const s = (own.data as { slug: string } | null)?.slug;
      if (!s || !live) return;
      setSlug(s);
      // back from Stripe: read the account's status again
      if (new URLSearchParams(window.location.search).has("payments")) await payPost("/api/pay/onboard", { slug: s, check: true });
      const { data } = await supabase().from("supplier_payments").select("charges_enabled, livemode").eq("slug", s).maybeSingle();
      const found = data as { charges_enabled: boolean; livemode: boolean } | null;
      // a test connection does not count once payments are live, and the other way round
      const row = found && found.livemode === !test ? found : null;
      if (live) setState(!row ? "none" : row.charges_enabled ? "ready" : "unfinished");
    })();
    return () => { live = false; };
  }, [enabled, test, uid]);

  if (!enabled || !slug || state === "loading") return null;

  async function connect() {
    setBusy(true);
    setError(false);
    const r = await payPost<{ ok: boolean; url?: string }>("/api/pay/onboard", { slug, terms: TERMS_VERSION });
    if (r?.url) window.location.assign(r.url);
    else {
      setBusy(false);
      setError(true);
    }
  }

  return (
    <section className="mt-8 rounded-sm border border-line bg-paper-raised p-5">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Payments{test ? " · test mode" : ""}</p>
      {state === "ready" ? (
        <>
          <p className="mt-2 text-sm text-ink">Your Stripe account is connected. When a café writes to you, use &ldquo;Send a quote&rdquo; in the conversation.</p>
          <p className="mt-3 text-sm"><Link href="/orders" className="font-medium text-forest underline">Your orders</Link></p>
        </>
      ) : (
        <>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted">
            Connect Stripe to send quotes that cafés can pay here. You are the seller: the money goes to your Stripe account, and refunds and disputes are handled there.
            MatchaDB takes 10% of the goods (not shipping or tax) during the first 12 months a café buys from you.
          </p>
          <div className="mt-3 max-w-2xl">
            <AgreeTerms checked={agreed} onChange={setAgreed}>
              As the seller we are responsible for our products and sales, and the 10% fee is taken from each payment and returned only if we refund the order in full.
            </AgreeTerms>
          </div>
          <button type="button" onClick={() => void connect()} disabled={busy || !agreed} className="mt-4 rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">
            {state === "unfinished" ? "Finish Stripe setup" : "Connect Stripe"}
          </button>
          {error && <p className="mt-2 text-sm text-red-700" role="alert">Stripe could not be opened. Please try again.</p>}
        </>
      )}
    </section>
  );
}
