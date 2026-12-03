import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/i18n/Link";
import { getProducts, getFilterOptions, getFacetCounts, getStats, getTieredPicks, getHiddenMatches, getPopularProducts, getProductsByIds, type BrowseFilters } from "@/lib/db";
import { getCommunityPopularIds } from "@/lib/popular";
import { PopularRail } from "@/components/PopularRail";
import { headers } from "next/headers";
import { resolveShipsTo, shipRegionFromHeaders } from "@/lib/shipping";
import { shipRegionLabel } from "@/components/ShippingNote";
import { getT, getTV } from "@/i18n/server";
import { isLocale, fmtNum, type Locale } from "@/i18n/config";
import { pageAlternates } from "@/i18n/seo";
import { toStr, toArr, toNum } from "@/lib/searchParams";
import { ProductCard, TieredPickCard } from "@/components/ProductCard";
import { MobileCollapse } from "@/components/MobileCollapse";
import { FilterForm } from "@/components/FilterForm";
import { SortSelect } from "@/components/SortSelect";
import { gradeLabel } from "@/components/product-cards";
import { SORT_KEYS, toSortKey } from "@/lib/seller-signals";

// The full search experience: every filter, the largest page size on the
// site. The home page embeds the same filter form but shows fewer results
// and links here for the rest.
const PAGE_SIZE = 48;
const RAIL_SIZE = 4;

// Canonical always points at the bare, unfiltered URL -- filter/search query
// strings produce near-duplicate content (the same 728 products re-sliced),
// which would otherwise dilute this page's ranking across dozens of indexed
// variants instead of consolidating it on one authoritative URL.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  return {
    title: t("b.meta.title"),
    description: t("b.meta.description"),
    alternates: pageAlternates(lang, "/browse"),
  };
}

export default async function BrowsePage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { lang: rawLang } = await params;
  if (!isLocale(rawLang)) notFound();
  const lang: Locale = rawLang;
  const t = getT(lang);
  const n = (x: number) => fmtNum(lang, x);
  const sp = await searchParams;

  const filters: BrowseFilters = {
    q: toStr(sp.q),
    brand: toStr(sp.brand),
    grades: toArr(sp.grade),
    region: toStr(sp.region),
    flavors: toArr(sp.flavor),
    uses: toArr(sp.use),
    organicOnly: toStr(sp.organicOnly) === "1",
    hasContradictionsOnly: toStr(sp.hasContradictionsOnly) === "1",
    wholesaleOnly: toStr(sp.wholesaleOnly) === "1",
    minPrice: toNum(sp.minPrice),
    maxPrice: toNum(sp.maxPrice),
    // No choice made yet: start from where the visitor is. "any" (the Any option, or the show-all link) turns it off.
    shipsTo: toStr(sp.ships) ? resolveShipsTo(toStr(sp.ships)) : shipRegionFromHeaders(await headers()),
    sort: toSortKey(toStr(sp.sort)),
    page: toNum(sp.page) || 1,
    pageSize: PAGE_SIZE,
  };

  // With nothing filtered, the default list is a brand-by-brand mix of well-known staples instead of one
  // brand's whole catalogue (the plain ordering put a single brand at the top).
  const noFiltersSelected =
    !filters.q && !filters.brand && !filters.region && !filters.organicOnly && !filters.hasContradictionsOnly && !filters.wholesaleOnly &&
    filters.minPrice == null && filters.maxPrice == null &&
    filters.grades!.length === 0 && filters.flavors!.length === 0 && filters.uses!.length === 0;
  const wantPage = filters.page || 1;
  // The brand-by-brand mix and the "popular" strip belong to the recommended order only; a chosen sort shows the plain sorted list.
  const defaultList = noFiltersSelected && !filters.sort;

  const [{ products: plainProducts, total, page, totalPages }, filterOptions, tieredPicks, hiddenByShipping, popularPool, communityIds, facetCounts, { productCount, brandCount }] = await Promise.all([
    getProducts(filters),
    getFilterOptions(),
    getTieredPicks(filters),
    filters.shipsTo ? getHiddenMatches(filters) : Promise.resolve({ count: 0, brands: [] as string[] }),
    defaultList ? getPopularProducts(wantPage * PAGE_SIZE + RAIL_SIZE, filters.shipsTo) : Promise.resolve(null),
    defaultList && wantPage === 1 ? getCommunityPopularIds() : Promise.resolve([] as number[]),
    getFacetCounts(filters.shipsTo),
    getStats(),
  ]);
  const mixed = popularPool ? popularPool.slice((wantPage - 1) * PAGE_SIZE, wantPage * PAGE_SIZE) : [];
  const products = mixed.length > 0 ? mixed : plainProducts;

  // "Popular right now", the same column as on the home page: member favorites first, staples to fill.
  let rail: { products: typeof products; fromMembers: number } | null = null;
  if (popularPool && wantPage === 1) {
    const community = (await getProductsByIds(communityIds.slice(0, RAIL_SIZE * 2), filters.shipsTo)).slice(0, RAIL_SIZE);
    const seen = new Set(community.map((p) => p.id));
    const fill = popularPool.slice(PAGE_SIZE).filter((p) => !seen.has(p.id));
    const railProducts = [...community, ...fill].slice(0, RAIL_SIZE);
    if (railProducts.length > 0) rail = { products: railProducts, fromMembers: community.length };
  }
  const hiddenCount = hiddenByShipping.count;
  const hiddenBrands = hiddenByShipping.brands;
  const brandList = hiddenBrands.length <= 3 ? hiddenBrands.join(", ") : t("b.brandsMore", { names: hiddenBrands.slice(0, 3).join(", "), n: hiddenBrands.length - 3 });
  const region = filters.shipsTo ? shipRegionLabel(filters.shipsTo, lang) : "";
  const plural = hiddenCount === 1 ? "one" : "other";
  const showAllHref = (() => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (k === "page" || k === "ships" || !v) continue;
      for (const item of Array.isArray(v) ? v : [v]) params.append(k, item);
    }
    params.set("ships", "any");
    return `/browse?${params.toString()}`;
  })();

  // Applied filters, shown above the results so they can be seen and removed one at a time without opening the filter list
  // (Baymard, Product List UX: an overview of applied filters above the results; wrapped onto lines on phones, never a sideways row).
  const tv = getTV(lang);
  const without = (key: string, value?: string, replace?: string) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (k === "page" || !v) continue;
      for (const item of Array.isArray(v) ? v : [v]) {
        if (k === key && (value === undefined || item === value)) continue;
        params.append(k, item);
      }
    }
    if (replace) params.set(key, replace);
    const s = params.toString();
    return s ? `/browse?${s}` : "/browse";
  };
  const chips: { label: string; href: string }[] = [];
  if (filters.q) chips.push({ label: `${t("f.search")}: ${filters.q}`, href: without("q") });
  if (filters.shipsTo) chips.push({ label: `${t("f.ships")}: ${region}`, href: without("ships", undefined, "any") });
  for (const g of filters.grades!) chips.push({ label: gradeLabel(g, tv), href: without("grade", g) });
  for (const u of filters.uses!) chips.push({ label: `${t("f.use")}: ${tv("use", u)}`, href: without("use", u) });
  if (filters.region) chips.push({ label: tv("region", filters.region), href: without("region") });
  if (filters.brand) chips.push({ label: filters.brand, href: without("brand") });
  for (const f of filters.flavors!) chips.push({ label: tv("flavor", f), href: without("flavor", f) });
  if (filters.minPrice != null) chips.push({ label: `${t("f.min")}${filters.minPrice}`, href: without("minPrice") });
  if (filters.maxPrice != null) chips.push({ label: `${t("f.max")}${filters.maxPrice}`, href: without("maxPrice") });
  if (filters.organicOnly) chips.push({ label: t("f.organic"), href: without("organicOnly") });
  if (filters.wholesaleOnly) chips.push({ label: t("f.wholesale"), href: without("wholesaleOnly") });
  if (filters.hasContradictionsOnly) chips.push({ label: t("af.contradictions"), href: without("hasContradictionsOnly") });
  const clearHref = filters.sort ? `/browse?sort=${filters.sort}` : "/browse";
  const sortNote = filters.sort ? t(filters.sort === "rated" ? "sort.note.rated" : filters.sort === "reviewed" ? "sort.note.reviewed" : filters.sort === "newest" ? "sort.note.newest" : "sort.note.price") : "";

  function pageHref(p: number) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (k === "page" || !v) continue;
      for (const item of Array.isArray(v) ? v : [v]) params.append(k, item);
    }
    params.set("page", String(p));
    return `/browse?${params.toString()}`;
  }

  return (
    <main className="flex-1 max-w-[82rem] mx-auto w-full px-6 py-10">
      <header className="border-b border-line pb-7">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-forest">{t("nav.search.long")}</p>
        <h1 className="mt-2.5 text-[2.4rem] font-semibold leading-[1.05] tracking-[-0.03em] text-ink text-balance sm:text-5xl">{t("b.h1")}</h1>
        <p className="mt-3 max-w-[42em] text-lg leading-relaxed text-ink-muted">{t("b.lede", { products: n(productCount), brands: n(brandCount) })}</p>
      </header>

      <div className="mt-7 grid grid-cols-1 gap-10 md:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="md:sticky md:top-24 md:self-start md:max-h-[calc(100vh-7rem)] md:overflow-y-auto md:overscroll-contain md:pr-3 md:-ml-1.5 md:pl-1.5">
          {/* keyed on the address so "Clear all" and the back button reset the boxes */}
          <MobileCollapse label={noFiltersSelected ? t("f.title") : `${t("f.title")} · ${n(total)}`}>
            <FilterForm key={JSON.stringify(sp)} filters={filters} options={filterOptions} counts={facetCounts} clearHref={clearHref} sort={filters.sort} lang={lang} />
          </MobileCollapse>
        </aside>

        <section>
          {rail && (
            <div className="mb-10">
              <PopularRail products={rail.products} fromMembers={rail.fromMembers} layout="strip" lang={lang} />
            </div>
          )}
          {tieredPicks && (
            <div className="mb-10">
              <p className="mb-4 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-forest">
                {t("pick.eyebrow")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <TieredPickCard label={t("pick.budget")} product={tieredPicks.cheap} lang={lang} />
                <TieredPickCard label={t("pick.mid")} product={tieredPicks.mid} lang={lang} />
                <TieredPickCard label={t("pick.premium")} product={tieredPicks.premium} lang={lang} />
              </div>
            </div>
          )}

          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-semibold text-ink" role="status">
              {t(total === 1 ? "b.found.one" : "b.found.other", { total: n(total) })}
            </p>
            <SortSelect
              value={filters.sort ?? ""}
              label={t("sort.label")}
              options={[{ value: "", label: t("sort.recommended") }, ...SORT_KEYS.map((k) => ({ value: k, label: t(`sort.${k}`) }))]}
            />
          </div>
          {chips.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2" aria-label={t("af.label")} role="group">
              {chips.map((c) => (
                <Link key={c.href + c.label} href={c.href} aria-label={t("af.remove", { name: c.label })} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line-strong bg-paper-raised px-3.5 py-1 text-sm text-ink transition-colors hover:border-matcha sm:min-h-8">
                  {c.label}
                  <span aria-hidden="true" className="text-base leading-none text-ink-faint">&times;</span>
                </Link>
              ))}
              {!noFiltersSelected && (
                <Link href={clearHref} className="inline-flex min-h-10 items-center px-1.5 text-sm font-medium text-matcha underline underline-offset-2 hover:text-forest sm:min-h-8">
                  {t("f.clear")}
                </Link>
              )}
            </div>
          )}
          {sortNote && <p className="mb-3 max-w-[60em] text-xs leading-relaxed text-ink-faint">{sortNote}</p>}
          {filters.shipsTo && hiddenCount > 0 && total === 0 && (
            <div className="mb-5 rounded-sm border border-line-strong bg-gold-soft px-4 py-3 text-sm text-ink-muted" role="status">
              <p className="font-medium text-ink">
                {t(`b.hidden.title.${plural}`, { count: n(hiddenCount), brands: brandList, region })}
              </p>
              <p className="mt-1">
                {t(`b.hidden.body.${plural}`, { region })}{" "}
                <Link href={showAllHref} className="text-matcha hover:text-forest underline">
                  {t(`b.hidden.showAnyway.${plural}`)}
                </Link>
              </p>
            </div>
          )}
          {filters.shipsTo && hiddenCount > 0 && total > 0 && (
            <p className="text-xs text-ink-faint mb-5">
              {t(`b.hidden.inline.${plural}`, { region, count: n(hiddenCount), brands: brandList })}{" "}
              <Link href={showAllHref} className="text-matcha hover:text-forest underline">
                {t("b.hidden.showAll")}
              </Link>
            </p>
          )}
          {!(filters.shipsTo && hiddenCount > 0) && <div className="mb-3" />}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} lang={lang} showListed={filters.sort === "newest"} />
            ))}
          </div>

          {products.length === 0 && hiddenCount === 0 && (
            <p className="text-ink-muted mt-8">{t("h.empty")}</p>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-4 mt-10 text-sm">
              {page > 1 && (
                <Link href={pageHref(page - 1)} className="inline-flex min-h-10 items-center text-ink-muted hover:text-ink transition-colors">
                  &larr; {t("b.prev")}
                </Link>
              )}
              <span className="text-ink-faint font-mono">
                {page} / {totalPages}
              </span>
              {page < totalPages && (
                <Link href={pageHref(page + 1)} className="inline-flex min-h-10 items-center text-ink-muted hover:text-ink transition-colors">
                  {t("b.next")} &rarr;
                </Link>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
