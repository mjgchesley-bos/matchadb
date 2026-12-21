import { ProductHeader } from "@/components/PageLead";
import { ProductPackage } from "@/components/ProductPackage";
import { packageOptions } from "@/lib/package-options";
import type { Metadata } from "next";
import { Fragment } from "react";
import Image from "next/image";
import Link from "@/i18n/Link";
import { notFound } from "next/navigation";
import { ownedPageFreshness } from "@/lib/cafe-owner-page-server";
import { OWNER_ID_BASE } from "@/lib/b2c-overlay";
import { getProductById, getRelatedProducts, getBrandProducts, getComparablePrices, recheckOwnerListings } from "@/lib/db";
import { getPriceInsight } from "@/lib/product-insight";
import { productKind, productKindLabel } from "@/lib/product-kinds";
import { formatPrice, formatPriceVariant } from "@/lib/price";
import { getExternalLinkInfo } from "@/lib/links";
import { BrandLogo, gradeLabel } from "@/components/product-cards";
import { ProductCard } from "@/components/ProductCard";
import { getBrandLogoPath } from "@/lib/logos";
import { getRegionInfo, regionCountry } from "@/lib/regions";
import { REGION_CONTENT } from "@/lib/region-content";
import { cultivarSlugFor } from "@/lib/cultivars";
import { JsonLd } from "@/components/JsonLd";
import { ShippingNote } from "@/components/ShippingNote";
import { FavoriteButton } from "@/components/FavoriteButton";
import { ProductRating } from "@/components/ProductRating";
import { ShelfButtons } from "@/components/ShelfButtons";
import { CompareButton } from "@/components/CompareButton";
import { Comments } from "@/components/Comments";
import { LazyMount } from "@/components/LazyMount";
import { usd30 } from "@/lib/unit-price";
import { SITE_URL } from "@/lib/site";
import { langOf } from "@/i18n/params";
import { isLocale, type Locale } from "@/i18n/config";
import { getT, getTV, type TFn, type TVFn } from "@/i18n/server";
import { pageAlternates } from "@/i18n/seo";

type Product = NonNullable<Awaited<ReturnType<typeof getProductById>>>;

// Shared between the meta description and the on-page tagline under the
// product name -- same real facts (grade, region, cultivar), just two
// different renderings of one source of truth instead of two copies that
// can drift.
function buildFactsLine(product: Product, t: TFn, tv: TVFn, lang: Locale): string | null {
  const details: string[] = [];
  if (product.grade) details.push(gradeLabel(product.grade, tv));
  if (product.region) details.push(t("prod.facts.region", { region: tv("region", product.region) }));
  if (product.cultivar) details.push(t("prod.facts.cultivar", { cultivar: product.cultivar }));
  return details.length > 0 ? details.join(lang === "ja" || lang === "zh" ? "、" : ", ") : null;
}

function buildProductDescription(product: Product | null, t: TFn, tv: TVFn, lang: Locale, insightClause?: string): string {
  if (!product) return "";
  const parts: string[] = [t("prod.desc.by", { product: product.product_name, brand: product.brand_name })];
  const factsLine = buildFactsLine(product, t, tv, lang);
  if (factsLine) parts.push(factsLine);
  const price = formatPrice(product);
  if (price.kind === "resolved") parts.push(price.text);
  if (insightClause) parts.push(insightClause);
  const body = parts.join(" — ");
  const tail = t("prod.desc.tail");
  const text = body.length + tail.length <= 160 ? body + tail : body + ".";
  // Google shows roughly 160 characters; cut on a word boundary, not mid-word.
  return text.length > 160 ? text.slice(0, 157).replace(/\s+\S*$/, "") + "…" : text;
}

// People search for "<product> matcha", and the product name alone often
// doesn't say "matcha" (e.g. "Hukuju"). The layout appends " | MatchaDB" (11
// chars); keep the whole title near 60 characters so it isn't truncated.
function buildProductTitle(product: Product, t: TFn): string {
  const hasMatcha = /matcha|抹茶|말차|맛차/i.test(product.product_name);
  // Hojicha, genmaicha and the like are not called matcha just because this is a matcha database.
  const base = t(hasMatcha || productKind(product.brand_name, product.product_name) ? "prod.title.plain" : "prod.title.matcha", { product: product.product_name, brand: product.brand_name });
  const suffix = t("prod.title.suffix");
  return base.length + suffix.length + 11 <= 60 ? base + suffix : base;
}

// Cached at the CDN for a day, rebuilt in the background: without generateStaticParams Next renders this page from scratch on EVERY request
// (each crawler hit cost compute time; AWS Amplify bill Nov 2026). Built the first time someone asks, then kept; owners' saves refresh their page at once.
export const revalidate = 86400;
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; id: string }>;
}): Promise<Metadata> {
  recheckOwnerListings();
  const { id, lang: rawLang } = await params;
  const lang: Locale = isLocale(rawLang) ? rawLang : "en";
  const t = getT(lang);
  const tv = getTV(lang);
  const productId = Number(id);
  if (!Number.isFinite(productId)) return {};
  const product = await getProductById(productId);
  if (!product) return {};

  const insight = getPriceInsight(product.id, await getComparablePrices(), lang, t, tv);
  const title = buildProductTitle(product, t);
  const description = buildProductDescription(product, t, tv, lang, insight?.shortClause);
  const alternates = pageAlternates(lang, `/products/${product.id}`);

  return {
    title,
    description,
    alternates,
    openGraph: { title, description, url: alternates.canonical },
  };
}

type Primitive = string | number | boolean;
const isPrimitive = (v: unknown): v is Primitive => typeof v === "string" || typeof v === "number" || typeof v === "boolean";

// Entries such as "20g Branded CAN": $30.24 and "20g Branded BOX": $30.24 are the same size at the same price in two
// packagings. Listing both looks like a duplicate, so they are shown as one line: "20g Branded CAN / BOX".
function mergeSameSizeSamePrice(entries: [string, Primitive][]): [string, Primitive][] {
  const words = (l: string) => l.split(/\s+/).filter(Boolean);
  const groups = new Map<string, [string, Primitive][]>();
  for (const e of entries) {
    const k = `${String(e[1])}|${words(e[0])[0]?.toLowerCase() ?? ""}`;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return [...groups.values()].map((g) => {
    if (g.length === 1) return g[0];
    const first = words(g[0][0]);
    let common = first.length;
    for (const [l] of g) {
      const w = words(l);
      let i = 0;
      while (i < common && i < w.length && w[i].toLowerCase() === first[i].toLowerCase()) i++;
      common = i;
    }
    const head = first.slice(0, common).join(" ");
    const tails = g.map(([l]) => words(l).slice(common).join(" ")).filter(Boolean);
    const label = common > 0 && tails.length === g.length ? `${head} ${tails.join(" / ")}` : g.map(([l]) => l).join(" / ");
    return [label, g[0][1]] as [string, Primitive];
  });
}

// A disclosed value as people read it: plain text, a bullet list, or labeled rows. Never raw JSON.
function DisclosedValue({ value }: { value: unknown }) {
  if (value == null || value === "") return null;
  if (isPrimitive(value)) return <span className="whitespace-pre-wrap">{String(value)}</span>;
  if (Array.isArray(value)) {
    const items = value.filter((x) => x != null && x !== "");
    if (items.length === 1) return <DisclosedValue value={items[0]} />;
    return (
      <ul className="list-disc pl-5 flex flex-col gap-1">
        {items.map((x, i) => (
          <li key={i}>
            <DisclosedValue value={x} />
          </li>
        ))}
      </ul>
    );
  }
  let entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v != null && v !== "");
  if (entries.length >= 2 && entries.every(([, v]) => isPrimitive(v))) entries = mergeSameSizeSamePrice(entries as [string, Primitive][]);
  return (
    <dl className="grid grid-cols-1 gap-x-5 gap-y-1.5 sm:grid-cols-[minmax(7rem,auto)_1fr]">
      {entries.map(([k, v]) => (
        <Fragment key={k}>
          <dt className="text-ink-muted">{humanizeKey(k)}</dt>
          <dd>
            <DisclosedValue value={v} />
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}

function humanizeKey(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// tasting_notes was consolidated from ~70 differently-named source fields: each " | "-separated line is
// usually "Some Label: text" ("Tasting Notes Flavor: ...", "Aroma: ...", "Texture: ...", "Flavor Profile Tags:
// Earthy, Umami") and the label spelling varies. This turns the lines into two things the page can show at a
// glance: short descriptor words as chips, and longer sentences under a canonical label (Flavor, Aroma,
// Texture...). Junk lines ("... Disclosed: true", "conflicting descriptions found") are dropped.
const TASTE_ORDER = ["flavor", "aroma", "texture", "finish", "sweetness", "bitterness", "umami", "appearance", "notes"] as const;
type TasteKey = (typeof TASTE_ORDER)[number];
const TASTE_LABELS: [RegExp, TasteKey][] = [
  [/aroma|fragrance|scent|smell/, "aroma"],
  [/texture|mouthfeel|body|froth|foam/, "texture"],
  [/finish|aftertaste|length/, "finish"],
  [/sweet/, "sweetness"],
  [/bitter|astring/, "bitterness"],
  [/umami/, "umami"],
  [/colou?r|appearance|liquor/, "appearance"],
  [/flavou?r|taste|tasting|profile|description|character/, "flavor"],
];

function parseTasting(raw: string): { chips: string[]; rows: { key: TasteKey; items: string[] }[] } {
  const chips: string[] = [];
  const seen = new Set<string>();
  const rows = new Map<TasteKey, string[]>();
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const addChip = (c: string) => {
    const k = c.toLowerCase();
    if (!seen.has(k) && chips.length < 14) {
      seen.add(k);
      chips.push(cap(c));
    }
  };
  for (const line of raw.split(" | ")) {
    const m = line.match(/^([^:]{2,60}):\s*(.+)$/);
    const label = (m ? m[1] : "").trim().toLowerCase();
    const value = (m ? m[2] : line).trim();
    if (!value || /^(true|false|n\/a|none|unknown|not disclosed)$/i.test(value)) continue;
    if (/disclosed/.test(label) || /conflicting descriptions|see contradictions/i.test(value)) continue;
    const tagLabel = /tags|category|descriptors?/.test(label);
    let key: TasteKey = "notes";
    if (!label) key = "flavor";
    else for (const [re, k] of TASTE_LABELS) if (re.test(label)) { key = k; break; }
    // Short descriptive phrases become chips (flavor lines only); longer ones become bullets under the label.
    const bullets: string[] = [];
    for (const seg of value.split(/;\s*/).map((x) => x.trim()).filter(Boolean)) {
      const quoted = /["\u201c\u201d]|'\w[^']*\w'/.test(seg);
      const parts = seg.split(/,\s*/).map((x) => x.trim()).filter(Boolean);
      const shortList = !quoted && parts.length >= 2 && parts.length <= 10 && parts.every((x) => x.length <= 42 && !/[.!?]$/.test(x));
      if ((tagLabel || key === "flavor") && shortList) parts.forEach(addChip);
      else if ((tagLabel || key === "flavor") && !quoted && seg.length <= 42 && !/[.!?]$/.test(seg)) addChip(seg);
      else bullets.push(cap(seg));
    }
    if (bullets.length) rows.set(key, [...(rows.get(key) ?? []), ...bullets]);
  }
  return { chips, rows: TASTE_ORDER.filter((k) => rows.has(k)).map((k) => ({ key: k, items: rows.get(k) as string[] })) };
}

// "disclosed" fields were extracted by many independent research passes
// over 728 different product pages, so the same two kinds of noise show up
// under dozens of different key spellings rather than one consistent name.
// Excluded here:
//  - page/listing titles -- just restate the product name already shown in
//    the H1 above, so they're pure duplication, not new information.
//  - SKUs / product codes -- a retailer inventory number, not something a
//    matcha shopper cares about.
// Deliberately NOT excluded: keys that merely contain "title" or "sku" as
// part of a different, genuinely informative field -- e.g. a Japanese-
// language product name, or brand claims that happen to reference a SKU --
// since those aren't redundant or irrelevant, just named loosely by
// whichever research pass wrote them.
const REDUNDANT_DISCLOSED_KEYS = new Set([
  "title",
  "subtitle",
  "page_title",
  "meta_title",
  "full_title",
  "full_title_on_page",
  "full_page_title",
  "listed_title",
  "listing_title",
  "amazon_listing_title",
  "amazon_us_listing_title",
  "canonical_page_title",
  "h1_page_title",
  "on_page_title",
  "official_title",
  "official_page_title",
  "official_product_title",
  "product_page_title",
  "product_title",
  "full_product_title",
  "full_listed_title",
  "full_listing_title",
  "full_name_as_listed_in_url_title",
  "page_title_tagline",
  "page_title_url_slug",
  "page_title_variants",
  "sku",
  "sku_field",
  "sku_1_pack",
  "sku_30g",
  "sku_80g",
  "product_code_sku",
  "related_sku_noted",
]);

// One section of the page (chosen design, 2026-12-02): a thin line above, a small heading, no box.
const KICK = "text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-forest";
const BTN = "inline-flex items-center justify-center rounded-full border border-line-strong bg-paper-raised px-5 py-2 text-sm font-medium text-ink transition-colors hover:border-matcha hover:bg-matcha-soft";
const CHIP = "rounded-full bg-matcha-soft px-3 py-1 text-xs font-medium text-forest";
// Ratings and reviews are shared components; this only gives them the same thin line above as the other sections.
const FRAMED = "mt-8 border-t border-line pt-7 [&>section]:mt-0";

function SectionCard({ id, title, children }: { id: string; title: React.ReactNode; children: React.ReactNode; flush?: boolean }) {
  return (
    <section aria-labelledby={id} className="mt-8 border-t border-line pt-7">
      <h2 id={id} className="mb-4 text-2xl font-semibold tracking-[-0.02em] text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

// note already fully self-describes its own provenance -- e.g. "Ceremonial-
// grade published estimate -- Goto et al., ..." or "Disclosed on the
// brand's own product page: 27-40mg" (see scripts/compounds-extract.mjs) --
// so it's shown as-is rather than behind a second, redundant label restating
// the same thing in different words (grade_research/cultivar_research are
// real published lab measurements for matcha of that grade or cultivar in
// general, never this specific tin's own measured value -- but the note
// text already says that itself).
function CompoundCard({
  label,
  mgPerGram,
  note,
}: {
  label: string;
  mgPerGram: number | null | undefined;
  note: string | null | undefined;
}) {
  if (!note) return null;
  return (
    <div className="border border-line rounded-sm bg-paper-raised p-4">
      <p className="font-mono text-[0.65rem] tracking-[0.15em] uppercase text-ink-faint mb-1.5">
        {label}
      </p>
      {mgPerGram != null && (
        <p className="text-2xl font-display font-semibold text-ink tabular-nums">
          {mgPerGram} <span className="text-sm font-sans font-normal text-ink-muted">mg/g</span>
        </p>
      )}
      <p className="text-xs text-ink-faint mt-2 leading-relaxed">{note}</p>
    </div>
  );
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ lang: string; id: string }>;
}) {
  recheckOwnerListings();
  const { id } = await params;
  const lang = await langOf(params);
  const t = getT(lang);
  const tv = getTV(lang);
  const productId = Number(id);
  if (!Number.isFinite(productId)) notFound();

  const product = await getProductById(productId);
  if (productId >= OWNER_ID_BASE) await ownedPageFreshness();  // a business's own listing: cache for minutes, not a day
  if (!product) notFound();

  const disclosedEntries = Object.entries(product.disclosed || {}).filter(
    ([key]) => !REDUNDANT_DISCLOSED_KEYS.has(key)
  );
  const externalLink = getExternalLinkInfo(product.source_url);
  const productUrl = pageAlternates(lang, `/products/${product.id}`).canonical;
  const logoPath = getBrandLogoPath(product.brand_name);
  const factsLine = buildFactsLine(product, t, tv, lang);
  // Only a figure the brand states on its own product page is shown. Grade- or cultivar-level research estimates are
  // not measurements of this product, so they are never displayed.
  const brandStated = (n?: string | null) => (n && n.startsWith("Disclosed on the brand") ? n : null);
  const theanineNote = brandStated(product.l_theanine_note);
  const egcgNote = brandStated(product.egcg_note);
  const hasCompounds = Boolean(theanineNote || egcgNote);
  const taste = product.tasting_notes ? parseTasting(product.tasting_notes) : null;
  const hasTaste = Boolean(taste && (taste.chips.length > 0 || taste.rows.length > 0));
  const regionInfo = getRegionInfo(product.region);
  const insight = getPriceInsight(product.id, await getComparablePrices(), lang, t, tv);

  const stats: { label: string; value: string; href?: string }[] = [];
  const kind = productKind(product.brand_name, product.product_name);
  if (product.grade && !kind) stats.push({ label: t("prod.stat.grade"), value: gradeLabel(product.grade, tv) });
  if (product.cultivar) {
    const cultivarSlug = cultivarSlugFor(product.cultivar);
    stats.push({ label: t("prod.stat.cultivar"), value: product.cultivar, href: cultivarSlug ? `/cultivars/${cultivarSlug}` : undefined });
  }
  if (product.region) {
    const regionContent = REGION_CONTENT[product.region];
    stats.push({
      label: t("prod.stat.region"),
      value: tv("region", product.region),
      href: regionContent ? `/regions/${regionContent.slug}` : undefined,
    });
  }
  if (product.organic_certified === 1) stats.push({ label: t("prod.stat.cert"), value: t("prod.stat.organic") });

  const facts: { label: string; value: string; href?: string; external?: boolean }[] = [
    { label: t("prod.stat.brand"), value: product.brand_name, href: `/brands/${encodeURIComponent(product.brand_name)}` },
    ...stats,
    ...(externalLink ? [{ label: t("prod.stat.sold"), value: externalLink.hostname, href: externalLink.url, external: true }] : []),
  ];

  const [relatedProducts, brandProducts] = await Promise.all([
    getRelatedProducts({ id: product.id, region: product.region, grade: product.grade }, 3),
    getBrandProducts(product.brand_name),
  ]);
  const moreFromBrand = brandProducts.filter((p) => p.id !== product.id).slice(0, 3);

  // the drawn package: sizes as the seller lists them, with the price in the seller's own currency
  const money = (n: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
  const sizes = packageOptions(product.priceVariants, product.disclosed || {}, product.price_size_grams).map((o) => ({
    ...o,
    price: o.native != null && o.currency && product.price_link_only !== 1 ? `${money(o.native, o.currency)}${o.currency !== "USD" && o.usd ? ` (~$${o.usd.toFixed(2)})` : ""}` : null,
  }));

  return (
    <main className="cafe-look flex-1 max-w-6xl mx-auto w-full px-6 py-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Product",
          name: product.product_name,
          brand: { "@type": "Brand", name: product.brand_name },
          description: buildProductDescription(product, t, tv, lang, insight?.shortClause),
          url: productUrl,
          ...(product.owner_photo ? { image: product.owner_photo } : {}),
          ...(product.price_usd != null
            ? {
                offers: {
                  "@type": "Offer",
                  price: product.price_usd,
                  priceCurrency: "USD",
                  url: externalLink?.url ?? productUrl,
                },
              }
            : {}),
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "MatchaDB", item: SITE_URL },
            {
              "@type": "ListItem",
              position: 2,
              name: product.brand_name,
              item: `${SITE_URL}/brands/${encodeURIComponent(product.brand_name)}`,
            },
            { "@type": "ListItem", position: 3, name: product.product_name, item: productUrl },
          ],
        }}
      />
      <nav aria-label={t("prod.crumb.aria")} className="flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
        <Link href="/" className="hover:text-matcha transition-colors">
          MatchaDB
        </Link>
        <span aria-hidden="true">/</span>
        <Link href="/browse" className="hover:text-matcha transition-colors">
          {t("nav.search.long")}
        </Link>
        <span aria-hidden="true">/</span>
        <Link href={`/brands/${encodeURIComponent(product.brand_name)}`} className="hover:text-matcha transition-colors">
          {product.brand_name}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-ink-faint truncate">{product.product_name}</span>
      </nav>

      {/* Header: a real photo leads when there is one, else a drawing of a package, captioned as a drawing. Never a made-up product photo. */}
      <ProductHeader
        id={String(product.id)}
        name={product.product_name}
        ownerPhoto={product.owner_photo}
        art={
          <ProductPackage
            key={product.id}
            brand={product.brand_name}
            name={product.product_name}
            grade={product.grade ? gradeLabel(product.grade, tv) : null}
            options={sizes}
            flavors={product.flavorTags.map((f) => ({ key: f, label: tv("flavor", f) }))}
            words={{
              sizes: t("prod.art.sizes"), tin: t("prod.art.tin"), bag: t("prod.art.bag"), box: t("prod.art.box"), note: t("prod.art.note"), noPrice: t("prod.price.onPage"),
              source: externalLink && sizes.length ? t("prod.art.source", { host: externalLink.hostname }) : null,
            }}
          />
        }
        logo={logoPath ? <BrandLogo brandName={product.brand_name} size={56} maxWidth={240} allowTallerThanSize plain /> : undefined}
      >
        <div>
          <p className={KICK}>
            <Link href={`/brands/${encodeURIComponent(product.brand_name)}`} className="hover:text-matcha transition-colors">
              {product.brand_name}
            </Link>
          </p>
          <h1 className="mt-2.5 font-display text-4xl font-semibold leading-[1.02] text-ink text-balance sm:text-6xl">{product.product_name}</h1>
          {factsLine && <p className="mt-3 max-w-[42em] text-lg leading-relaxed text-ink-muted">{factsLine}</p>}
          {(kind || product.grade || product.region || product.cultivar || product.flavorTags.length > 0 || product.organic_certified === 1) && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {kind && <span className="rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold text-ink">{productKindLabel(kind, lang)}</span>}
              {product.grade && !kind && <span className="rounded-full bg-matcha px-3 py-1 text-xs font-semibold text-paper">{gradeLabel(product.grade, tv)}</span>}
              {product.region && <span className={CHIP}>{tv("region", product.region)}</span>}
              {product.cultivar && <span className={CHIP}>{product.cultivar}</span>}
              {product.flavorTags.map((tag) => (
                <span key={tag} className={CHIP}>{tv("flavor", tag)}</span>
              ))}
              {product.organic_certified === 1 && <span className="rounded-full bg-gold-soft px-3 py-1 text-xs font-medium text-gold">{t("prod.stat.organic")}</span>}
            </div>
          )}
          <div className="cafe-actions mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 border-y border-line py-3">
            {externalLink && (
              <a data-primary href={externalLink.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-forest">
                {externalLink.amazon ? t("prod.link.amazon") : t("prod.link.view")} &rarr;
              </a>
            )}
            <CompareButton productId={product.id} productName={product.product_name} brand={product.brand_name} />
            <FavoriteButton compact productId={product.id} productName={product.product_name} />
          </div>
          <ShelfButtons productId={product.id} productName={product.product_name} />
          <ShippingNote brand={product.brand_name} lang={lang} />
          {product.provided_by_brand === 1 && (
            <div className="mt-4 max-w-[42em] rounded-[10px] border border-matcha bg-matcha-soft px-4 py-3">
              <p className={KICK}>{product.owner_seller ? t("pc.bySeller", { name: product.owner_seller }) : t("pc.byBrand")}</p>
              {product.owner_description && <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink">{product.owner_description}</p>}
              <p className="mt-1.5 text-xs text-ink-muted">{product.owner_seller ? t("prod.owner.noteSeller", { name: product.owner_seller }) : t("prod.owner.note")}</p>
            </div>
          )}
          <section aria-labelledby="facts-h" className="mt-7">
            <h2 id="facts-h" className={KICK}>{t("prod.sec.facts")}</h2>
            <dl className="mt-3">
              {facts.map((r) => (
                <div key={r.label} className="grid grid-cols-[38%_1fr] gap-3 border-t border-line py-2.5 text-[0.95rem] first:border-t-0">
                  <dt className="pt-0.5 text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-ink-faint">{r.label}</dt>
                  <dd className="min-w-0 break-words text-ink">
                    {r.href && r.external ? (
                      <a href={r.href} target="_blank" rel="noopener noreferrer" className="text-matcha underline decoration-line-strong underline-offset-2 hover:text-forest">
                        {r.value} &#8599;
                      </a>
                    ) : r.href ? (
                      <Link href={r.href} className="text-matcha underline decoration-line-strong underline-offset-2 hover:text-forest">
                        {r.value}
                      </Link>
                    ) : (
                      r.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </ProductHeader>

      {product.not_found === 1 && (
        <div className="mt-6 rounded-[10px] border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100">
          <strong>{t("prod.unverifiable.label")}</strong> {t("prod.unverifiable.body")}
        </div>
      )}

      {/* The band: what it is, how it tastes, what it costs. The taste column appears only when the brand describes the taste. */}
      <div className={`mt-8 grid grid-cols-1 gap-x-10 gap-y-8 border-t border-line pt-7 ${hasTaste ? "md:grid-cols-2" : ""}`}>
        {hasTaste && taste && (
          <section aria-labelledby="tasting-h">
            <h2 id="tasting-h" className={KICK}>{t("prod.sec.tasting")}</h2>
            <div className="mt-3">
            {taste.chips.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {taste.chips.map((c) => (
                  <li key={c} className="rounded-full bg-matcha-soft px-3.5 py-1.5 text-sm font-medium text-forest">
                    {c}
                  </li>
                ))}
              </ul>
            )}
            {taste.rows.length > 0 && (
              <dl className={`${taste.chips.length > 0 ? "mt-4 " : ""}grid gap-x-6 gap-y-4 grid-cols-1`}>
                {taste.rows.map((r) => (
                  <Fragment key={r.key}>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-matcha sm:pt-1">{t(`prod.taste.${r.key}` as "prod.taste.flavor")}</dt>
                    <dd className="text-[0.95rem] leading-relaxed text-ink">
                      {r.items.length === 1 ? (
                        r.items[0]
                      ) : (
                        <ul className="flex flex-col gap-1.5">
                          {r.items.map((it) => (
                            <li key={it} className="flex gap-2.5">
                              <span aria-hidden="true" className="mt-[0.6rem] h-1.5 w-1.5 shrink-0 rounded-full bg-matcha" />
                              <span>{it}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </dd>
                  </Fragment>
                ))}
              </dl>
            )}
            </div>
          </section>
        )}
        <section aria-labelledby="price-h">
          <h2 id="price-h" className={KICK}>{t("f.price")}</h2>
          <div className="[&>*:first-child]:mt-3">
          {(() => {
            const price = formatPrice(product, t("price.converted"));
            const hasMultipleSizes = product.priceVariants.length > 1;
            if (price.kind === "unresolved") {
              return (
                <p className="mt-5 text-ink-faint italic">
                  {product.source_url ? t("prod.price.seeSite") : t("prod.price.notConfirmed")}
                </p>
              );
            }
            if (price.kind === "linkOnly") {
              return <p className="mt-5 text-ink-faint italic">{t("prod.price.onPage")}</p>;
            }
            return (
              <div className="mt-5">
                <p
                  className={`text-3xl font-display font-semibold tabular-nums ${
                    price.caution ? "text-amber-400" : "text-ink"
                  }`}
                >
                  {hasMultipleSizes ? t("prod.price.from") : ""}
                  {price.text}
                </p>
                {product.price_per_gram != null && (
                  <p className="text-sm text-ink-muted mt-1">
                    {t("prod.price.per30", { price: usd30(product.price_per_gram) })} <span className="text-ink-faint">{t("prod.price.per30note")}</span>
                  </p>
                )}
                {price.caution && (
                  <p className="text-xs text-amber-400 mt-1">{t("prod.price.doubleCheck")}</p>
                )}
              </div>
            );
          })()}

          {product.price_link_only === 1 ? (
            <p className="mt-2 text-xs text-ink-faint">
              {t("prod.price.byCount")}
            </p>
          ) : product.price_usd != null && product.price_size_grams == null ? (
            <p className="mt-2 text-xs text-ink-faint">
              {t("prod.price.noSize")}
            </p>
          ) : (
            product.priceVariants.length > 0 &&
            product.priceVariants.every((v) => v.needs_review === 1) && (
              <p className="mt-2 text-xs text-ink-faint">
                {t("prod.price.unsure")}
              </p>
            )
          )}
          </div>
        </section>
      </div>

      {/* Ratings and reviews stay near the top, as on cafe pages. */}
      <div className={FRAMED}>
        <ProductRating productId={product.id} productName={product.product_name} className="mb-5 max-w-md" />
        <LazyMount><Comments alwaysOpen targetType="product" targetKey={String(product.id)} subject={product.product_name} /></LazyMount>
      </div>

      {insight && (
        <SectionCard id="context-h" title={t("prod.sec.context")}>
          <p className="text-ink-muted leading-relaxed max-w-2xl">{insight.sentences.join(" ")}</p>
          <p className="text-xs text-ink-faint mt-3 max-w-2xl">
            {t("prod.ctx.basis", { n: insight.basis })}{" "}
            {insight.regionSlug && (
              <>
                <Link href={`/regions/${insight.regionSlug}`} className="underline">
                  {t("prod.ctx.region", { region: tv("region", product.region ?? "") })}
                </Link>
                {" · "}
              </>
            )}
            <Link href="/about" className="underline">
              {t("prod.ctx.how")}
            </Link>
          </p>
        </SectionCard>
      )}

      {regionInfo && (
        <SectionCard id="sourcing-h" title={t("prod.sec.sourcing")}>
          <div className="relative w-full max-w-2xl aspect-[8/5] rounded-sm overflow-hidden border border-line">
            <Image
              src={`/region-thumbnails/${product.region}.png`}
              alt={t("prod.map.alt", { name: tv("region", product.region ?? ""), country: regionCountry(regionInfo.country, lang) })}
              fill
              sizes="(min-width: 768px) 672px, 100vw"
              className="object-cover"
            />
          </div>
          <p className="text-sm text-ink-muted mt-2">
            {tv("region", product.region ?? "")}, {regionCountry(regionInfo.country, lang)}
          </p>
          <Link href="/map" className="text-sm text-matcha hover:text-forest transition-colors">
            {t("prod.map.full")} &rarr;
          </Link>
        </SectionCard>
      )}

      {hasCompounds && (
        <SectionCard id="composition-h" title={t("prod.sec.composition")}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CompoundCard
              label="L-theanine"
              mgPerGram={product.l_theanine_mg_g}
              note={theanineNote}
            />
            <CompoundCard
              label="EGCG"
              mgPerGram={product.egcg_mg_g}
              note={egcgNote}
            />
          </div>
        </SectionCard>
      )}

      {product.priceVariants.length > 0 && (
        <SectionCard id="pricing-h" title={t("prod.sec.pricing")} flush>
          <div className="max-w-2xl divide-y divide-line border-y border-line">
            {product.priceVariants.map((v) => {
              const { text, caution } = formatPriceVariant(v, { or: t("prod.var.or"), multi: t("prod.var.multi"), inferred: t("prod.var.inferred"), usd: t("prod.var.usd") });
              return (
                <div
                  key={v.id}
                  className={`px-1 py-3 text-sm tabular-nums ${
                    caution ? "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30" : "text-ink"
                  }`}
                >
                  {text}
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}

      {disclosedEntries.length > 0 && (
        <SectionCard id="details-h" title={t("prod.sec.details")} flush>
          <details className="group">
            <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-4 rounded-[10px] border border-line bg-paper-raised px-5 py-4 text-sm font-medium text-ink transition-colors hover:bg-matcha-soft focus-visible:outline-2 focus-visible:outline-matcha [&::-webkit-details-marker]:hidden">
              <span>
                {t(disclosedEntries.length === 1 ? "prod.details.summary.one" : "prod.details.summary.other", { n: disclosedEntries.length })}
              </span>
              <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-matcha bg-matcha text-paper shadow-sm transition-transform group-open:rotate-180">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3.5 6l4.5 4.5L12.5 6" />
                </svg>
              </span>
            </summary>
            {lang !== "en" && <p className="border-t border-line px-4 pt-3 text-xs text-ink-faint">{t("prod.details.note")}</p>}
            <dl className="divide-y divide-line border-t border-line px-4">
              {disclosedEntries.map(([key, value]) => (
                <div key={key} className="py-3.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                  <dt className="text-sm font-medium text-ink-faint">{humanizeKey(key)}</dt>
                  <dd className="text-sm text-ink"><DisclosedValue value={value} /></dd>
                </div>
              ))}
            </dl>
          </details>
        </SectionCard>
      )}

      {product.page_notes && (
        <SectionCard id="notes-h" title={t("prod.sec.notes")}>
          <p className="text-sm text-ink-muted leading-relaxed">{product.page_notes}</p>
        </SectionCard>
      )}

      {moreFromBrand.length > 0 && (
        <SectionCard id="brand-h" title={t("prod.more.brand", { brand: product.brand_name })}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {moreFromBrand.map((p) => (
              <ProductCard key={p.id} product={p} lang={lang} />
            ))}
          </div>
          <Link
            href={`/brands/${encodeURIComponent(product.brand_name)}`}
            className="inline-block mt-4 text-sm text-matcha hover:text-forest transition-colors"
          >
            {t("prod.viewAll", { brand: product.brand_name })} &rarr;
          </Link>
        </SectionCard>
      )}

      {relatedProducts.length > 0 && (
        <SectionCard
          id="related-h"
          title={
            product.region && product.grade
              ? t("prod.more.both", { grade: tv("grade", product.grade), region: tv("region", product.region) })
              : product.region
                ? t("prod.more.region", { region: tv("region", product.region) })
                : t("prod.more.grade", { grade: tv("grade", product.grade ?? "") })
          }
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} lang={lang} />
            ))}
          </div>
        </SectionCard>
      )}

    </main>
  );
}
