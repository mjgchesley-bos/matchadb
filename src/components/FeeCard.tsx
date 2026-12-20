"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { payPost } from "@/lib/use-pay";
import { TERMS_VERSION } from "@/lib/pay-money";

type Card = { has_card: boolean; brand?: string | null; last4?: string | null };

// The card MatchaDB charges its fee to, for orders paid another way. Shown to wholesalers only. onChange tells the parent whether a card is on file.
export function FeeCard({ onChange }: { onChange?: (has: boolean) => void }) {
  const [card, setCard] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const load = useCallback(async () => {
    const { data } = await supabase().rpc("billing_mine");
    const c = (data as Card | null) ?? { has_card: false };
    setCard(c);
    onChange?.(c.has_card);
  }, [onChange]);
  useEffect(() => { void load(); }, [load]);
  if (!card) return null;

  async function add() {
    setBusy(true);
    setError(null);
    const t = await supabase().rpc("terms_accept", { p_version: TERMS_VERSION, p_context: "billing" });
    if (t.error || !t.data) { setBusy(false); return setError("Please try again."); }
    const r = await payPost<{ ok: boolean; url?: string }>("/api/pay/billing-setup", {});
    if (r?.url) return window.location.assign(r.url);
    setBusy(false);
    setError("The card page could not be opened. Please try again.");
  }
  return (
    <div className="rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink-muted">
      <p>
        <span className="font-medium text-ink">Card for MatchaDB fees: </span>
        {card.has_card ? `${(card.brand ?? "card").toUpperCase()} ending ${card.last4 ?? ""}` : "none yet"}
      </p>
      <p className="mt-1 text-xs">
        For orders you are paid for another way, MatchaDB&apos;s fee (10% of the goods, first 12 months per café) is charged to this card at the moment you mark the order paid. Samples have no fee.
      </p>
      <label className="mt-2 flex items-start gap-2 text-xs">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5" />
        <span>I agree that MatchaDB may charge this card its fee on an order when I mark it paid, or when the café confirms it paid or received it. I can dispute a charge for an order I was not paid for, and MatchaDB will review it.</span>
      </label>
      <button type="button" disabled={busy || !agree} onClick={() => void add()} className="mt-2 rounded-full border border-matcha px-4 py-1 text-xs font-medium text-forest hover:bg-matcha-soft disabled:opacity-50">
        {card.has_card ? "Change card" : "Add a card"}
      </button>
      {error && <span className="ml-2 text-red-700" role="alert">{error}</span>}
    </div>
  );
}
