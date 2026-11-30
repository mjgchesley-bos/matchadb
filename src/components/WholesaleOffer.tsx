import type { Supplier } from "@/lib/suppliers";
import type { getT } from "@/i18n/server";

// What a supplier offers wholesale, from the facts MatchaDB checked on its own pages. The facts are sorted into labelled tiles
// (minimum order, pricing, samples...) with their figures picked out, so a buyer can scan instead of reading a list.
type Key = "minimum" | "pricing" | "samples" | "private" | "shipping" | "quality" | "payment" | "range" | "packaging" | "other";

// First match wins, so the narrower subjects come first.
const RULES: [Key, RegExp][] = [
  ["private", /private[- ]label|white[- ]label|\bOEM\b|own (brand|label)|custom(\s|-)?(label|blend|pack)/i],
  ["samples", /\bsamples?\b/i],
  ["minimum", /minimum|\bMOQ\b/i],
  ["payment", /\bpay(ment|pal|ing)?\b|bank transfer|credit card|net \d+|invoice/i],
  ["shipping", /\bship(s|ped|ping)?\b|deliver|freight|FedEx|\bDHL\b|warehouse|lead time/i],
  ["quality", /certif|\borganic\b|\bJAS\b|\blab(oratory)?\b|\btest(s|ed|ing)?\b|pesticide|\bCOA\b|kosher|halal|gluten|heavy metal/i],
  ["pricing", /[$€£¥]\s?\d|\bpric(e|es|ing)\b|discount|\bquote|partner program/i],
  ["range", /\bgrades?\b|cultivar|variet|\borigin|\bUji\b|Kagoshima|Nishio|\bYame\b|Shizuoka|range|line-?up|hojicha|tencha|flavou?r/i],
  ["packaging", /\b\d+\s?(kg|g)\b|\bbags?\b|\btins?\b|\bcans?\b|pouch|\bcases?\b|sachet/i],
];
const ORDER: Key[] = ["minimum", "pricing", "samples", "range", "packaging", "private", "shipping", "payment", "quality", "other"];

const ICONS: Record<Key, React.ReactNode> = {
  minimum: <path d="M4 20V10l8-6 8 6v10H4zM9 20v-6h6v6" />,
  pricing: <path d="M3 12l9-9h9v9l-9 9-9-9zM16.5 7.5h.01" />,
  samples: <path d="M9 3h6M10 3v6L5 19a1.5 1.5 0 001.4 2h11.2a1.5 1.5 0 001.4-2L14 9V3M7.5 15h9" />,
  range: <path d="M12 21c0-7 3-12 8-13-0 8-4 12-8 13zm0 0c0-5-2-9-8-10 0 6 3 9 8 10z" />,
  packaging: <path d="M3 8l9-5 9 5v8l-9 5-9-5V8zm0 0l9 5 9-5m-9 5v8" />,
  private: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3z" />,
  shipping: <path d="M3 6h11v10H3V6zm11 4h4l3 3v3h-7v-6zM7 19.5a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6zm10 0a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z" />,
  payment: <path d="M3 6h18v12H3V6zm0 4h18M6.5 15h4" />,
  quality: <path d="M12 3l8 3v6c0 4.5-3.4 7.8-8 9-4.6-1.2-8-4.5-8-9V6l8-3zm-3.5 9l2.5 2.5 4.5-5" />,
  other: <path d="M12 21a9 9 0 100-18 9 9 0 000 18zm0-10v5m0-8h.01" />,
};

// Prices, weights and counts stand out from the sentence around them.
const FIGURE = /((?:US|CA|AU)?[$€£¥]\s?\d[\d,.]*(?:\s?(?:per|\/)\s?(?:kg|g|can|bag|unit))?|\b\d[\d,.]*\+?\s?(?:kg|g|cans?|bags?|units?|sachets?|countries|business days|days|weeks|months|%)(?![\w]))/g;
const marked = (text: string) => text.split(FIGURE).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-forest">{part}</strong> : part));

export function WholesaleOffer({ s, t }: { s: Supplier; t: ReturnType<typeof getT> }) {
  const groups = new Map<Key, string[]>();
  for (const fact of s.facts) {
    const lead = fact.split(/[;:]/)[0];   // the subject is usually the first clause ("Whole-leaf tencha ...; ... test sample")
    const key = (RULES.find(([, re]) => re.test(lead)) ?? RULES.find(([, re]) => re.test(fact)))?.[0] ?? "other";
    groups.set(key, [...(groups.get(key) ?? []), fact]);
  }
  const tiles = ORDER.filter((k) => groups.has(k));
  const mono = "font-mono text-xs uppercase tracking-[0.2em] text-forest";
  const pill = "rounded-full border border-matcha bg-paper-raised px-3 py-1 text-sm text-forest";
  return (
    <section className="mt-6 overflow-hidden rounded-md border-2 border-matcha bg-paper-raised shadow-sm" aria-labelledby="offer-h">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-matcha/30 bg-gradient-to-r from-matcha-soft to-paper-raised px-5 py-4 sm:px-6">
        <h2 id="offer-h" className={mono}>{t("ws.slug.offer")}</h2>
        {s.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {s.tags.map((x) => (
              <li key={x} className="rounded-full bg-matcha px-3 py-0.5 text-xs font-medium text-paper">{t(`c.ws.tag.${x}` as "c.ws.tag.bulk")}</li>
            ))}
          </ul>
        )}
      </div>
      {tiles.length > 0 && (
        <ul className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6">
          {tiles.map((k, i) => (
            // an odd last tile takes the whole row, so the grid never ends on a hole
            <li key={k} className={`rounded-md border-2 border-line bg-paper p-4 ${tiles.length % 2 === 1 && i === tiles.length - 1 ? "sm:col-span-2" : ""}`}>
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-matcha-soft text-forest">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[k]}</svg>
                </span>
                <h3 className={mono}>{t(`ws.slug.cat.${k}` as "ws.slug.offer")}</h3>
              </div>
              <div className="mt-3 flex flex-col gap-2 text-sm leading-relaxed text-ink">
                {groups.get(k)!.map((f) => (
                  <p key={f} className="[&:not(:first-child)]:border-t [&:not(:first-child)]:border-line [&:not(:first-child)]:pt-2">{marked(f)}</p>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {s.note && <p className="px-5 pb-4 text-xs leading-snug text-ink-faint sm:px-6">{s.note}</p>}
      <div className="flex flex-wrap items-end justify-between gap-4 border-t-2 border-matcha/30 bg-matcha-soft px-5 py-4 sm:px-6">
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          {s.how.length > 0 && (
            <div>
              <dt className={mono}>{t("ws.slug.offer.how")}</dt>
              <dd className="mt-2 flex flex-wrap gap-1.5">{s.how.map((h) => <span key={h} className={pill}>{t(`c.ws.how.${h}` as "c.ws.how.form")}</span>)}</dd>
            </div>
          )}
          {(s.serves ?? []).length > 0 && (
            <div>
              <dt className={mono}>{t("ws.slug.offer.ships")}</dt>
              <dd className="mt-2 flex flex-wrap gap-1.5">{(s.serves ?? []).map((x) => <span key={x} className={pill}>{t(`c.ws.serves.${x}` as "c.ws.serves.us")}</span>)}</dd>
            </div>
          )}
        </dl>
        <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-forest">
          {t("ws.slug.offer.open")} &#8599;
        </a>
      </div>
    </section>
  );
}
