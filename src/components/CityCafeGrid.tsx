"use client";

import { useState } from "react";
import Link from "@/i18n/Link";

// The city page's café list as tag cards (chosen design, 2026-12-02): what a place is and offers, readable before you click.
// Every tag is a fact we already hold for the café (matcha focus, a menu link, a priced item from its own menu, hours, its category);
// nothing is scored or estimated. All cards are in the server-rendered page; the chips only hide and show them.
export type CityCard = { slug: string; name: string; place: string; specialist: boolean; menu: boolean; item: string | null; hours: string | null; cat: string | null };
type Filter = "all" | "specialist" | "menu" | "hours" | "price";
export type CityGridLabels = { all: string; specialist: string; menu: string; hours: string; price: string; none: string };

const chip = "rounded-full border px-3 py-0.5 text-[0.8rem]";

export function CityCafeGrid({ cafes, labels }: { cafes: CityCard[]; labels: CityGridLabels }) {
  const [f, setF] = useState<Filter>("all");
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
      {filters.length > 1 && (
        <p className="mt-4 flex flex-wrap gap-2">
          {filters.map((k) => (
            <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)} className={`${chip} cursor-pointer py-1 transition-colors ${f === k ? "border-matcha bg-matcha font-semibold text-paper" : "border-line-strong bg-paper-raised text-ink hover:border-matcha"}`}>
              {labels[k]}
              {k !== "all" && <span className={`ml-1.5 tabular-nums ${f === k ? "text-paper/80" : "text-ink-faint"}`}>{cafes.filter(test[k]).length}</span>}
            </button>
          ))}
        </p>
      )}
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cafes.map((c) => (
          <li key={c.slug} hidden={!test[f](c)} className="rounded-[10px] border border-line bg-paper-raised p-5 transition-colors hover:border-matcha">
            <Link href={`/cafes/${c.slug}`} className="text-[1.05rem] font-semibold leading-snug text-ink hover:text-matcha">{c.name}</Link>
            <span className="mt-0.5 block text-[0.8rem] text-ink-faint">{c.place}</span>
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
