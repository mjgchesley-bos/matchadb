import { sellerSignal } from "@/lib/seller-signals";
import { getT } from "@/i18n/server";
import { fmtNum, type Locale } from "@/i18n/config";

// Star rating on a product card: the average and the number of ratings the SELLER publishes on its own product page.
// Shown only when the seller publishes one, and always labelled as the seller's figure (it is not a MatchaDB rating).
// The average is never shown without the count (Baymard: shoppers distrust an average with no number of ratings beside it).
export function SellerStars({ productId, lang = "en" }: { productId: number; lang?: Locale }) {
  const s = sellerSignal(productId);
  if (!s || s.r == null || s.n == null) return null;
  const t = getT(lang);
  const rating = s.r.toFixed(1);
  const count = fmtNum(lang, s.n);
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.8rem] text-ink-muted" role="img" aria-label={t("pc.sellerRating", { rating, count })}>
      <span aria-hidden="true" className="relative inline-block whitespace-nowrap text-[0.95rem] leading-none tracking-[0.05em] text-line-strong">
        ★★★★★
        <span className="absolute inset-y-0 left-0 overflow-hidden text-gold" style={{ width: `${(s.r / 5) * 100}%` }}>★★★★★</span>
      </span>
      <span aria-hidden="true" className="font-semibold tabular-nums text-ink">{rating}</span>
      <span aria-hidden="true" className="tabular-nums">({count})</span>
      <span aria-hidden="true" className="text-ink-faint">{t("pc.sellerSite")}</span>
    </span>
  );
}
