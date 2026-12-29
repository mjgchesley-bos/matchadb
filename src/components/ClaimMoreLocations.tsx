"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { LocationPicker, type Loc } from "@/components/LocationPicker";
import { supabase } from "@/lib/supabase";
import { useT } from "@/i18n/client";

// "Claim additional locations": a café owner (or someone signing up to be one) picks every café they run and claims them together.
// Each location is its own claim (supabase/claim_multiple.sql). A location whose business the owner's verified sign-in address belongs to
// is approved at once; the rest wait for a person, exactly like a single claim.
export function ClaimMoreLocations({ onDone }: { onDone?: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [picked, setPicked] = useState<Loc[]>([]);
  const [mine, setMine] = useState<string[]>([]);      // locations this account already owns or has waiting
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ auto: number; waiting: number; failed: number } | null>(null);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    void (async () => {
      const sb = supabase();
      const [own, pend] = await Promise.all([
        sb.from("cafe_owners").select("cafe_id"),
        sb.from("account_requests").select("cafe_id").eq("kind", "cafe_owner").eq("status", "pending"),
      ]);
      if (!live) return;
      const ids = [...((own.data ?? []) as { cafe_id: string }[]), ...((pend.data ?? []) as { cafe_id: string | null }[])].map((r) => r.cafe_id).filter(Boolean) as string[];
      setMine(ids);
    })();
    return () => { live = false; };
  }, [uid, result]);

  async function send() {
    if (!uid || picked.length === 0 || busy) return;
    setBusy(true);
    const sb = supabase();
    let failed = 0;
    for (const l of picked) {
      const { error } = await sb.from("account_requests").insert({ kind: "cafe_owner", business: l.name.slice(0, 80), cafe_id: l.id, note: `Additional location: ${l.name} (${l.place})`.slice(0, 500) });
      if (error && error.code !== "23505") failed += 1;
    }
    await sb.rpc("auto_approve_my_request").then(undefined, () => {});   // refused or unavailable: they simply wait for a person
    const { data } = await sb.from("cafe_owners").select("cafe_id").in("cafe_id", picked.map((p) => p.id));
    const approved = new Set(((data ?? []) as { cafe_id: string }[]).map((r) => r.cafe_id));
    const token = (await sb.auth.getSession()).data.session?.access_token;
    if (token) for (const id of approved) void fetch("/api/revalidate-cafe", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ cafeId: id }) }).catch(() => {});
    setResult({ auto: approved.size, waiting: Math.max(picked.length - approved.size - failed, 0), failed });
    setPicked([]);
    setBusy(false);
    onDone?.();
  }

  if (!uid) return null;
  return (
    <div className="text-left">
      <p className="text-sm leading-relaxed text-ink-muted">{t("c.loc.sub")}</p>
      <div className="mt-3"><LocationPicker value={picked} onChange={setPicked} exclude={mine} /></div>
      <button type="button" onClick={() => void send()} disabled={busy || picked.length === 0}
        className="mt-3 rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">
        {picked.length > 1 ? t("c.loc.sendN", { n: picked.length }) : t("c.loc.send")}
      </button>
      {result && (
        <ul className="mt-3 flex flex-col gap-1 text-sm text-ink" role="status">
          {result.auto > 0 && <li>{t("c.loc.done.auto", { n: result.auto })}</li>}
          {result.waiting > 0 && <li>{t("c.loc.done.wait", { n: result.waiting })}</li>}
          {result.failed > 0 && <li className="text-red-700">{t("c.loc.done.failed", { n: result.failed })}</li>}
        </ul>
      )}
    </div>
  );
}

// The same thing behind a quiet button, for places that have other things to say first (the claim thank-you box, the business page).
export function ClaimMoreToggle({ className = "" }: { className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="rounded-full border border-line-strong px-4 py-1.5 text-sm font-medium text-ink hover:bg-matcha-soft">{t("c.loc.btn")}</button>
      {open && <div className="mt-3 rounded-sm border border-line bg-paper p-4"><p className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{t("c.loc.h")}</p><div className="mt-2"><ClaimMoreLocations /></div></div>}
    </div>
  );
}
