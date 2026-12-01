"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { BusinessMessageButton } from "@/components/BusinessMessageButton";
import { supabase } from "@/lib/supabase";
import { useAccountType } from "@/lib/use-account-type";
import { useLang, useT } from "@/i18n/client";
import { localePath } from "@/i18n/config";

// At the top of every wholesale page, a café owner gets "Send message to this wholesaler". If the supplier takes MatchaDB messages it opens the
// conversation; if it hasn't set them up yet, it says so and points to the supplier's own website. Other businesses see the ordinary
// "Message this business" button where messaging is possible; wholesalers can't open conversations with cafés (supabase/messages_cafes_first.sql).
export function WholesaleMessageButton({ slug, name, website }: { slug: string; name: string; website: string }) {
  const type = useAccountType();
  if (type === "wholesaler") return <BusinessMessageButton handle={`wholesale:${slug}`} />;
  return type === "cafe_owner" ? <CafeButton slug={slug} name={name} website={website} /> : null;
}

function CafeButton({ slug, name, website }: { slug: string; name: string; website: string }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [popup, setPopup] = useState<"notyet" | "closed" | null>(null);
  useEffect(() => {
    if (!popup) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPopup(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [popup]);
  if (!user) return null;

  // asked at the moment of the press, so a page cached before the supplier joined is never wrong
  async function open() {
    setBusy(true);
    const handle = `wholesale:${slug}`;
    const { data } = await supabase().rpc("business_can_dm", { p_handle: handle });
    if (data === true) return router.push(localePath(lang, `/messages?with=${encodeURIComponent(handle)}`));
    const owned = await supabase().rpc("supplier_has_owner", { p_slug: slug });
    setPopup(owned.data === true ? "closed" : "notyet");
    setBusy(false);
  }

  return (
    <>
      <button type="button" disabled={busy} onClick={() => void open()} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-matcha px-5 py-2.5 text-sm font-medium text-paper shadow-sm transition-colors hover:bg-forest disabled:opacity-60 sm:w-auto">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v12H9l-5 4V5z" /></svg>
        {t("c.wsmsg.btn")}
      </button>
      {popup && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 px-4" onMouseDown={(e) => e.target === e.currentTarget && setPopup(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="ws-msg-note" className="w-full max-w-sm rounded-md border-2 border-matcha bg-paper-raised p-6 text-center shadow-lg">
            <p id="ws-msg-note" className="text-base leading-relaxed text-ink">{t(popup === "closed" ? "c.wsmsg.closed" : "c.wsmsg.notyet", { name })}</p>
            <div className="mt-5 flex flex-col items-center gap-3">
              <a href={website} target="_blank" rel="noopener noreferrer" className="rounded-full bg-matcha px-6 py-2 text-sm font-medium text-paper hover:bg-forest">{t("c.wsmsg.visit")} ↗</a>
              <button type="button" autoFocus onClick={() => setPopup(null)} className="text-sm text-ink-muted underline hover:text-ink">{t("c.wsmsg.close")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
