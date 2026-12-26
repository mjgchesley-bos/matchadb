import Link from "@/i18n/Link";
import type { ProductRow } from "@/lib/db";
import { formatPrice } from "@/lib/price";
import { usd30 } from "@/lib/unit-price";
import { productKind, productKindLabel } from "@/lib/product-kinds";
import { getExternalLinkInfo } from "@/lib/links";
import { ShippingChip } from "./ShippingNote";
import { BrandLogo } from "./product-cards";
import { SellerStars } from "./SellerStars";
import { getT, getTV } from "@/i18n/server";
import type { Locale } from "@/i18n/config";

// showListed: also print the date the seller listed the product (used when the list is sorted by newest).
export function ProductCard({ product: p, lang = "en", showListed = false, hideBrand = false, compact = false }: { product: ProductRow; lang?: Locale; showListed?: boolean; hideBrand?: boolean; compact?: boolean }) {
  const link = getExternalLinkInfo(p.source_url);
  const t = getT(lang);
  const tv = getTV(lang);
  const linkLabel = link ? (link.hostname.includes("amazon.") ? t("pc.viewAmazon") : t("pc.viewProduct")) : "";
  const price = formatPrice(p, t("price.converted"));
  const kind = productKind(p.brand_name, p.product_name);
  const soft = "rounded-full border border-line bg-paper px-2.5 py-0.5 font-medium text-ink-muted";
  return (
    <div className="flex flex-col rounded-[10px] border border-line bg-white p-5 transition-colors hover:border-ink">
      <Link href={`/products/${p.id}`} className="flex flex-1 flex-col">
        {!hideBrand && (
          <span className="flex h-7 items-center justify-between gap-3">
            <span className="text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-ink-faint">{p.brand_name}</span>
            <BrandLogo brandName={p.brand_name} size={24} maxWidth={92} plain logoAlt={t("pc.logoAlt", { brand: p.brand_name })} />
          </span>
        )}
        <span className={`mt-1.5 text-[1.05rem] font-semibold leading-snug text-ink${compact ? " line-clamp-2 min-h-[2.9rem]" : ""}`}>{p.product_name}</span>
        {!compact && <SellerStars productId={p.id} source={link?.hostname} showListed={showListed} lang={lang} />}
        <div className={`mt-3 mb-3 flex flex-wrap gap-1.5 text-xs${compact ? " h-6 overflow-hidden" : ""}`}>
          {kind && <span className="rounded-full border border-line bg-paper px-2.5 py-0.5 font-semibold text-ink">{productKindLabel(kind, lang)}</span>}
          {p.grade && !kind && <span className="rounded-full bg-matcha px-2.5 py-0.5 font-semibold text-paper">{tv("grade", p.grade)}</span>}
          {p.region && <span className={soft}>{tv("region", p.region)}</span>}
          {p.organic_certified === 1 && <span className="rounded-full bg-gold-soft px-2.5 py-0.5 text-gold">{t("pc.organic")}</span>}
          <ShippingChip brand={p.brand_name} lang={lang} />
          {p.provided_by_brand === 1 && <span className="rounded-full border border-matcha px-2.5 py-0.5 font-medium text-forest">{p.owner_seller ? t("pc.bySeller", { name: p.owner_seller }) : t("pc.byBrand")}</span>}
          {p.not_found === 1 && (
            <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 font-medium text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
              {t("pc.unverifiable")}
            </span>
          )}
        </div>
        <span className={`mt-auto flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-line pt-3 text-sm`}>
          {price.kind === "unresolved" ? (
            <span className="italic text-ink-faint">{p.source_url ? t("pc.seeWebsite") : t("pc.priceNotConfirmed")}</span>
          ) : price.kind === "linkOnly" ? (
            <span className="italic text-ink-faint">{t("pc.pricingOnPage")}</span>
          ) : (
            <>
              {/* per 30 g leads, so cards compare at a glance; only from a size the seller states */}
              {!price.caution && p.price_per_gram != null ? (
                <>
                  <span className="text-lg font-semibold tabular-nums text-ink">{t("prod.price.per30", { price: usd30(p.price_per_gram) })}</span>
                  <span className={`text-xs tabular-nums text-ink-faint${compact ? " w-full truncate" : ""}`}>{price.text}</span>
                </>
              ) : (
                <span className="font-semibold tabular-nums text-ink">
                  {price.text}
                  {price.caution && <span className="ml-1 text-amber-600">&#9888;</span>}
                </span>
              )}
            </>
          )}
        </span>
      </Link>
      {link && (
        <a href={link.url} target="_blank" rel="noopener noreferrer" className={`mt-1 inline-flex min-h-10 items-center gap-x-1 text-xs text-matcha transition-colors hover:text-forest sm:mt-2.5 sm:min-h-0${compact ? " flex-nowrap whitespace-nowrap overflow-hidden" : " flex-wrap"}`}>
          {linkLabel} &rarr; <span className={`text-ink-faint${compact ? " truncate" : ""}`}>{link.hostname}</span>
        </a>
      )}
    </div>
  );
}

// Same info as ProductCard, but as the featured "one per price tier" pick --
// bolder border and a tier-name badge instead of the plain brand/grade line.
export function TieredPickCard({ label, product: p, lang = "en" }: { label: string; product: ProductRow; lang?: Locale }) {
  const t = getT(lang);
  const price = formatPrice(p, t("price.converted"));
  const link = getExternalLinkInfo(p.source_url);
  const linkLabel = link ? (link.hostname.includes("amazon.") ? t("pc.viewAmazon") : t("pc.viewProduct")) : "";
  return (
    <div className="flex flex-col gap-1 rounded-[10px] border border-matcha bg-paper-raised p-5 transition-colors hover:bg-matcha-soft">
      <Link href={`/products/${p.id}`} className="flex flex-col gap-1">
        <span className="inline-block self-start rounded-full bg-matcha text-paper px-2.5 py-0.5 text-xs font-medium tracking-wide mb-1">
          {label}
        </span>
        <span className="flex items-center gap-2">
          <BrandLogo brandName={p.brand_name} logoAlt={t("pc.logoAlt", { brand: p.brand_name })} />
          <span className="text-base font-bold text-ink">{p.brand_name}</span>
        </span>
        <span className="text-sm text-ink-muted leading-snug">{p.product_name}</span>
        {link && <span className="text-xs text-ink-faint truncate">{link.hostname}</span>}
        {price.kind === "resolved" && (
          <span className="text-sm mt-1.5 tabular-nums text-ink">{price.text}</span>
        )}
      </Link>
      {link && (
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-matcha hover:text-forest transition-colors mt-1.5"
        >
          {linkLabel} &rarr;
        </a>
      )}
    </div>
  );
}
