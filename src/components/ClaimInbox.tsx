"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ClaimProof } from "@/components/ClaimProof";
import { supabase } from "@/lib/supabase";
import { CLAIM_KEY, claimId, pendingClaim, skipNamePrompt } from "@/lib/claim-intent";
import { useT } from "@/i18n/client";

// Where the "View request" button in a wholesaler's email lands (/messages?claim=<listing>): requests from cafés are waiting for a listing
// nobody owns yet. Signing in and confirming the listing is theirs puts those requests into this inbox. If the sign-in address belongs to the
// business the database approves it on the spot (supabase/claim_auto_approve.sql); otherwise the site owner confirms it in /admin, and the
// requests arrive the moment that happens (supabase/supplier_requests.sql).
type State = "idle" | "busy" | "waiting" | "error";

export function ClaimInbox({ slug, onOwned }: { slug: string; onOwned: () => void }) {
  const t = useT();
  const { user, ready, signIn } = useAuth();
  const uid = user?.id ?? null;
  const ok = /^[a-z0-9-]{2,80}$/.test(slug);
  const [name, setName] = useState<string | null>(null);
  const [mine, setMine] = useState<boolean | null>(null);
  const [count, setCount] = useState(0);
  const [state, setState] = useState<State>("idle");

  useEffect(() => {
    if (!ok) return;
    let live = true;
    fetch(`/api/suppliers/lookup?slugs=${slug}`).then((r) => r.json()).then((j: { name: string }[]) => live && setName(j[0]?.name ?? "")).catch(() => live && setName(""));
    return () => { live = false; };
  }, [slug, ok]);

  const isMine = useCallback(async () => {
    const { data } = await supabase().from("supplier_owners").select("slug").eq("slug", slug).maybeSingle();
    return !!data;
  }, [slug]);

  const claim = useCallback(async () => {
    setState("busy");
    const sb = supabase();
    const { error } = await sb.from("account_requests").insert({ kind: "wholesaler", business: (name || slug).slice(0, 80), supplier_slug: slug });
    try { localStorage.removeItem(CLAIM_KEY); } catch { /* ignore */ }
    // 23505: this account already has a request of this kind waiting
    if (error && error.code !== "23505") return setState("error");
    await sb.rpc("auto_approve_my_request").then(undefined, () => {});
    if (await isMine()) { setMine(true); onOwned(); return; }
    setState("waiting");
  }, [name, slug, isMine, onOwned]);

  useEffect(() => {
    if (!ready || !uid || !ok || name === null) return;
    let live = true;
    void (async () => {
      const m = await isMine();
      if (!live) return;
      setMine(m);
      if (m) return onOwned();
      if (pendingClaim() === claimId("wholesale", slug)) { skipNamePrompt(); return void claim(); }
      const [{ data: n }, { data: req }] = await Promise.all([
        supabase().rpc("supplier_requests_waiting", { p_slug: slug }),
        supabase().from("account_requests").select("id").eq("supplier_slug", slug).eq("status", "pending").limit(1),
      ]);
      if (!live) return;
      setCount(Number(n) || 0);
      if (req && req.length > 0) setState("waiting");
    })();
    return () => { live = false; };
    // claim and onOwned are stable enough; re-running on them would resend the claim
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, uid, ok, name, slug]);

  if (!ok || !ready || name === null || name === "" || mine) return null;
  const who = name;
  const box = "mt-6 rounded-md border-2 border-matcha bg-gradient-to-br from-matcha-soft to-paper-raised p-5 shadow-sm sm:p-6";
  const btn = "mt-4 rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-forest disabled:opacity-50";

  if (!uid) {
    return (
      <section className={box} aria-labelledby="ci-h">
        <h2 id="ci-h" className="font-display text-xl font-semibold text-ink">{t("c.ci.h", { name: who })}</h2>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-muted">{t("c.ci.signin")}</p>
        <button
          type="button"
          className={btn}
          onClick={() => {
            try { localStorage.setItem(CLAIM_KEY, JSON.stringify({ id: claimId("wholesale", slug), at: Date.now() })); } catch { /* they press the button once signed in */ }
            signIn(t("c.cl.signin", { name: who }));
          }}
        >
          {t("c.ci.open")}
        </button>
      </section>
    );
  }
  return (
    <section className={box} aria-labelledby="ci-h">
      <h2 id="ci-h" className="font-display text-xl font-semibold text-ink">
        {count > 0 ? t(count === 1 ? "c.ci.count.one" : "c.ci.count.other", { n: count, name: who }) : t("c.ci.h", { name: who })}
      </h2>
      {state === "waiting" ? (
        <>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-muted" role="status">{t("c.ci.waiting", { name: who })}</p>
          <ClaimProof kind="wholesaler" />
        </>
      ) : (
        <>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-muted">{t("c.ci.confirm", { name: who })}</p>
          <button type="button" disabled={state === "busy"} onClick={() => void claim()} className={btn}>{t("c.ci.mine", { name: who })}</button>
          {state === "error" && <p className="mt-3 text-sm text-red-700" role="alert">{t("c.mn.err")}</p>}
        </>
      )}
    </section>
  );
}
