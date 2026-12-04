"use client";

import { useEffect, useState } from "react";
import Link from "@/i18n/Link";
import { useT } from "@/i18n/client";
import { nearestFirst } from "@/lib/approx-location";

type Hit = { label: string; sub?: string; href: string; ll?: [number, number]; s?: number };
type Group = { key: string; hits: Hit[] };

// Where each kind of page keeps its review box (the Comments section has id comments-<type>).
const ANCHOR: Record<string, string> = { cafes: "#comments-cafe", products: "#comments-product", brands: "#comments-brand" };
const ORDER = ["cafes", "products", "brands"];

// "Leave a review": type the name of a café, product or brand, then jump straight to its review box.
export function ReviewFinder() {
  const t = useT();
  const [q, setQ] = useState("");
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const v = q.trim();
    if (v.length < 2) {
      setGroups(null);
      setBusy(false);
      return;
    }
    const ctl = new AbortController();
    setBusy(true);
    const id = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(v)}&geo=1`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => setGroups(j ? (j.groups as Group[]).filter((g) => ORDER.includes(g.key)).map((g) => (g.key === "cafes" ? { ...g, hits: nearestFirst(g.hits) } : g)).sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)) : null))
        .then(() => setBusy(false))
        .catch((e) => {
          if ((e as Error)?.name !== "AbortError") setBusy(false);
        });
    }, 200);
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [q]);

  const title: Record<string, string> = { cafes: t("c.search.cafes"), products: t("c.search.products"), brands: t("c.search.brands") };
  return (
    <div className="mt-6">
      <label htmlFor="review-q" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">
        {t("c.review.label")}
      </label>
      <input
        id="review-q"
        type="search"
        autoComplete="off"
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("c.review.ph")}
        className="mt-2 w-full rounded-md border-2 border-line-strong bg-paper-raised px-4 py-3 text-base text-ink placeholder:text-ink-faint focus:border-matcha focus:outline-none"
      />
      {busy && (
        <p className="mt-4 flex items-center gap-2.5 text-sm text-ink-muted" role="status">
          <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-matcha motion-reduce:animate-none" aria-hidden="true" />
          {t("c.search.loading")}
        </p>
      )}
      {!busy && groups && groups.length === 0 && <p className="mt-4 text-sm text-ink-muted">{t("c.review.none")}</p>}
      {groups?.map((g) => (
        <section key={g.key} className="mt-5" aria-label={title[g.key]}>
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{title[g.key]}</h2>
          <ul className="mt-2 divide-y divide-line rounded-sm border border-line bg-paper-raised">
            {g.hits.slice(0, 8).map((h) => (
              <li key={h.href} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">{h.label}</span>
                  {h.sub && <span className="block truncate text-sm text-ink-faint">{h.sub}</span>}
                </span>
                <Link href={`${h.href}${ANCHOR[g.key]}`} className="shrink-0 rounded-full bg-matcha px-4 py-1.5 text-sm font-medium text-paper hover:bg-forest">
                  {t("c.review.go")}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!groups && !busy && <p className="mt-4 text-sm text-ink-faint">{t("c.review.hint")}</p>}
    </div>
  );
}
