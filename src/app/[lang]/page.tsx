import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "@/i18n/Link";
import {
  getStats,
  getProducts,
  getFilterOptions,
  getTieredPicks,
  getPopularProducts,
  getProductsByIds,
  POPULAR_BRANDS,
  type BrowseFilters,
} from "@/lib/db";
import { toArr, toStr } from "@/lib/searchParams";
import { resolveShipsTo } from "@/lib/shipping";
import { BrandLogo } from "@/components/product-cards";
import { ProductCard, TieredPickCard } from "@/components/ProductCard";
import { MatchTool } from "@/components/MatchTool";
import { PopularRail } from "@/components/PopularRail";
import { getCommunityPopularIds } from "@/lib/popular";
import { JsonLd } from "@/components/JsonLd";
import { SITE_URL, SITE_NAME, CONTACT_EMAIL, SOCIAL_PROFILES } from "@/lib/site";
import { MIN_CAFES_FOR_CITY_PAGE, cityLabel, cityPath, getPlaceIndex } from "@/lib/cafe-places";
import { AboutMatchaDB } from "@/components/AboutMatchaDB";
import { getCafeSlimIndex } from "@/lib/cafes";
import { GUIDES } from "@/lib/guides";
import { SUPPLIERS } from "@/lib/suppliers";
import { HomeCardArt } from "@/components/HomeCardArt";
import { SiteSearch } from "@/components/SiteSearch";
import { HeroLoop } from "@/components/HeroLoop";
import { getT } from "@/i18n/server";
import { isLocale, fmtNum, type Locale } from "@/i18n/config";
import { pageAlternates } from "@/i18n/seo";

// Abbreviated relative to /browse's full result set + pagination -- the home
// page shows a sample plus a link to the full database rather than paging.
const HOME_PAGE_SIZE = 12;
// How many products the "Popular right now" column shows.
const RAIL_SIZE = 4;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const l = isLocale(lang) ? lang : "en";
  if (l !== "en") return { alternates: pageAlternates(l, "/") };
  // The English home page says, by name, what MatchaDB is: its café count comes from the live data.
  const cafes = [...getPlaceIndex().countries.values()].reduce((a, b) => a + b, 0);
  const countries = getPlaceIndex().countries.size;
  const description = `MatchaDB is a free map of ${cafes.toLocaleString("en-US")} cafés that serve matcha in ${countries} countries, and a comparison database of matcha products, brands and wholesale suppliers.`;
  return { title: { absolute: "MatchaDB: Matcha Café Map and Matcha Product Database" }, alternates: pageAlternates(l, "/"), description, openGraph: { description, url: SITE_URL, siteName: SITE_NAME, title: "MatchaDB: matcha café map and product database" } };
}

// Prerendered and served from the CDN, refreshed hourly. The page must not read the request (query string, cookies, headers):
// doing so makes the host render it on every visit, which is what ran up the hosting bill.
export const revalidate = 3600;

export default async function Home({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang: rawLang } = await params;
  if (!isLocale(rawLang)) notFound();
  const lang: Locale = rawLang;
  const t = getT(lang);
  const n = (x: number) => fmtNum(lang, x);
  // The match tool opens the Product database with the visitor's choice, so the home page itself never has filters.
  const sp: Record<string, string | string[] | undefined> = {};
  const { brandCount, productCount } = await getStats();
  const cafeCount = getCafeSlimIndex().size;

  // Home is a matching tool, not a database search -- only grade/use/flavor
  // are exposed here. Search, brand, region, price, and the QA-flag
  // checkboxes are database-search concerns that live on /browse.
  const filters: BrowseFilters = {
    grades: toArr(sp.grade),
    flavors: toArr(sp.flavor),
    uses: toArr(sp.use),
    // Only applied when the visitor picks a region; by default nothing is hidden.
    shipsTo: resolveShipsTo(toStr(sp.ships)),
    page: 1,
    pageSize: HOME_PAGE_SIZE,
  };

  // Before any selection, an alphabetical sample just surfaces whatever
  // brand starts with "A" -- swap in a curated round-robin of popular
  // brands instead. Once a filter is applied, that curation doesn't apply
  // (the visitor is now asking a specific question), so fall back to the
  // normal filtered/alphabetical result set.
  const noFiltersSelected =
    filters.grades!.length === 0 && filters.flavors!.length === 0 && filters.uses!.length === 0;

  const [{ products: defaultProducts, total }, filterOptions, tieredPicks, popularPool, communityIds] = await Promise.all([
    getProducts(filters),
    getFilterOptions(),
    getTieredPicks(filters),
    // A few extra beyond the grid, to top up the "Popular right now" column.
    noFiltersSelected ? getPopularProducts(HOME_PAGE_SIZE + RAIL_SIZE, filters.shipsTo) : Promise.resolve(null),
    noFiltersSelected ? getCommunityPopularIds() : Promise.resolve([] as number[]),
  ]);
  const products = popularPool ? popularPool.slice(0, HOME_PAGE_SIZE) : defaultProducts;

  // "Popular right now": member favorites first, then well-known staples to fill the column. Only on
  // the unfiltered home view; once someone filters, the results get the full width.
  let rail: { products: typeof products; fromMembers: number } | null = null;
  if (popularPool) {
    const community = (await getProductsByIds(communityIds.slice(0, RAIL_SIZE * 2), filters.shipsTo)).slice(0, RAIL_SIZE);
    const seen = new Set(community.map((p) => p.id));
    const fill = popularPool.slice(HOME_PAGE_SIZE).filter((p) => !seen.has(p.id));
    const railProducts = [...community, ...fill].slice(0, RAIL_SIZE);
    if (railProducts.length > 0) rail = { products: railProducts, fromMembers: community.length };
  }

  const seeAllParams = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (!v) continue;
    for (const item of Array.isArray(v) ? v : [v]) seeAllParams.append(k, item);
  }
  const seeAllHref = seeAllParams.toString() ? `/browse?${seeAllParams.toString()}` : "/browse";

  const countryCount = getPlaceIndex().countries.size;
  // the towns with the most matcha cafés, linked from the home page (a way in for people and for search engines)
  const topCities = lang === "en" ? [...getPlaceIndex().cities.values()].filter((c) => c.cafes.length >= MIN_CAFES_FOR_CITY_PAGE).sort((a, b) => b.cafes.length - a.cafes.length).slice(0, 18) : [];
  const stats = [
    { value: n(cafeCount), label: t("h2.s.cafes") },
    { value: n(countryCount), label: t("h2.s.countries") },
    { value: n(productCount), label: t("h2.s.products") },
    { value: n(SUPPLIERS.length), label: t("h2.s.suppliers") },
  ];
  // The three ways in (chosen design, 2026-12-02). Every number is read from the live data.
  const doors = [
    { title: t("h2.c1.t"), text: t("h2.c1.d"), cta: t("h2.c1.b"), href: "/matcha-map", art: "map" as const },
    { title: t("h2.c2.t"), text: t("h2.c2.d", { brands: n(brandCount) }), cta: t("h2.c2.b"), href: "/browse", art: "compare" as const },
    { title: t("h2.c3.t"), text: t("h2.c3.d", { suppliers: n(SUPPLIERS.length) }), cta: t("h2.c3.b"), href: "/wholesale", art: "wholesale" as const },
  ];


  return (
    <main className="flex-1">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": `${SITE_URL}/#organization`,
              name: SITE_NAME,
              alternateName: ["Matcha DB", "MatchaDB.com", "Matcha Database"],
              url: SITE_URL,
              logo: { "@type": "ImageObject", url: `${SITE_URL}/logo.png`, width: 512, height: 512 },
              image: `${SITE_URL}/logo.png`,
              email: CONTACT_EMAIL,
              sameAs: SOCIAL_PROFILES.map((p) => p.url),
              description: "MatchaDB is a free directory of cafés that serve matcha and a comparison database of matcha products, brands and wholesale suppliers.",
              knowsAbout: ["Matcha", "Japanese green tea", "Matcha cafés", "Matcha wholesale"],
            },
            {
              "@type": "WebSite",
              "@id": `${SITE_URL}/#website`,
              name: SITE_NAME,
              alternateName: ["Matcha DB", "MatchaDB.com"],
              url: SITE_URL,
              inLanguage: ["en", "ja", "ko", "zh", "es", "fr", "de"],
              publisher: { "@id": `${SITE_URL}/#organization` },
              potentialAction: {
                "@type": "SearchAction",
                target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/search?q={search_term_string}` },
                "query-input": "required name=search_term_string",
              },
            },
          ],
        }}
      />
      <section className="mx-auto max-w-[74rem] px-6 pt-10 pb-10 sm:pt-14">
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
          <div>
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-forest">MatchaDB</p>
            <h1 className="mt-3 text-[2.6rem] font-semibold leading-[1.04] tracking-[-0.035em] text-ink text-balance sm:text-6xl">{t("h.hero.title")}</h1>
            <p className="mt-5 max-w-[30em] text-lg leading-relaxed text-ink-muted sm:text-[1.2rem]">
              {t("h2.lede", { cafes: n(cafeCount), countries: n(countryCount), products: n(productCount), brands: n(brandCount), suppliers: n(SUPPLIERS.length) })}
            </p>
            <p className="mt-7 flex flex-wrap gap-3">
              <Link href="/matcha-map" className="rounded-full bg-matcha px-5 py-2.5 text-[0.95rem] font-semibold text-paper transition-colors hover:bg-forest">{t("h2.cta.near")}</Link>
              <Link href="/browse" className="rounded-full border border-matcha px-5 py-2.5 text-[0.95rem] font-medium text-matcha transition-colors hover:bg-matcha-soft">{t("h2.cta.compare")}</Link>
            </p>
            <div className="mt-7 max-w-md"><SiteSearch variant="hero" /></div>
          </div>
          <HeroLoop alts={(["h.loop.1", "h.loop.2", "h.loop.3", "h.loop.5", "h.loop.6", "h.loop.7", "h.loop.8", "h.loop.9", "h.loop.10"] as const).map((k) => t(k))} />
        </div>
      </section>

      <section className="mx-auto max-w-[74rem] px-6">
        <div className="grid gap-4 border-t border-line pt-8 md:grid-cols-3">
          {doors.map((d) => (
            <div key={d.href} className="flex flex-col overflow-hidden rounded-[10px] border border-line bg-paper-raised">
              <Link href={d.href} tabIndex={-1} aria-hidden="true" className="block border-b border-line"><HomeCardArt kind={d.art} /></Link>
              <div className="flex flex-1 flex-col p-6">
                <h2 className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">{d.title}</h2>
                <p className="mt-2 mb-5 text-ink-muted">{d.text}</p>
                <Link href={d.href} className="mt-auto w-fit rounded-full border border-matcha px-4 py-2 text-[0.95rem] font-medium text-matcha transition-colors hover:bg-matcha-soft">{d.cta}</Link>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-8 grid grid-cols-2 gap-6 rounded-xl bg-matcha px-7 py-7 text-paper sm:grid-cols-4 sm:px-9">
          {stats.map((s) => (
            <div key={s.label}>
              <div className="text-[2.1rem] font-bold leading-tight tracking-[-0.03em] tabular-nums">{s.value}</div>
              <div className="text-sm text-paper/85">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-[74rem] px-6 pt-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-loop/banner-powder-on-slate-1800.webp"
          srcSet="/images/hero-loop/banner-powder-on-slate-900.webp 900w, /images/hero-loop/banner-powder-on-slate-1800.webp 1800w"
          sizes="(min-width: 1184px) 1136px, 100vw"
          alt={t("h.loop.4")}
          width={1800}
          height={662}
          loading="lazy"
          decoding="async"
          className="block h-auto w-full rounded-xl object-cover lg:aspect-[21/5]"
        />
      </section>

      <section className="max-w-6xl mx-auto px-6 pt-14 pb-2 text-center">
        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-ink mb-8">{t("h.brands.title")}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-8 items-start">
          {POPULAR_BRANDS.map((b) => (
            <Link
              key={b}
              href={`/brands/${encodeURIComponent(b)}`}
              className="group flex flex-col items-center gap-3 p-3 rounded-sm"
            >
              <span className="transition-transform group-hover:-translate-y-0.5">
                <BrandLogo brandName={b} size={88} maxWidth={150} allowTallerThanSize plain logoAlt={t("pc.logoAlt", { brand: b })} />
              </span>
              <span className="text-sm text-ink-muted text-center leading-snug group-hover:text-ink transition-colors">
                {b}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className={`${rail ? "max-w-[88rem]" : "max-w-7xl"} mx-auto px-6 pt-12 pb-16`}>
        <div className="flex flex-col gap-10 lg:flex-row lg:items-start lg:gap-12">
          <aside className="lg:w-72 lg:shrink-0 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:-ml-1.5 lg:pl-1.5">
            <p className="font-mono text-sm tracking-[0.2em] uppercase text-forest mb-6">{t("h.match.eyebrow")}</p>
            <MatchTool filters={filters} options={filterOptions} clearHref="/" target="/browse" compact />
          </aside>

          <div className="min-w-0 flex-1">
            {rail && (
              <div className="mb-8 xl:hidden">
                <PopularRail products={rail.products} fromMembers={rail.fromMembers} layout="strip" lang={lang} />
              </div>
            )}
            {tieredPicks && !noFiltersSelected && (
              <div className="mb-10">
                <p className="font-mono text-sm tracking-[0.2em] uppercase text-forest mb-4">
                  {t("pick.eyebrow")}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <TieredPickCard label={t("pick.budget")} product={tieredPicks.cheap} lang={lang} />
                  <TieredPickCard label={t("pick.mid")} product={tieredPicks.mid} lang={lang} />
                  <TieredPickCard label={t("pick.premium")} product={tieredPicks.premium} lang={lang} />
                </div>
              </div>
            )}

            <p className="text-sm text-ink-muted mb-5">
              {t(total === 1 ? "list.showing.one" : "list.showing.other", { shown: n(products.length), total: n(total) })}
            </p>

            {products.length > 0 ? (
              <div className={`grid grid-cols-1 sm:grid-cols-2 ${rail ? "" : "xl:grid-cols-3"} gap-4`}>
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} lang={lang} />
                ))}
              </div>
            ) : (
              <p className="text-ink-muted">{t("h.empty")}</p>
            )}

            {total > products.length && (
              <div className="mt-8 text-center">
                <Link
                  href={seeAllHref}
                  className="group inline-flex items-center gap-2 text-matcha hover:text-forest font-medium transition-colors"
                >
                  {t("h.seeAll", { total: n(total) })}
                  <span className="transition-transform group-hover:translate-x-1">&rarr;</span>
                </Link>
              </div>
            )}
          </div>

          {rail && (
            <aside className="hidden xl:block xl:w-64 xl:shrink-0 xl:sticky xl:top-24">
              <PopularRail products={rail.products} fromMembers={rail.fromMembers} layout="column" lang={lang} />
            </aside>
          )}
        </div>
      </section>

      {topCities.length > 0 && (
        <section className="max-w-5xl mx-auto px-6 pb-12" aria-labelledby="home-cities">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h2 id="home-cities" className="font-display text-2xl sm:text-3xl font-semibold text-ink">Matcha by city</h2>
            <Link href="/cafes/in" className="text-matcha hover:text-forest text-sm whitespace-nowrap">All cities &rarr;</Link>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {topCities.map((c) => (
              <Link key={`${c.cc}/${c.slug}`} href={cityPath(c)} className="rounded-full border-2 border-line-strong px-4 py-2 text-sm font-medium text-ink-muted hover:border-matcha hover:text-matcha transition-colors">
                {cityLabel(c, lang)} ({c.cafes.length})
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="max-w-5xl mx-auto px-6 pb-12">
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-ink">{t("h.guides.title")}</h2>
          <Link href="/guides" className="text-matcha hover:text-forest text-sm whitespace-nowrap">
            {t("h.guides.all")} &rarr;
          </Link>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {GUIDES.map((g) => (
            <Link
              key={g.slug}
              href={`/guides/${g.slug}`}
              className="rounded-full border-2 border-line-strong px-4 py-2 text-sm font-medium text-ink-muted hover:border-matcha hover:text-matcha transition-colors"
            >
              {g.h1}
            </Link>
          ))}
        </div>
      </section>

      {lang === "en" && <AboutMatchaDB />}
    </main>
  );
}
