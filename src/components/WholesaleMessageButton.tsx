"use client";

import Link from "@/i18n/Link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { BusinessMessageButton } from "@/components/BusinessMessageButton";
import { SupplierRequestDialog, type RequestKind } from "@/components/SupplierRequestDialog";
import { supabase } from "@/lib/supabase";
import { useAccountType } from "@/lib/use-account-type";
import { useLang, useT } from "@/i18n/client";
import { localePath } from "@/i18n/config";

// At the top of every wholesale page: "Request a quote" and "Request a sample" for everyone (the form sorts out who they are,
// SupplierRequestDialog), plus "Send message" for café owners. A wholesaler with a MatchaDB account gets these in its inbox; one without
// gets an email at its own published trade address (supabase/b2b_flow.sql). Wholesalers can't open conversations with cafés.
export function WholesaleMessageButton({ slug, name, website, samples = null }: { slug: string; name: string; website: string; samples?: string | null }) {
  const type = useAccountType();
  const { user, ready } = useAuth();
  if (type === "wholesaler") return <BusinessMessageButton handle={`wholesale:${slug}`} />;
  if (!ready || (user && type === null)) return null;   // still finding out who this is
  return <CafeButtons slug={slug} name={name} website={website} cafe={type === "cafe_owner"} samples={samples} />;
}

function CafeButtons({ slug, name, website, cafe, samples }: { slug: string; name: string; website: string; cafe: boolean; samples: string | null }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const [ask, setAsk] = useState<RequestKind | null>(null);
  useEffect(() => {
    if (!closed) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setClosed(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [closed]);
  // asked at the moment of the press, so a page cached before the supplier joined is never wrong
  async function message() {
    setBusy(true);
    const handle = `wholesale:${slug}`;
    const { data } = await supabase().rpc("business_can_dm", { p_handle: handle });
    if (data === true) return router.push(localePath(lang, `/messages?with=${encodeURIComponent(handle)}`));
    const owned = await supabase().rpc("supplier_has_owner", { p_slug: slug });
    setBusy(false);
    if (owned.data === true) setClosed(true);   // it has an account and has switched messages off
    else setAsk("message");                    // no account yet: the message goes to its published trade address
  }

  const quiet = "inline-flex w-full items-center justify-center rounded-full border border-matcha bg-paper-raised px-5 py-2.5 text-sm font-medium text-forest transition-colors hover:bg-matcha-soft sm:w-auto";
  return (
    <>
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
        {cafe && <button type="button" disabled={busy} onClick={() => void message()} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-matcha px-5 py-2.5 text-sm font-medium text-paper shadow-sm transition-colors hover:bg-forest disabled:opacity-60 sm:w-auto">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v12H9l-5 4V5z" /></svg>
          {t("c.wsmsg.btn")}
        </button>}
        <button type="button" onClick={() => setAsk("quote")} className={cafe ? quiet : `${quiet} !bg-matcha !text-paper hover:!bg-forest`}>{t("c.wsr.quote.btn")}</button>
        <button type="button" onClick={() => setAsk("sample")} className={quiet}>{t("c.wsr.sample.btn")}</button>
        <Link href="/how-ordering-works" className={quiet}>{t("c.wsr.how.btn")}</Link>
      </div>
      {ask && <SupplierRequestDialog suppliers={[{ slug, name }]} kind={ask} sampleTerms={samples} onClose={() => setAsk(null)} />}
      {closed && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 px-4" onMouseDown={(e) => e.target === e.currentTarget && setClosed(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="ws-msg-note" className="w-full max-w-sm rounded-md border-2 border-matcha bg-paper-raised p-6 text-center shadow-lg">
            <p id="ws-msg-note" className="text-base leading-relaxed text-ink">{t("c.wsmsg.closed", { name })}</p>
            <div className="mt-5 flex flex-col items-center gap-3">
              <a href={website} target="_blank" rel="noopener noreferrer" className="rounded-full bg-matcha px-6 py-2 text-sm font-medium text-paper hover:bg-forest">{t("c.wsmsg.visit")} ↗</a>
              <button type="button" autoFocus onClick={() => setClosed(false)} className="text-sm text-ink-muted underline hover:text-ink">{t("c.wsmsg.close")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
