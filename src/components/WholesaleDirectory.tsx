"use client";

import Link from "@/i18n/Link";
import { useEffect, useMemo, useState } from "react";
import { BrandLogo } from "@/components/product-cards";
import { useLang, useT, useTV } from "@/i18n/client";
import { INTL_LANG } from "@/i18n/config";
import { HOW_LABELS, type Serves, type SupplierView } from "@/lib/suppliers";
import { ShortlistButton, WholesaleShortlistTray } from "@/components/WholesaleShortlist";

// The wholesale directory, built around what a café owner asks first (2026-12-01 redesign): can they ship to me, do they have the grade I
// pour, where is it grown, and can I start small (samples, a low minimum, prices I can see). The old "program type" row (bulk / cafés /
// shops / makers) is gone: every supplier here sells wholesale, and those labels overlapped.
//
// Everything is rendered on the server too, so the full list is readable without JavaScript and by search engines.
// Grades and growing regions come from the products we list for a supplier's brands; the rest is what its own wholesale page states.
type Grade = "ceremonial" | "culinary";
type Must = "organic" | "samples" | "prices" | "lowMin" | "privateLabel";
const SHIP: Exclude<Serves, "intl">[] = ["us", "ca", "eu", "au", "nz", "jp", "kr", "sea", "hktw"];
const MUSTS: Must[] = ["organic", "samples", "prices", "lowMin", "privateLabel"];

const has = (s: SupplierView, m: Must): boolean =>
  m === "organic" ? s.types.includes("organic") : m === "samples" ? s.samples : m === "prices" ? s.pricesListed : m === "lowMin" ? s.lowMin : s.tags.includes("private-label");
// how much a buyer can learn from the card before writing to the supplier
const info = (s: SupplierView): number =>
  ((s.serves ?? []).length ? 2 : 0) + (s.types.length ? 1 : 0) + (s.regions.length ? 1 : 0) + (s.samples ? 1 : 0) + (s.pricesListed ? 2 : 0) + (s.lowMin ? 1 : 0) + (s.catalog?.length ? 1 : 0) + (s.profile ? 1 : 0);

export function WholesaleDirectory({ suppliers, regionOrder }: { suppliers: SupplierView[]; regionOrder: string[] }) {
  const t = useT();
  const tv = useTV();
  const lang = useLang();
  const dateFmt = new Intl.DateTimeFormat(INTL_LANG[lang], { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  const sep = lang === "ja" || lang === "zh" ? "、" : ", ";
  const servesLabel = (x: Serves) => t(`c.ws.serves.${x}` as "c.ws.serves.us");
  const gradeLabel = (x: Grade) => t(`c.ws.g.${x}` as "c.ws.g.ceremonial");
  const mustLabel = (x: Must) => t(`c.ws.f.${x}` as "c.ws.f.organic");
  const howLabel = (x: keyof typeof HOW_LABELS) => t(`c.ws.how.${x}` as "c.ws.how.form");
  const regionLabel = (r: string) => (r === "Other" ? t("c.ws.otherRegionsLc") : tv("region", r));

  const [ship, setShip] = useState<Exclude<Serves, "intl"> | "">("");
  const [unstated, setUnstated] = useState(false);
  const [grade, setGrade] = useState<Grade | "">("");
  const [region, setRegion] = useState("");
  const [must, setMust] = useState<Must[]>([]);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"info" | "az">("info");
  const [limit, setLimit] = useState(12);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // the three choices made on the café owner's page arrive as ?ship=&grade=&need=
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search);
    const wantShip = SHIP.find((c) => c === asked.get("ship"));
    const wantGrade = (["ceremonial", "culinary"] as Grade[]).find((g) => g === asked.get("grade"));
    const wantNeed = MUSTS.find((m) => m === asked.get("need"));
    if (wantShip) setShip(wantShip);
    if (wantGrade) setGrade(wantGrade);
    if (wantNeed) setMust([wantNeed]);
    if (wantShip || wantGrade || wantNeed) {
      setFiltersOpen(true);
      setTimeout(() => document.getElementById("ws-ship")?.scrollIntoView({ block: "center" }), 50);
    }
  }, []);
  // a link straight to one supplier (#slug) must find its card
  useEffect(() => {
    if (window.location.hash.length > 1) {
      setLimit(suppliers.length);
      setTimeout(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView(), 50);
    }
  }, [suppliers.length]);

  const regionCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of suppliers) for (const r of s.regions) m.set(r, (m.get(r) ?? 0) + 1);
    return m;
  }, [suppliers]);
  // "Ships internationally" covers every destination.
  const shipsTo = (s: SupplierView, c: Serves) => (s.serves ?? []).includes(c) || (s.serves ?? []).includes("intl");

  const { shown, hiddenUnstated } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let hidden = 0;
    const list = suppliers.filter((s) => {
      if (grade && !s.types.includes(grade)) return false;
      if (region && !s.regions.includes(region)) return false;
      if (!must.every((m) => has(s, m))) return false;
      if (needle && ![s.name, s.summary, ...s.brands, ...s.facts].some((x) => x.toLowerCase().includes(needle))) return false;
      if (ship && !shipsTo(s, ship)) {
        if ((s.serves ?? []).length === 0) {
          hidden++;
          return unstated;
        }
        return false;
      }
      return true;
    });
    list.sort((a, b) => (sort === "az" ? 0 : info(b) - info(a)) || a.name.localeCompare(b.name));
    return { shown: list, hiddenUnstated: hidden };
  }, [suppliers, ship, unstated, grade, region, must, q, sort]);

  const active = !!(ship || grade || region || must.length || q.trim());
  const clear = () => {
    setShip("");
    setUnstated(false);
    setGrade("");
    setRegion("");
    setMust([]);
    setQ("");
  };

  const chip = (on: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
      on ? "border-matcha bg-matcha text-paper" : "border-line-strong bg-paper text-ink hover:bg-matcha-soft"
    }`;
  const label = "mb-1.5 block font-mono text-[0.65rem] uppercase tracking-[0.18em] text-forest";
  const select = "w-full rounded-md border border-line-strong bg-paper px-3 py-2.5 text-sm text-ink focus:outline-2 focus:outline-matcha";
  const badge = "rounded-full bg-matcha-soft px-2.5 py-0.5 text-xs font-medium text-forest";
  const tile = "rounded-md border border-line bg-paper px-3 py-2";
  const tileHead = "font-mono text-[0.6rem] uppercase tracking-[0.16em] text-ink-faint";

  return (
    <div>
      <div className="rounded-md border-2 border-line bg-paper-raised p-4 shadow-sm sm:p-5">
        <button type="button" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen} className="flex w-full items-center justify-between font-mono text-[0.65rem] uppercase tracking-[0.2em] text-forest sm:pointer-events-none">
          {t("c.ws.f.title")}
          <span aria-hidden="true" className="text-base sm:hidden">{filtersOpen ? "−" : "+"}</span>
        </button>

        <div className={filtersOpen ? "" : "hidden sm:block"}>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="ws-ship">{t("c.ws.f.shipsTo")}</label>
            <select id="ws-ship" value={ship} onChange={(e) => setShip(e.target.value as typeof ship)} className={select}>
              <option value="">{t("c.ws.anywhere")}</option>
              {SHIP.map((c) => (
                <option key={c} value={c}>
                  {servesLabel(c)} ({suppliers.filter((s) => shipsTo(s, c)).length})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="ws-grade">{t("c.ws.f.grade")}</label>
            <select id="ws-grade" value={grade} onChange={(e) => setGrade(e.target.value as Grade | "")} className={select}>
              <option value="">{t("c.ws.f.anyGrade")}</option>
              {(["ceremonial", "culinary"] as Grade[]).map((g) => (
                <option key={g} value={g}>
                  {gradeLabel(g)} ({suppliers.filter((s) => s.types.includes(g)).length})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="ws-region">{t("c.ws.f.grownIn")}</label>
            <select id="ws-region" value={region} onChange={(e) => setRegion(e.target.value)} className={select}>
              <option value="">{t("c.ws.anyRegion")}</option>
              {regionOrder
                .filter((r) => regionCounts.get(r))
                .map((r) => (
                  <option key={r} value={r}>
                    {r === "Other" ? t("c.ws.otherRegions") : tv("region", r)} ({regionCounts.get(r)})
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="mt-4">
          <span className={label}>{t("c.ws.f.must")}</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("c.ws.f.must")}>
            {MUSTS.map((m) => {
              const on = must.includes(m);
              return (
                <button key={m} type="button" aria-pressed={on} onClick={() => setMust((cur) => (on ? cur.filter((x) => x !== m) : [...cur, m]))} className={chip(on)}>
                  {on && <span aria-hidden="true">✓</span>}
                  {mustLabel(m)}
                  <span className={on ? "text-paper/80" : "text-ink-faint"}>{suppliers.filter((s) => has(s, m)).length}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-end">
          <div className="grow">
            <label htmlFor="wholesale-search" className={label}>{t("c.ws.search")}</label>
            <input
              id="wholesale-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("c.ws.f.searchPh")}
              className="w-full rounded-md border border-line-strong bg-paper px-3 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:outline-2 focus:outline-matcha"
            />
          </div>
          <div className="sm:w-56">
            <label className={label} htmlFor="ws-sort">{t("c.ws.f.sort")}</label>
            <select id="ws-sort" value={sort} onChange={(e) => setSort(e.target.value as "info" | "az")} className={select}>
              <option value="info">{t("c.ws.f.sortInfo")}</option>
              <option value="az">{t("c.ws.f.sortAz")}</option>
            </select>
          </div>
        </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1" aria-live="polite">
        <p className="font-display text-lg font-semibold text-ink">{t("c.ws.showing", { n: shown.length, total: suppliers.length })}</p>
        {active && (
          <button type="button" onClick={clear} className="text-sm text-matcha underline hover:text-forest">
            {t("c.ws.clear")}
          </button>
        )}
        {ship && hiddenUnstated > 0 && (
          <p className="text-sm text-ink-muted">
            {t("c.ws.f.unstated", { n: hiddenUnstated })}{" "}
            <button type="button" onClick={() => setUnstated((v) => !v)} className="text-matcha underline hover:text-forest">
              {t(unstated ? "c.ws.f.hideUnstated" : "c.ws.f.showUnstated")}
            </button>
          </p>
        )}
      </div>

      <ul className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
        {shown.map((s, index) => {
          const ships = (s.serves ?? []).map(servesLabel).join(sep);
          const grades = (["ceremonial", "culinary"] as Grade[]).filter((g) => s.types.includes(g)).map(gradeLabel).join(sep);
          const marks = MUSTS.filter((m) => has(s, m));
          return (
            <li key={s.slug} id={s.slug} hidden={index >= limit} className="scroll-mt-24 [&:not([hidden])]:flex flex-col rounded-md border-2 border-line bg-paper-raised p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <BrandLogo brandName={s.name} size={44} maxWidth={132} />
                <h3 className="font-display text-xl font-semibold leading-tight text-ink">{s.name}</h3>
              </div>
              {marks.length > 0 && (
                <p className="mt-3 flex flex-wrap gap-1.5">
                  {marks.map((m) => (
                    <span key={m} className={badge}>
                      {mustLabel(m)}
                    </span>
                  ))}
                </p>
              )}
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">{s.summary}</p>

              <dl className="mt-4 grid grid-cols-2 gap-2">
                <div className={tile}>
                  <dt className={tileHead}>{t("c.ws.f.shipsTo")}</dt>
                  <dd className="mt-0.5 text-sm text-ink">{ships || <span className="text-ink-faint">{t("c.ws.card.notStated")}</span>}</dd>
                </div>
                <div className={tile}>
                  <dt className={tileHead}>{t("c.ws.f.grade")}</dt>
                  <dd className="mt-0.5 text-sm text-ink">{grades || <span className="text-ink-faint">{t("c.ws.card.notStated")}</span>}</dd>
                </div>
                {s.regions.length > 0 && (
                  <div className={tile}>
                    <dt className={tileHead}>{t("c.ws.f.grownIn")}</dt>
                    <dd className="mt-0.5 text-sm text-ink">{s.regions.map(regionLabel).join(sep)}</dd>
                  </div>
                )}
                {s.how.length > 0 && (
                  <div className={tile}>
                    <dt className={tileHead}>{t("c.ws.card.start")}</dt>
                    <dd className="mt-0.5 text-sm text-ink">{s.how.map(howLabel).join(" · ")}</dd>
                  </div>
                )}
              </dl>

              {s.facts.length > 0 && (
                <details className="mt-3 text-sm text-ink-muted">
                  <summary className="w-fit cursor-pointer text-matcha hover:text-forest">{t("c.ws.card.details", { n: s.facts.length })}</summary>
                  <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
                    {s.facts.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </details>
              )}
              {s.brands.length > 0 && (
                <p className="mt-3 text-xs text-ink-faint">
                  {t("c.ws.inDb")}{" "}
                  {s.brands.map((b, i) => (
                    <span key={b}>
                      {i > 0 && ", "}
                      <Link href={`/brands/${encodeURIComponent(b)}`} className="underline hover:text-ink-muted">
                        {b}
                      </Link>
                    </span>
                  ))}
                </p>
              )}
              {s.note && <p className="mt-1 text-xs text-ink-faint">{s.note}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-4">
                <Link href={`/wholesale/${s.slug}`} className="inline-flex items-center rounded-full bg-matcha px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-forest">
                  {t("c.ws.profile")}
                </Link>
                <ShortlistButton slug={s.slug} name={s.name} />
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-sm text-matcha underline hover:text-forest">
                  {t("c.ws.page")}
                  <span className="sr-only">{t("c.ws.pageSr", { name: s.name })}</span>
                  <span aria-hidden="true" className="ml-1">↗</span>
                </a>
                <span className="ml-auto text-xs text-ink-faint">{t("c.ws.checked", { date: dateFmt.format(new Date(`${s.verified}T00:00:00Z`)) })}</span>
              </div>
            </li>
          );
        })}
      </ul>
      {shown.length > limit && (
        <p className="mt-5 text-center">
          <button type="button" onClick={() => setLimit((n) => n + 24)} className="w-full rounded-full border border-matcha bg-paper-raised px-6 py-3 text-sm font-medium text-forest hover:bg-matcha-soft sm:w-auto">
            Show more suppliers ({shown.length - limit} left)
          </button>
        </p>
      )}
      {shown.length === 0 && (
        <p className="mt-6 text-ink-muted">
          {t("c.ws.noMatch")}{" "}
          <button type="button" onClick={clear} className="text-matcha underline hover:text-forest">
            {t("c.ws.clearAll")}
          </button>
          .
        </p>
      )}
      <p className="mt-6 text-xs text-ink-faint">{t("c.ws.f.note")}</p>
      <WholesaleShortlistTray />
    </div>
  );
}
