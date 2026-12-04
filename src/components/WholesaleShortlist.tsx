"use client";

import Link from "@/i18n/Link";
import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { SupplierRequestDialog } from "@/components/SupplierRequestDialog";
import { useAccountType } from "@/lib/use-account-type";
import { SHORTLIST_MAX, useShortlist, type ShortlistItem } from "@/lib/ws-shortlist";
import { useT } from "@/i18n/client";

// Shortlist pieces for the wholesale pages (2026-12-03): the save button on every supplier, the tray that follows the buyer around, and the
// "Request quotes" button that sends one request from a café owner to every supplier on the list (the quote board).

export function ShortlistButton({ slug, name, className = "" }: ShortlistItem & { className?: string }) {
  const t = useT();
  const { has, toggle, full } = useShortlist();
  const on = has(slug);
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={!on && full}
      title={!on && full ? t("c.wsl.full", { max: SHORTLIST_MAX }) : undefined}
      onClick={() => toggle({ slug, name })}
      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
        on ? "border-matcha bg-matcha-soft text-forest" : "border-line-strong bg-paper-raised text-ink hover:bg-matcha-soft"
      } ${className}`}
    >
      <span aria-hidden="true">{on ? "✓" : "+"}</span>
      {on ? t("c.wsl.saved") : t("c.wsl.save")}
    </button>
  );
}

// One request to every supplier given. Café owners get the form; everyone else is told who it is for.
export function RequestQuotesButton({ suppliers, className = "" }: { suppliers: ShortlistItem[]; className?: string }) {
  const t = useT();
  const { user, signIn } = useAuth();
  const type = useAccountType();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(false);
  if (suppliers.length === 0) return null;
  function press() {
    if (!user) return signIn(t("c.wsl.signin"));
    if (type === "cafe_owner") return setOpen(true);
    setNote(true);
  }
  return (
    <>
      <button type="button" onClick={press} className={`rounded-full bg-matcha px-5 py-2 text-center text-sm font-medium text-paper transition-colors hover:bg-forest ${className}`}>
        {t(suppliers.length === 1 ? "c.wsl.request.one" : "c.wsl.request.other", { n: suppliers.length })}
      </button>
      {note && (
        <p className="basis-full text-xs leading-relaxed text-ink-muted" role="status">
          {t("c.wsl.cafesOnly")}{" "}
          <Link href="/cafes" className="text-matcha underline hover:text-forest">{t("c.wsl.findCafe")}</Link>
        </p>
      )}
      {open && <SupplierRequestDialog suppliers={suppliers} kind="quote" pickKind onClose={() => setOpen(false)} />}
    </>
  );
}

// Bottom-left of the screen once a supplier has been saved: a pill that opens the list, with Compare and Request quotes.
export function WholesaleShortlistTray({ compare = true }: { compare?: boolean }) {
  const t = useT();
  const { items, remove, clear } = useShortlist();
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <aside aria-label={t("c.wsl.title", { n: items.length })} className="fixed bottom-[calc(var(--tabbar)+0.75rem)] left-3 z-30 w-72 max-w-[calc(100vw-1.5rem)]">
      {open && (
        <div className="mb-2 rounded-md border border-line-strong bg-paper-raised p-3 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-forest">{t("c.wsl.title", { n: items.length })}</p>
            <button type="button" onClick={clear} className="text-xs text-ink-faint underline hover:text-ink-muted">{t("c.wsl.clear")}</button>
          </div>
          <ul className="mt-2 flex max-h-[38dvh] flex-col gap-1.5 overflow-y-auto">
            {items.map((it) => (
              <li key={it.slug} className="flex items-center justify-between gap-2 rounded-sm bg-paper px-2.5 py-1.5">
                <Link href={`/wholesale/${it.slug}`} className="min-w-0 truncate text-sm font-medium text-ink hover:text-matcha">{it.name}</Link>
                <button type="button" onClick={() => remove(it.slug)} aria-label={t("c.wsl.remove", { name: it.name })} className="flex h-8 w-8 shrink-0 items-center justify-center text-lg text-ink-faint hover:text-ink">×</button>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {compare && items.length >= 2 && (
              <Link href="/wholesale/compare" className="rounded-full border border-matcha bg-paper px-5 py-2 text-center text-sm font-medium text-forest transition-colors hover:bg-matcha-soft">{t("c.wsl.compare")}</Link>
            )}
            <RequestQuotesButton suppliers={items} />
          </div>
          {compare && items.length < 2 && <p className="mt-2 text-xs text-ink-faint">{t("c.wsl.hint")}</p>}
        </div>
      )}
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-matcha bg-paper-raised px-4 py-2 text-sm font-medium text-forest shadow-lg hover:bg-matcha-soft">
        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-matcha px-1.5 text-xs tabular-nums text-paper">{items.length}</span>
        {t("c.wsl.pill")}
        <span aria-hidden="true">{open ? "▾" : "▴"}</span>
      </button>
    </aside>
  );
}
