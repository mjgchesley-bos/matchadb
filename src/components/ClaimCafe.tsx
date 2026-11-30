"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useSb } from "@/lib/demo";
import { useT } from "@/i18n/client";
import { CLAIM_KEY, pendingClaim, skipNamePrompt } from "@/lib/claim-intent";

// "Are you the owner?" on every café page nobody owns yet: a quiet button in the Directions row (it concerns one visitor per café).
// Signed-out visitors sign in first and the claim is sent as soon as they are in; signed-in ones confirm first. The request carries the
// café's id, so approving it links the owner to this page (site owner approves in /admin).
export function ClaimCafe({ cafeId, cafeName }: { cafeId: string; cafeName: string }) {
  const t = useT();
  const supabase = useSb();
  const { user, ready, signIn } = useAuth();
  const uid = user?.id ?? null;
  const [state, setState] = useState<"idle" | "busy" | "sent" | "pending" | "error">("idle");
  const [open, setOpen] = useState(false);
  const [thanks, setThanks] = useState(false);
  const [mine, setMine] = useState(false);   // already approved as this café's owner (the page itself can be cached for a day)

  const send = useCallback(async () => {
    setState("busy");
    const { error } = await supabase().from("account_requests").insert({ kind: "cafe_owner", business: cafeName.slice(0, 80), cafe_id: cafeId });
    try { localStorage.removeItem(CLAIM_KEY); } catch { /* ignore */ }
    // 23505: this account already has a café request waiting (one at a time)
    setState(!error ? "sent" : error.code === "23505" ? "pending" : "error");
    if (!error) setThanks(true);
  }, [cafeId, cafeName, supabase]);

  useEffect(() => {
    if (!ready || !uid) return;
    void supabase().from("cafe_owners").select("cafe_id").eq("cafe_id", cafeId).maybeSingle().then(({ data }) => setMine(!!data));
    if (pendingClaim() === cafeId) { skipNamePrompt(); void send(); return; }
    let live = true;
    supabase().from("account_requests").select("cafe_id").eq("cafe_id", cafeId).eq("status", "pending").limit(1)
      .then(({ data }) => live && data && data.length > 0 && setState("sent"));
    return () => { live = false; };
  }, [ready, uid, cafeId, send, supabase]);

  useEffect(() => {
    if (!thanks) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setThanks(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [thanks]);

  function claim() {
    if (uid) return setOpen((v) => !v);
    try { localStorage.setItem(CLAIM_KEY, JSON.stringify({ id: cafeId, at: Date.now() })); } catch { /* they can press the button again once signed in */ }
    signIn(t("c.cl.signin", { name: cafeName }));
  }

  if (uid && mine) return null;
  const note = state === "sent" ? t("c.cl.sent") : state === "pending" ? t("c.cl.pending") : state === "error" ? t("c.mn.err") : open && uid ? t("c.cl.p") : null;
  const done = state === "sent" || state === "pending";
  return (
    <>
      <button type="button" onClick={claim} aria-expanded={uid ? !!note : undefined} className="self-center rounded-full border border-line-strong px-4 py-2 text-sm font-medium text-ink hover:bg-matcha-soft">
        {t("c.cl.btn")}
      </button>
      {thanks && (
        // above the first-time username box, so a new owner sees this first
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 px-4" onMouseDown={(e) => e.target === e.currentTarget && setThanks(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="claim-thanks" className="w-full max-w-sm rounded-md border-2 border-matcha bg-paper-raised p-6 text-center shadow-lg">
            <p id="claim-thanks" className="font-display text-xl font-semibold leading-snug text-ink">{t("c.cl.thanks")}</p>
            <button type="button" autoFocus onClick={() => setThanks(false)} className="mt-5 rounded-full bg-matcha px-8 py-2 text-sm font-medium text-paper hover:bg-forest">OK</button>
          </div>
        </div>
      )}
      {note && (
        <div className="order-last flex basis-full flex-wrap items-center gap-3 rounded-sm border border-line bg-paper px-4 py-3">
          <p className="max-w-prose text-sm text-ink-muted" role="status">{note}</p>
          {!done && (
            <button type="button" disabled={state === "busy"} onClick={() => void send()} className="rounded-full bg-matcha px-4 py-1.5 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">{t("c.cl.go")}</button>
          )}
        </div>
      )}
    </>
  );
}
