"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useSb } from "@/lib/demo";
import { useT } from "@/i18n/client";
import { CLAIM_KEY, pendingClaim } from "@/lib/claim-intent";

// "Is this your café?" on every café page nobody owns yet. One click: signed-out visitors sign in first and the claim is sent as soon as
// they are in. The request carries the café's id, so approving it links the owner to this page (site owner approves in /admin).
export function ClaimCafe({ cafeId, cafeName }: { cafeId: string; cafeName: string }) {
  const t = useT();
  const supabase = useSb();
  const { user, ready, signIn } = useAuth();
  const uid = user?.id ?? null;
  const [state, setState] = useState<"idle" | "busy" | "sent" | "pending" | "error">("idle");
  const [mine, setMine] = useState(false);   // already approved as this café's owner (the page itself can be cached for a day)

  const send = useCallback(async () => {
    setState("busy");
    const { error } = await supabase().from("account_requests").insert({ kind: "cafe_owner", business: cafeName.slice(0, 80), cafe_id: cafeId });
    try { localStorage.removeItem(CLAIM_KEY); } catch { /* ignore */ }
    // 23505: this account already has a café request waiting (one at a time)
    setState(!error ? "sent" : error.code === "23505" ? "pending" : "error");
  }, [cafeId, cafeName, supabase]);

  useEffect(() => {
    if (!ready || !uid) return;
    void supabase().from("cafe_owners").select("cafe_id").eq("cafe_id", cafeId).maybeSingle().then(({ data }) => setMine(!!data));
    if (pendingClaim() === cafeId) { void send(); return; }
    let live = true;
    supabase().from("account_requests").select("cafe_id").eq("cafe_id", cafeId).eq("status", "pending").limit(1)
      .then(({ data }) => live && data && data.length > 0 && setState("sent"));
    return () => { live = false; };
  }, [ready, uid, cafeId, send, supabase]);

  function claim() {
    if (uid) return void send();
    try { localStorage.setItem(CLAIM_KEY, JSON.stringify({ id: cafeId, at: Date.now() })); } catch { /* they can press the button again once signed in */ }
    signIn(t("c.cl.signin", { name: cafeName }));
  }

  if (uid && mine) return null;
  return (
    <section id="claim" aria-labelledby="claim-h" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border-2 border-gold bg-gold-soft px-5 py-4">
      <div className="min-w-0 max-w-prose">
        <h2 id="claim-h" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{t("c.cl.h")}</h2>
        <p className="mt-1 text-sm text-ink" role="status">{state === "sent" ? t("c.cl.sent") : state === "pending" ? t("c.cl.pending") : state === "error" ? t("c.mn.err") : t("c.cl.p")}</p>
      </div>
      {state !== "sent" && state !== "pending" && (
        <button type="button" disabled={state === "busy"} onClick={claim} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">{t("c.cl.btn")}</button>
      )}
    </section>
  );
}
