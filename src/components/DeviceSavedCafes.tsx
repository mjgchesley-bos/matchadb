"use client";

import { useEffect, useState } from "react";
import Link from "@/i18n/Link";
import { cafeSlug, type CafeSlim } from "@/lib/cafe-types";
import { deviceSaves, setDeviceSaves } from "@/lib/device-saves";
import { useT } from "@/i18n/client";

type Row = { id: string; name: string; slug: string; place: string };

// The cafés saved in this browser, shown on "My matcha" before signing in.
export function DeviceSavedCafes() {
  const t = useT();
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    const ids = deviceSaves();
    if (!ids.length) return;
    let live = true;
    Promise.all(["us", "ca", "eu", "jp", "kr", "au", "nz", "sea", "hktw"].map((k) => fetch(`/data/cafes-slim-${k}.json`).then((r) => (r.ok ? (r.json() as Promise<CafeSlim[]>) : [])).catch(() => []))).then((lists) => {
      const by = new Map(lists.flat().map((r) => [r[0], r]));
      if (live)
        setRows(ids.flatMap((id) => {
          const r = by.get(id);
          return r ? [{ id, name: r[1], slug: cafeSlug({ id: r[0], name: r[1], city: r[3], state: r[4], cc: r[9] }), place: !r[9] || r[9] === "US" ? `${r[3]}, ${r[4]}` : r[3] }] : [];
        }));
    });
    return () => {
      live = false;
    };
  }, []);
  if (!rows.length) return null;
  return (
    <section aria-labelledby="device-saved" className="mt-8 rounded-md border-2 border-line bg-paper-raised p-5">
      <h2 id="device-saved" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{t("c.acct.device")}</h2>
      <p className="mt-1 text-sm text-ink-muted">{t("c.acct.deviceP")}</p>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-4 py-3">
            <Link href={`/cafes/${r.slug}`} className="min-w-0 text-ink hover:text-matcha">
              <span className="font-medium">{r.name}</span>
              <span className="ml-2 text-sm text-ink-faint">{r.place}</span>
            </Link>
            <button type="button" onClick={() => { setDeviceSaves(deviceSaves().filter((x) => x !== r.id)); setRows((l) => l.filter((x) => x.id !== r.id)); }} className="shrink-0 cursor-pointer text-sm text-ink-muted underline hover:text-ink">
              {t("c.acct.remove")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
