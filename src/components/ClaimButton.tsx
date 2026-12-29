"use client";

import Link from "@/i18n/Link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ClaimProof } from "@/components/ClaimProof";
import { ClaimMoreToggle } from "@/components/ClaimMoreLocations";
import { useSb } from "@/lib/demo";
import { useT } from "@/i18n/client";
import { CLAIM_KEY, claimId, pendingClaim, skipNamePrompt } from "@/lib/claim-intent";

// "Are you the owner?" on every café page and wholesale listing nobody owns yet: a quiet button in the page's button row (it concerns one
// visitor per business). Signed-out visitors sign in first and the claim is sent as soon as they are in; signed-in ones confirm first.
// If their verified sign-in address belongs to the business the database approves it on the spot (supabase/claim_auto_approve.sql);
// otherwise the site owner approves it in /admin.
type Props = { kind: "cafe" | "wholesale"; id: string; name: string; className?: string };
type State = "idle" | "busy" | "sent" | "pending" | "approved" | "error";

export function ClaimButton({ kind, id, name, className = "self-center px-4 py-2" }: Props) {
  const t = useT();
  const supabase = useSb();
  const { user, ready, signIn } = useAuth();
  const uid = user?.id ?? null;
  const cafe = kind === "cafe";
  const owners = cafe ? "cafe_owners" : "supplier_owners";
  const column = cafe ? "cafe_id" : "slug";
  const requestColumn = cafe ? "cafe_id" : "supplier_slug";
  const [state, setState] = useState<State>("idle");
  const [open, setOpen] = useState(false);
  const [popup, setPopup] = useState<"sent" | "approved" | null>(null);
  const [mine, setMine] = useState(false);   // already approved as this business's owner (the page itself can be cached for a day)

  const isMine = useCallback(async () => {
    const { data } = await supabase().from(owners).select(column).eq(column, id).maybeSingle();
    return !!data;
  }, [supabase, owners, column, id]);

  const send = useCallback(async () => {
    setState("busy");
    const sb = supabase();
    const { error } = await sb.from("account_requests").insert(
      cafe ? { kind: "cafe_owner", business: name.slice(0, 80), cafe_id: id } : { kind: "wholesaler", business: name.slice(0, 80), supplier_slug: id },
    );
    try { localStorage.removeItem(CLAIM_KEY); } catch { /* ignore */ }
    // 23505: this account already has a request of this kind waiting (one at a time)
    if (error && error.code !== "23505") return setState("error");
    await sb.rpc("auto_approve_my_request").then(undefined, () => {});   // refused or unavailable: it simply waits for a person
    if (await isMine()) {
      setState("approved");
      setPopup("approved");
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (token) void fetch(cafe ? "/api/revalidate-cafe" : "/api/revalidate-supplier", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(cafe ? { cafeId: id } : { slug: id }) }).catch(() => {});
      return;
    }
    setState(error ? "pending" : "sent");
    if (!error) setPopup("sent");
  }, [cafe, id, name, supabase, isMine]);

  useEffect(() => {
    if (!ready || !uid) return;
    let live = true;
    if (pendingClaim() === claimId(kind, id)) { skipNamePrompt(); void send(); return; }
    void isMine().then((m) => live && setMine(m));
    supabase().from("account_requests").select("id").eq(requestColumn, id).eq("status", "pending").limit(1)
      .then(({ data }) => live && data && data.length > 0 && setState("sent"));
    return () => { live = false; };
  }, [ready, uid, kind, id, requestColumn, send, isMine, supabase]);

  useEffect(() => {
    if (!popup) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPopup(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [popup]);

  function claim() {
    if (uid) return setOpen((v) => !v);
    try { localStorage.setItem(CLAIM_KEY, JSON.stringify({ id: claimId(kind, id), at: Date.now() })); } catch { /* they can press the button again once signed in */ }
    signIn(t("c.cl.signin", { name }));
  }

  if (uid && mine && !popup) return null;
  const note =
    state === "approved" ? null
    : state === "sent" ? t(cafe ? "c.cl.sent" : "c.cl.sentW")
    : state === "pending" ? t(cafe ? "c.cl.pending" : "c.cl.pendingW")
    : state === "error" ? t("c.mn.err")
    : open && uid ? t(cafe ? "c.cl.p" : "c.cl.pW") : null;
  const done = state === "sent" || state === "pending";
  const primary = "rounded-full bg-matcha px-8 py-2 text-sm font-medium text-paper hover:bg-forest";
  return (
    <>
      {state !== "approved" && (
        <button type="button" onClick={claim} aria-expanded={uid ? !!note : undefined} className={`rounded-full border border-line-strong text-sm font-medium text-ink hover:bg-matcha-soft ${className}`}>
          {t("c.cl.btn")}
        </button>
      )}
      {popup && (
        // above the first-time username box, so a new owner sees this first
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 px-4" onMouseDown={(e) => e.target === e.currentTarget && setPopup(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="claim-thanks" className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-md border-2 border-matcha bg-paper-raised p-6 text-center shadow-lg">
            <p id="claim-thanks" className="font-display text-xl font-semibold leading-snug text-ink">{t(popup === "approved" ? "c.cl.approved" : cafe ? "c.cl.thanks" : "c.cl.thanksW")}</p>
            {popup === "sent" && <ClaimProof kind={cafe ? "cafe_owner" : "wholesaler"} />}
            {cafe && <ClaimMoreToggle className="mt-4" />}
            <div className="mt-5 flex flex-col items-center gap-3">
              {popup === "approved" ? (
                <>
                  <Link href="/business" className={primary}>{t("c.cl.editor")}</Link>
                  <button type="button" onClick={() => setPopup(null)} className="text-sm text-ink-muted underline hover:text-ink">OK</button>
                </>
              ) : (
                <button type="button" onClick={() => setPopup(null)} className="text-sm text-ink-muted underline hover:text-ink">OK</button>
              )}
            </div>
          </div>
        </div>
      )}
      {note && (
        <div className="order-last flex basis-full flex-wrap items-center gap-3 rounded-sm border border-line bg-paper px-4 py-3">
          <p className="max-w-prose text-sm text-ink-muted" role="status">{note}</p>
          {!done && state !== "error" && (
            <div className="basis-full rounded-sm border border-matcha bg-matcha-soft px-4 py-3 text-sm text-ink">
              <p className="font-medium">{t("c.cl.auto.h")}</p>
              <ol className="mt-1 list-decimal pl-5 text-ink-muted">
                <li>{t(cafe ? "c.cl.auto.domain" : "c.cl.auto.domainW")}</li>
                <li>{t(cafe ? "c.cl.auto.listed" : "c.cl.auto.listedW")}</li>
              </ol>
              <p className="mt-1 text-ink-muted">{t("c.cl.auto.else")}</p>
            </div>
          )}
          {done && !popup && <ClaimProof kind={cafe ? "cafe_owner" : "wholesaler"} />}
          {!done && (
            <button type="button" disabled={state === "busy"} onClick={() => void send()} className="rounded-full bg-matcha px-4 py-1.5 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">{t(cafe ? "c.cl.go" : "c.cl.goW")}</button>
          )}
        </div>
      )}
    </>
  );
}
