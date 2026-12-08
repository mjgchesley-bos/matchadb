"use client";

import { useState } from "react";
import Link from "@/i18n/Link";
import { km, rememberLocation, type LatLng } from "@/lib/approx-location";

// The city page's café list as tag cards (chosen design, 2026-12-02): what a place is and offers, readable before you click.
// Every tag is a fact we already hold for the café (matcha focus, a menu link, a priced item from its own menu, hours, its category);
// nothing is scored or estimated. All cards are in the server-rendered page; the chips only hide and show them.
export type CityCard = { slug: string; name: string; place: string; specialist: boolean; menu: boolean; item: string | null; hours: string | null; cat: string | null; ll: LatLng };
type Filter = "all" | "specialist" | "menu" | "hours" | "price";
export type CityGridLabels = { all: string; specialist: string; menu: string; hours: string; price: string; none: string; near: string; nearFail: string };

const chip = "rounded-full border px-3 py-0.5 text-[0.8rem]";

export function CityCafeGrid({ cafes, labels, miles }: { cafes: CityCard[]; labels: CityGridLabels; miles: boolean }) {
  const [f, setF] = useState<Filter>("all");
  // "Closest to me": asks the browser only when tapped; the position stays in this browser.
  const [me, setMe] = useState<LatLng | null>(null);
  const [nearState, setNearState] = useState<"idle" | "asking" | "failed">("idle");
  const locate = () => {
    if (me) return setMe(null);
    if (!navigator.geolocation) return setNearState("failed");
    setNearState("asking");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        rememberLocation(p.coords.latitude, p.coords.longitude);
        setMe([p.coords.latitude, p.coords.longitude]);
        setNearState("idle");
        window.gtag?.("event", "near_me_sort");
      },
      () => setNearState("failed"),
      { timeout: 10000, maximumAge: 300000 },
    );
  };
  const ordered = me ? [...cafes].sort((a, b) => km(me, a.ll) - km(me, b.ll)) : cafes;
  const away = (c: CityCard) => {
    const d = km(me!, c.ll) / (miles ? 1.609344 : 1);
    return `${d < 10 ? d.toFixed(1) : Math.round(d).toLocaleString("en-US")} ${miles ? "mi" : "km"}`;
  };
  const test: Record<Filter, (c: CityCard) => boolean> = { all: () => true, specialist: (c) => c.specialist, menu: (c) => c.menu, hours: (c) => !!c.hours, price: (c) => !!c.item };
  // a filter is only offered when it would leave some cafés and hide others
  const filters = (["all", "specialist", "menu", "hours", "price"] as Filter[]).filter((k) => {
    if (k === "all") return true;
    const n = cafes.filter(test[k]).length;
    return n > 0 && n < cafes.length;
  });
  const shown = cafes.filter(test[f]);
  return (
    <>
      {(
        <p className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={!!me} disabled={nearState === "asking"} onClick={locate} className={`${chip} inline-flex cursor-pointer items-center gap-1.5 py-1 font-semibold transition-colors disabled:opacity-60 ${me ? "border-matcha bg-matcha text-paper" : "border-matcha bg-paper-raised text-matcha hover:bg-matcha-soft"}`}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true"><path d="M3 11l18-8-8 18-2.5-7.5z" /></svg>
            {labels.near}
          </button>
          {nearState === "failed" && <span className="text-[0.8rem] text-ink-muted" role="status">{labels.nearFail}</span>}
          {filters.length > 1 && filters.map((k) => (
            <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)} className={`${chip} cursor-pointer py-1 transition-colors ${f === k ? "border-matcha bg-matcha font-semibold text-paper" : "border-line-strong bg-paper-raised text-ink hover:border-matcha"}`}>
              {labels[k]}
              {k !== "all" && <span className={`ml-1.5 tabular-nums ${f === k ? "text-paper/80" : "text-ink-faint"}`}>{cafes.filter(test[k]).length}</span>}
            </button>
          ))}
        </p>
      )}
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ordered.map((c) => (
          <li key={c.slug} hidden={!test[f](c)} className="rounded-[10px] border border-line bg-paper-raised p-5 transition-colors hover:border-matcha">
            <Link href={`/cafes/${c.slug}`} className="text-[1.05rem] font-semibold leading-snug text-ink hover:text-matcha">{c.name}</Link>
            <span className="mt-0.5 block text-[0.8rem] text-ink-faint">{me && <strong className="font-semibold text-forest">{away(c)} · </strong>}{c.place}</span>
            {c.hours && <span className="mt-1 block text-[0.8rem] text-ink-muted">{c.hours}</span>}
            <span className="mt-3 flex flex-wrap gap-1.5">
              {c.specialist && <span className={`${chip} border-matcha bg-matcha font-semibold text-paper`}>{labels.specialist}</span>}
              {c.item && <span className={`${chip} border-transparent bg-matcha-soft font-medium text-forest`}>{c.item}</span>}
              {c.menu && <span className={`${chip} border-transparent bg-matcha-soft font-medium text-forest`}>{labels.menu}</span>}
              {c.cat && <span className={`${chip} border-line-strong bg-paper-raised text-ink`}>{c.cat}</span>}
            </span>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="mt-4 text-sm text-ink-muted">{labels.none}</p>}
    </>
  );
}
