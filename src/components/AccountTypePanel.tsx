"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { MessageSettings } from "@/components/MessageSettings";
import { supabase } from "@/lib/supabase";
import { useT } from "@/i18n/client";

type Row = { account_type: "general" | "cafe_owner" | "wholesaler"; business_name: string | null; website: string | null; about: string | null };

// The settings of an approved café-owner or wholesaler account: messages, and the business details on its profile.
// Hidden until supabase/tiers_menus_dms.sql has been run.
export function AccountTypePanel() {
  const t = useT();
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [row, setRow] = useState<Row | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    supabase().from("profiles").select("account_type, business_name, website, about").eq("id", uid).maybeSingle().then(({ data, error }) => live && !error && setRow(data as Row | null));
    return () => { live = false; };
  }, [uid]);

  // Everyone picks their type when they sign up; this panel is for the business tools of approved café and wholesale accounts.
  if (!user || !row || (row.account_type as string) === "general") return null;
  const input = "mt-1 w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink focus:border-matcha focus:outline-none";
  const lbl = "block text-sm text-ink-muted";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!row) return;
    setBusy(true);
    setMsg(null);
    const w = (row.website ?? "").trim();
    if (w && !/^https:\/\/\S+$/.test(w)) { setBusy(false); return setMsg(t("c.ty.https")); }
    const { error } = await supabase().from("profiles").update({ business_name: row.business_name?.trim() || null, website: w || null, about: row.about?.trim() || null }).eq("id", user!.id);
    setMsg(error ? t("c.ty.err") : t("c.ty.saved"));
    setBusy(false);
  }

  return (
    <>
      <MessageSettings />
      <section className="rounded-sm border border-line bg-paper-raised p-5">
        <form onSubmit={save} className="flex max-w-xl flex-col gap-3">
          <h2 className="font-display text-xl font-semibold text-ink">{t("c.mp.bizH")}</h2>
          <label className={lbl}>{t("c.ty.business")}<input maxLength={60} value={row.business_name ?? ""} onChange={(e) => setRow({ ...row, business_name: e.target.value })} className={input} /></label>
          <label className={lbl}>{t("c.ty.site")}<input maxLength={120} value={row.website ?? ""} onChange={(e) => setRow({ ...row, website: e.target.value })} placeholder="https://" className={input} /></label>
          <label className={lbl}>{t("c.ty.about")}<textarea maxLength={600} rows={4} value={row.about ?? ""} onChange={(e) => setRow({ ...row, about: e.target.value })} className={input} /></label>
          <div><button type="submit" disabled={busy} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">{t("c.ty.save")}</button></div>
        </form>
        {msg && <p className="mt-3 text-sm text-ink" role="status">{msg}</p>}
      </section>
    </>
  );
}
