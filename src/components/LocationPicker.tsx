"use client";

import { useEffect, useState } from "react";
import { useT } from "@/i18n/client";

export type Loc = { id: string; name: string; place: string };

// Find cafés on the map and collect several of them (a café group's locations). Public map data only (/api/cafes/find).
// The caller decides what to do with the list; see ClaimMoreLocations and the café-owner sign-up step.
export function LocationPicker({ value, onChange, exclude = [] }: { value: Loc[]; onChange: (v: Loc[]) => void; exclude?: string[] }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Loc[] | null>(null);

  useEffect(() => {
    if (q.trim().length < 3) { setFound(null); return; }
    let live = true;
    const timer = setTimeout(() => {
      fetch(`/api/cafes/find?q=${encodeURIComponent(q.trim())}`).then((r) => r.json()).then((j: Loc[]) => live && setFound(j)).catch(() => live && setFound([]));
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [q]);

  const taken = new Set([...value.map((v) => v.id), ...exclude]);
  const input = "w-full rounded-sm border border-line-strong bg-paper px-3 py-2.5 text-base text-ink placeholder:text-ink-faint focus:border-matcha focus:outline-none sm:text-sm";
  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-2" aria-label={t("c.loc.chosen")}>
          {value.map((l) => (
            <li key={l.id} className="flex items-center gap-2 rounded-full border border-matcha bg-matcha-soft py-1 pl-3 pr-1.5 text-sm text-ink">
              <span className="min-w-0 break-words">{l.name} <span className="text-xs text-ink-faint">{l.place}</span></span>
              <button type="button" onClick={() => onChange(value.filter((v) => v.id !== l.id))} aria-label={`${t("c.loc.remove")} ${l.name}`} className="rounded-full px-2 text-ink-muted hover:bg-paper hover:text-ink">×</button>
            </li>
          ))}
        </ul>
      )}
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("c.loc.ph")} aria-label={t("c.loc.ph")} className={input} />
      {found && (
        <ul className="mt-2 flex max-h-56 flex-col divide-y divide-line overflow-y-auto rounded-sm border border-line bg-paper">
          {found.map((c) => (
            <li key={c.id}>
              <button type="button" disabled={taken.has(c.id)} onClick={() => { onChange([...value, c]); setQ(""); setFound(null); }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-matcha-soft disabled:opacity-50">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-ink">{c.name}</span>
                  <span className="block truncate text-xs text-ink-faint">{c.place}</span>
                </span>
                <span className="shrink-0 text-xs font-medium text-forest">{taken.has(c.id) ? t("c.loc.added") : t("c.loc.add")}</span>
              </button>
            </li>
          ))}
          {found.length === 0 && <li className="px-3 py-2.5 text-sm text-ink-muted">{t("c.loc.none")}</li>}
        </ul>
      )}
    </div>
  );
}
