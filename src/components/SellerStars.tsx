import { sellerSignal } from "@/lib/seller-signals";
import { getT } from "@/i18n/server";
import { fmtNum, type Locale } from "@/i18n/config";

// Figures on a product card that MatchaDB did not produce itself: the star average and number of ratings the SELLER publishes
// on its own product page and, when asked for, the date the seller listed the product.
// Owner rule (2026-12-03): anything pulled from elsewhere names its source right beside it, so each line ends "Source: <site>".
// The average is never shown without the count (Baymard: shoppers distrust an average with no number of ratings beside it).
export function SellerStars({ productId, source, showListed = false, lang = "en" }: { productId: number; source?: string; showListed?: boolean; lang?: Locale }) {
  const s = sellerSignal(productId);
  if (!s) return null;
  const t = getT(lang);
  const from = source ? t("pc.source", { host: source.replace(/^www\./, "") }) : t("pc.sellerSite");
  const hasRating = s.r != null && s.n != null;
  const listed = showListed && s.d ? new Intl.DateTimeFormat(lang, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(s.d)) : null;
  if (!hasRating && !listed) return null;
  const rating = hasRating ? s.r!.toFixed(1) : "";
  const count = hasRating ? fmtNum(lang, s.n!) : "";
  return (
    <>
      {hasRating && (
        <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.8rem] text-ink-muted">
          <span role="img" aria-label={t("pc.sellerRating", { rating, count })} className="flex items-center gap-x-1.5">
            <span aria-hidden="true" className="relative inline-block whitespace-nowrap text-[0.95rem] leading-none tracking-[0.05em] text-line-strong">
              ★★★★★
              <span className="absolute inset-y-0 left-0 overflow-hidden text-gold" style={{ width: `${(s.r! / 5) * 100}%` }}>★★★★★</span>
            </span>
            <span aria-hidden="true" className="font-semibold tabular-nums text-ink">{rating}</span>
            <span aria-hidden="true" className="tabular-nums">({count})</span>
          </span>
          <span className="text-xs text-ink-faint">{from}</span>
        </span>
      )}
      {listed && (
        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.8rem] text-ink-muted">
          <span>{t("pc.listed", { date: listed })}</span>
          <span className="text-xs text-ink-faint">{from}</span>
        </span>
      )}
    </>
  );
}
