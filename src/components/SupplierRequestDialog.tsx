"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useT } from "@/i18n/client";

// A café owner writes one request (quote, sample or a plain message) to one or several wholesalers: an open text box, nothing else to fill in.
// The database decides how each wholesaler is reached (supabase/supplier_requests.sql): its MatchaDB inbox if it has an account, otherwise one
// email at the trade address it publishes on its own site with a link to its inbox. Replies come back to the café's Messages.
export type RequestKind = "quote" | "sample" | "message";
type Result = { ok: boolean; error?: string; inbox?: number; emailed?: number; waiting?: number; closed?: number; already?: number };
const ERRORS = ["sign_in", "cafes_only", "length", "slugs", "rate"];

export function SupplierRequestDialog({ suppliers, kind: initial, pickKind = false, onClose }: {
  suppliers: { slug: string; name: string }[];
  kind: RequestKind;
  pickKind?: boolean;      // the quote board lets the café choose between a quote and a sample request
  onClose: () => void;
}) {
  const t = useT();
  const [kind, setKind] = useState<RequestKind>(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Result | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const one = suppliers.length === 1 ? suppliers[0].name : null;
  const title = kind === "quote" ? t("c.wsr.quote.h") : kind === "sample" ? t("c.wsr.sample.h") : t("c.wsr.message.h");
  const to = one ? t("c.wsr.to.one", { name: one }) : t("c.wsr.to.many", { n: suppliers.length });
  const hint = kind === "quote" ? t("c.wsr.quote.ph") : kind === "sample" ? t("c.wsr.sample.ph") : t("c.wsr.message.ph");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase().rpc("send_supplier_request", { p_kind: kind, p_slugs: suppliers.map((s) => s.slug), p_body: text });
    setBusy(false);
    const r = data as Result | null;
    if (error || !r?.ok) return setErr(t(`c.wsr.err.${r?.error && ERRORS.includes(r.error) ? r.error : "other"}` as "c.wsr.err.other"));
    setDone(r);
  }

  const primary = "rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-forest disabled:opacity-50";
  const chip = (on: boolean) => `rounded-full border px-4 py-1.5 text-sm transition-colors ${on ? "border-matcha bg-matcha text-paper" : "border-line-strong bg-paper text-ink hover:bg-matcha-soft"}`;
  const sent = (done?.inbox ?? 0) + (done?.emailed ?? 0) + (done?.waiting ?? 0);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/50 sm:items-center sm:px-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="wsr-h" className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-lg border-2 border-matcha bg-paper-raised p-5 text-left shadow-lg sm:rounded-md sm:p-6">
        {done ? (
          <div role="status">
            <h2 id="wsr-h" className="font-display text-xl font-semibold text-ink">{sent > 0 ? t("c.wsr.done.h") : t("c.wsr.done.none")}</h2>
            <ul className="mt-3 flex flex-col gap-1.5 text-sm leading-relaxed text-ink-muted">
              {(done.inbox ?? 0) > 0 && <li>{t("c.wsr.done.inbox", { n: done.inbox ?? 0 })}</li>}
              {(done.emailed ?? 0) > 0 && <li>{t("c.wsr.done.emailed", { n: done.emailed ?? 0 })}</li>}
              {(done.waiting ?? 0) > 0 && <li>{t("c.wsr.done.waiting", { n: done.waiting ?? 0 })}</li>}
              {(done.closed ?? 0) > 0 && <li>{t("c.wsr.done.closed", { n: done.closed ?? 0 })}</li>}
              {(done.already ?? 0) > 0 && <li>{t("c.wsr.done.already", { n: done.already ?? 0 })}</li>}
            </ul>
            {sent > 0 && <p className="mt-3 text-sm leading-relaxed text-ink-muted">{t("c.wsr.done.next")}</p>}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" autoFocus onClick={onClose} className={primary}>OK</button>
            </div>
          </div>
        ) : (
          <form onSubmit={send}>
            <p className="font-mono text-[0.65rem] uppercase tracking-[0.2em] text-forest">{to}</p>
            <h2 id="wsr-h" className="mt-1 font-display text-xl font-semibold text-ink">{title}</h2>
            {pickKind && (
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("c.wsr.kind")}>
                <button type="button" aria-pressed={kind === "quote"} onClick={() => setKind("quote")} className={chip(kind === "quote")}>{t("c.wsr.quote.btn")}</button>
                <button type="button" aria-pressed={kind === "sample"} onClick={() => setKind("sample")} className={chip(kind === "sample")}>{t("c.wsr.sample.btn")}</button>
              </div>
            )}
            <label htmlFor="wsr-text" className="mt-4 block text-sm text-ink-muted">{t("c.wsr.label")}</label>
            <textarea id="wsr-text" autoFocus required rows={7} maxLength={900} value={text} onChange={(e) => setText(e.target.value)} placeholder={hint}
              className="mt-1 w-full rounded-sm border border-line-strong bg-paper px-3 py-2.5 text-base text-ink placeholder:text-ink-faint focus:border-matcha focus:outline-none sm:text-sm" />
            <p className="mt-1 text-xs tabular-nums text-ink-faint">{text.length}/900</p>
            {!one && suppliers.length <= 8 && <p className="mt-2 text-xs leading-relaxed text-ink-faint">{suppliers.map((s) => s.name).join(", ")}</p>}
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">{t("c.wsr.how")}</p>
            {err && <p className="mt-3 text-sm text-red-700" role="alert">{err}</p>}
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button type="submit" disabled={busy || !text.trim()} className={primary}>{t("c.wsr.send")}</button>
              <button type="button" onClick={onClose} className="text-sm text-ink-muted underline hover:text-ink">{t("c.wsmsg.close")}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
