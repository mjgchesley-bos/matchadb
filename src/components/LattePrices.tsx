import Link from "@/i18n/Link";
import { Panel } from "@/components/PageUI";
import { cafeSlug } from "@/lib/cafe-types";
import { latteSummary, moneyLabel, type LattePrice } from "@/lib/jp-prices";

// What a matcha latte costs in one place (Japan, 2026-12-04): the middle price, then every café behind it with the item and price
// exactly as its own menu writes them and a link to that menu. Shown only from five cafés up, so one shop never stands for a town.
type T = (k: string, v?: Record<string, string | number>) => string;

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

export function LattePrices({ list, place, lang, t, className = "mt-6" }: { list: LattePrice[]; place: string; lang: string; t: T; className?: string }) {
  const s = latteSummary(list);
  if (!s) return null;
  const rows = [...list].sort((a, b) => a.amount - b.amount || a.cafe.name.localeCompare(b.cafe.name));
  const OPEN = 10;
  const date = new Date(s.read + "T00:00:00Z").toLocaleDateString(lang, { year: "numeric", month: "long", timeZone: "UTC" });
  const row = (r: LattePrice) => (
    <li key={r.cafe.id} className="py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <Link href={`/cafes/${cafeSlug(r.cafe)}`} className="min-w-0 font-medium text-ink hover:text-matcha">{r.cafe.name}</Link>
        <span className="text-sm tabular-nums text-forest">{r.item} {r.price}</span>
      </div>
      <p className="text-xs text-ink-faint">
        <a href={r.source} target="_blank" rel="noopener nofollow" className="underline hover:text-ink-muted">{t("cafe.hours.source", { host: hostOf(r.source) })}</a>
      </p>
    </li>
  );
  return (
    <Panel id="latte" title={t("latte.h", { place })} className={`${className} scroll-mt-24`}>
      <p className="text-ink">
        <span className="font-display text-3xl font-semibold tabular-nums text-forest">{moneyLabel(s.median, s.cur, lang)}</span>{" "}
        <span className="text-sm text-ink-muted">
          {t("latte.sum", { n: s.n })}
          {s.q1 !== null && s.q3 !== null && s.q1 !== s.q3 ? ` ${t("latte.mid", { q1: moneyLabel(s.q1, s.cur, lang), q3: moneyLabel(s.q3, s.cur, lang) })}` : ""}
        </span>
      </p>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">{t("latte.note", { date })}</p>
      <ul className="mt-3 divide-y divide-line">{rows.slice(0, OPEN).map(row)}</ul>
      {rows.length > OPEN && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm font-medium text-matcha hover:underline">{t("latte.more", { n: rows.length })}</summary>
          <ul className="mt-1 divide-y divide-line">{rows.slice(OPEN).map(row)}</ul>
        </details>
      )}
    </Panel>
  );
}
