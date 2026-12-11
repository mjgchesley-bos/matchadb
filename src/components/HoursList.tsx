// Opening hours kept short: the first two lines, the rest behind "Show more". A plain <details>, so it needs no script and every line is still in
// the page for search engines. Three lines or fewer are simply shown.
export type HoursRow = { label?: string; value: string };

export function HoursList({ rows, more, less, lang }: { rows: HoursRow[]; more: string; less: string; lang?: string }) {
  const cut = rows.length > 3 ? 2 : rows.length;
  const list = (items: HoursRow[]) => (
    <dl lang={lang}>
      {items.map((r) => (
        <div key={`${r.label ?? ""}${r.value}`} className="flex items-baseline justify-between gap-4 border-t border-line py-2 text-[0.95rem]">
          {r.label && <dt className="font-medium text-ink">{r.label}</dt>}
          <dd className={`tabular-nums text-ink ${r.label ? "text-right" : ""}`}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <div className="mt-3">
      {list(rows.slice(0, cut))}
      {rows.length > cut && (
        <details className="group">
          <summary className="w-fit cursor-pointer list-none border-t border-transparent py-2 text-sm font-medium text-matcha underline underline-offset-2 hover:text-forest [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">{more}</span>
            <span className="hidden group-open:inline">{less}</span>
          </summary>
          {list(rows.slice(cut))}
        </details>
      )}
    </div>
  );
}
