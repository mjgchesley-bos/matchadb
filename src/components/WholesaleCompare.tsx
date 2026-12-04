"use client";

import Link from "@/i18n/Link";
import { useEffect, useMemo, useState } from "react";
import { RequestQuotesButton } from "@/components/WholesaleShortlist";
import { supabase } from "@/lib/supabase";
import { useShortlist } from "@/lib/ws-shortlist";
import { useLang, useT, useTV } from "@/i18n/client";
import { INTL_LANG } from "@/i18n/config";
import { HOW_LABELS, type Serves, type SupplierView } from "@/lib/suppliers";

// The buyer's shortlist, side by side (2026-12-03): up to four suppliers at a time, one row per question a café asks. A table on wider
// screens, one card per supplier on phones (nothing scrolls sideways). Every value is the supplier's own statement: from its website as we
// read it, or from its own MatchaDB page where it has an account. "Not stated" means exactly that.
const MAX = 4;
type Terms = { slug: string; minimum_order?: string | null; samples?: string | null; shipping?: string | null; pricing?: string | null; lead_time?: string | null; availability?: string | null };

export function WholesaleCompare({ suppliers }: { suppliers: SupplierView[] }) {
  const t = useT();
  const tv = useTV();
  const lang = useLang();
  const { items, remove } = useShortlist();
  const dateFmt = new Intl.DateTimeFormat(INTL_LANG[lang], { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  const sep = lang === "ja" || lang === "zh" ? "、" : ", ";
  const saved = useMemo(() => items.flatMap((it) => suppliers.filter((s) => s.slug === it.slug)), [items, suppliers]);
  const [off, setOff] = useState<string[]>([]);     // saved suppliers left out of the table
  const shown = saved.filter((s) => !off.includes(s.slug)).slice(0, MAX);
  const [terms, setTerms] = useState<Record<string, Terms>>({});
  const slugs = saved.map((s) => s.slug).join(",");
  useEffect(() => {
    if (!slugs) return;
    let live = true;
    // what suppliers with an account state on their own MatchaDB page (public)
    supabase().from("supplier_pages").select("*").in("slug", slugs.split(",")).then(({ data }) => {
      if (live && data) setTerms(Object.fromEntries((data as Terms[]).map((r) => [r.slug, r])));
    });
    return () => { live = false; };
  }, [slugs]);

  if (saved.length === 0) {
    return (
      <div className="mt-6 rounded-md border-2 border-line bg-paper-raised p-6">
        <p className="text-ink-muted">{t("c.wsc.empty")}</p>
        <p className="mt-4"><Link href="/wholesale" className="inline-flex rounded-full bg-matcha px-5 py-2.5 text-sm font-medium text-paper hover:bg-forest">{t("c.wsc.browse")}</Link></p>
      </div>
    );
  }

  const none = <span className="text-ink-faint">{t("c.ws.card.notStated")}</span>;
  const yes = <span className="font-medium text-forest">✓ {t("c.wsc.yes")}</span>;
  const rows: { label: string; cell: (s: SupplierView) => React.ReactNode }[] = [
    { label: t("c.wsc.r.hq"), cell: (s) => s.hq || none },
    { label: t("c.ws.f.shipsTo"), cell: (s) => terms[s.slug]?.shipping || (s.serves ?? []).map((x: Serves) => t(`c.ws.serves.${x}` as "c.ws.serves.us")).join(sep) || none },
    { label: t("c.ws.f.grade"), cell: (s) => (["ceremonial", "culinary"] as const).filter((g) => s.types.includes(g)).map((g) => t(`c.ws.g.${g}` as "c.ws.g.ceremonial")).join(sep) || none },
    { label: t("c.ws.f.grownIn"), cell: (s) => s.regions.map((r) => (r === "Other" ? t("c.ws.otherRegionsLc") : tv("region", r))).join(sep) || none },
    { label: t("c.ws.f.organic"), cell: (s) => (s.types.includes("organic") ? yes : none) },
    { label: t("c.wsc.r.min"), cell: (s) => terms[s.slug]?.minimum_order || s.profile?.minimumOrder || (s.lowMin ? t("c.ws.f.lowMin") : none) },
    { label: t("c.wsc.r.samples"), cell: (s) => terms[s.slug]?.samples || s.profile?.samples || (s.samples ? yes : none) },
    { label: t("c.wsc.r.prices"), cell: (s) => terms[s.slug]?.pricing || s.profile?.pricing || (s.pricesListed ? t("c.ws.f.prices") : none) },
    { label: t("c.wsc.r.lead"), cell: (s) => terms[s.slug]?.lead_time || none },
    { label: t("c.ws.f.privateLabel"), cell: (s) => (s.tags.includes("private-label") ? yes : none) },
    { label: t("c.ws.card.start"), cell: (s) => s.how.map((h) => t(`c.ws.how.${h as keyof typeof HOW_LABELS}` as "c.ws.how.form")).join(" · ") || none },
    {
      label: t("c.wsc.r.facts"),
      cell: (s) => (s.facts.length ? (
        <ul className="flex list-disc flex-col gap-1 pl-4">
          {s.facts.slice(0, 5).map((f) => <li key={f}>{f}</li>)}
        </ul>
      ) : none),
    },
    { label: t("c.wsc.r.checked"), cell: (s) => dateFmt.format(new Date(`${s.verified}T00:00:00Z`)) },
  ];
  const head = (s: SupplierView) => (
    <>
      <Link href={`/wholesale/${s.slug}`} className="font-display text-lg font-semibold leading-tight text-ink hover:text-matcha">{s.name}</Link>
      <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-normal">
        <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-matcha underline hover:text-forest">{t("c.ws.page")} ↗</a>
        <button type="button" onClick={() => remove(s.slug)} className="text-ink-faint underline hover:text-ink-muted">{t("c.wsc.remove")}</button>
      </span>
    </>
  );
  const chip = (on: boolean) => `rounded-full border px-3.5 py-1.5 text-sm transition-colors ${on ? "border-matcha bg-matcha text-paper" : "border-line-strong bg-paper text-ink hover:bg-matcha-soft"}`;

  return (
    <div className="mt-5">
      {saved.length > MAX && (
        <div className="mb-4 rounded-md border border-line bg-paper-raised p-4">
          <p className="text-sm text-ink-muted">{t("c.wsc.pick", { max: MAX })}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {saved.map((s) => {
              const on = shown.some((x) => x.slug === s.slug);
              return (
                <button key={s.slug} type="button" aria-pressed={on} disabled={!on && shown.length >= MAX}
                  onClick={() => setOff((cur) => (on ? [...cur, s.slug] : cur.filter((x) => x !== s.slug)))} className={`${chip(on)} disabled:opacity-50`}>
                  {s.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <RequestQuotesButton suppliers={saved.map((s) => ({ slug: s.slug, name: s.name }))} />
        <Link href="/wholesale" className="text-sm text-matcha underline hover:text-forest">{t("c.wsc.add")}</Link>
      </div>

      {/* wider screens: a table */}
      <div className="hidden overflow-hidden rounded-md border-2 border-line bg-paper-raised shadow-sm md:block">
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr className="bg-matcha-soft align-top">
              <th scope="col" className="w-36 px-4 py-3 text-left font-mono text-[0.65rem] uppercase tracking-[0.18em] text-forest">{t("c.wsc.supplier")}</th>
              {shown.map((s) => <th key={s.slug} scope="col" className="border-l border-line px-4 py-3 text-left">{head(s)}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-line align-top">
                <th scope="row" className="px-4 py-3 text-left font-mono text-[0.65rem] uppercase tracking-[0.16em] text-ink-faint">{r.label}</th>
                {shown.map((s) => <td key={s.slug} className="break-words border-l border-line px-4 py-3 leading-relaxed text-ink">{r.cell(s)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* phones: one card per supplier, same rows in the same order */}
      <ul className="flex flex-col gap-4 md:hidden">
        {shown.map((s) => (
          <li key={s.slug} className="rounded-md border-2 border-line bg-paper-raised shadow-sm">
            <div className="flex flex-col border-b border-line bg-matcha-soft px-4 py-3">{head(s)}</div>
            <dl className="divide-y divide-line px-4">
              {rows.map((r) => (
                <div key={r.label} className="py-2.5">
                  <dt className="font-mono text-[0.6rem] uppercase tracking-[0.16em] text-ink-faint">{r.label}</dt>
                  <dd className="mt-0.5 break-words text-sm leading-relaxed text-ink">{r.cell(s)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <p className="mt-4 max-w-3xl text-xs leading-relaxed text-ink-faint">{t("c.wsc.note")}</p>
    </div>
  );
}
