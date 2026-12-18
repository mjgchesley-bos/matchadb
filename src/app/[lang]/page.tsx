import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "@/i18n/Link";
import {
  getStats,
  getProducts,
  getPopularProducts,
  type BrowseFilters,
} from "@/lib/db";
import { toArr, toStr } from "@/lib/searchParams";
import { resolveShipsTo } from "@/lib/shipping";
import { ProductCard } from "@/components/ProductCard";
import { JsonLd } from "@/components/JsonLd";
import { SITE_URL, SITE_NAME, CONTACT_EMAIL, SOCIAL_PROFILES } from "@/lib/site";
import { MIN_CAFES_FOR_CITY_PAGE, cityLabel, cityPath, getPlaceIndex } from "@/lib/cafe-places";
import { AboutMatchaDB } from "@/components/AboutMatchaDB";
import { getCafeSlimIndex } from "@/lib/cafes";
import { GUIDES } from "@/lib/guides";
import { SUPPLIERS } from "@/lib/suppliers";
import { HomeCardArt, HOME_CARD_CREDITS } from "@/components/HomeCardArt";
import { BrandMarquee } from "@/components/BrandMarquee";
import { SiteSearch } from "@/components/SiteSearch";
import { HeroLoop } from "@/components/HeroLoop";
import { homeAlts, photoSrc } from "@/lib/photos";
import { getT } from "@/i18n/server";
import { isLocale, fmtNum, type Locale } from "@/i18n/config";
import { pageAlternates } from "@/i18n/seo";

// How many products the "Popular right now" row shows.
const HOME_POPULAR = 4;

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
  const { brandCount, productCount } = await getStats();
  const cafeCount = getCafeSlimIndex().size;

  // Only products that ship to the default region. A curated round of popular brands, not an alphabetical sample.
  const filters: BrowseFilters = { shipsTo: resolveShipsTo(undefined), page: 1, pageSize: HOME_POPULAR };
  const [{ total }, popular] = await Promise.all([getProducts(filters), getPopularProducts(HOME_POPULAR, filters.shipsTo)]);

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
              <Link href="/matcha-map" className="rounded-md bg-matcha px-5 py-2.5 text-[0.95rem] font-semibold text-paper transition-colors hover:bg-forest">{t("h2.cta.near")}</Link>
              <Link href="/browse" className="rounded-md border border-line-strong bg-white px-5 py-2.5 text-[0.95rem] font-semibold text-ink transition-colors hover:border-ink">{t("h2.cta.compare")}</Link>
            </p>
            <div className="mt-7 max-w-md"><SiteSearch variant="hero" /></div>
          </div>
          <HeroLoop alts={homeAlts(lang)} />
        </div>
      </section>

      <section className="mx-auto max-w-[74rem] px-6">
        <div className="grid gap-4 pt-8 md:grid-cols-3">
          {doors.map((d) => (
            <div key={d.href} className="flex flex-col overflow-hidden rounded-[10px] border border-line bg-paper-raised">
              <Link href={d.href} tabIndex={-1} aria-hidden="true" className="block border-b border-line"><HomeCardArt kind={d.art} /></Link>
              <div className="flex flex-1 flex-col p-6">
                <h2 className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">{d.title}</h2>
                <p className="mt-2 mb-5 text-ink-muted">{d.text}</p>
                <Link href={d.href} className="mt-auto w-fit text-[0.95rem] font-semibold text-ink underline-offset-4 hover:text-matcha hover:underline">{d.cta} &rarr;</Link>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-ink-faint">
          Photos: {HOME_CARD_CREDITS.map((c, i) => (<span key={c.label}>{i > 0 && " · "}{c.label} by <a href={c.href} rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">{c.author}</a>, {c.license}</span>))}, via Wikimedia Commons.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-6 rounded-[10px] border border-line bg-white px-7 py-7 text-ink sm:grid-cols-4 sm:px-9">
          {stats.map((s) => (
            <div key={s.label}>
              <div className="text-[2.1rem] font-bold leading-tight tracking-[-0.03em] tabular-nums text-forest">{s.value}</div>
              <div className="text-sm text-ink-muted">{s.label}</div>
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

      <BrandMarquee lang={lang} className="mx-auto max-w-[74rem] px-6 pt-14" />

      <section className="mx-auto max-w-[74rem] px-6 pt-14 pb-14" aria-labelledby="home-use">
        <h2 id="home-use" className="text-[1.9rem] font-semibold tracking-[-0.02em] text-ink">{t("c.match.use")}</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {([["Tea", "open-tin", "tea"], ["Lattes", "pour-iced-latte", "lattes"], ["Culinary", "sifting-powder", "kitchen"]] as const).map(([use, img, key]) => (
            <Link key={use} href={`/browse?use=${use}`} className="group block overflow-hidden rounded-[6px] border border-line bg-paper-raised">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoSrc(img, 700)} alt="" loading="lazy" className="block aspect-[4/3] w-full object-cover" />
              <span className="flex items-center justify-between gap-3 px-5 py-4">
                <span><span className="block text-xl font-semibold text-ink">{t(`h.use.${key}`)}</span><span className="block text-sm text-ink-muted">{t(`h.use.${key}.d`)}</span></span>
                <span aria-hidden="true" className="text-xl text-matcha transition-transform group-hover:translate-x-1">&rarr;</span>
              </span>
            </Link>
          ))}
        </div>
        <div className="mt-10 flex items-baseline justify-between gap-4">
          <h2 className="text-[1.4rem] font-semibold tracking-[-0.02em] text-ink">{t("pop.title")}</h2>
          <Link href="/browse" className="text-sm font-medium text-matcha hover:text-forest">{t("h.seeAll", { total: n(total) })} &rarr;</Link>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {popular.map((p) => <ProductCard key={p.id} product={p} lang={lang} />)}
        </div>
      </section>

      {topCities.length > 0 && (
        <section className="mx-auto max-w-[74rem] px-6 pb-12" aria-labelledby="home-cities">
          <div className="flex items-baseline justify-between gap-4 border-t-2 border-ink pt-4">
            <h2 id="home-cities" className="text-[1.4rem] font-semibold tracking-[-0.02em] text-ink">Matcha cafés by city</h2>
            <Link href="/cafes/in" className="text-matcha hover:text-forest text-sm font-medium whitespace-nowrap">All cities &rarr;</Link>
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-8 sm:grid-cols-3 lg:grid-cols-6">
            {topCities.map((c) => (
              <li key={`${c.cc}/${c.slug}`} className="border-b border-line">
                <Link href={cityPath(c)} className="flex items-baseline justify-between gap-2 py-2.5 text-ink hover:text-matcha">
                  <span className="truncate">{cityLabel(c, lang)}</span><span className="text-xs tabular-nums text-ink-faint">{c.cafes.length}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mx-auto max-w-[74rem] px-6 pb-14">
        <div className="flex items-baseline justify-between gap-4 border-t-2 border-ink pt-4">
          <h2 className="text-[1.4rem] font-semibold tracking-[-0.02em] text-ink">{t("h.guides.title")}</h2>
          <Link href="/guides" className="text-matcha hover:text-forest text-sm font-medium whitespace-nowrap">{t("h.guides.all")} &rarr;</Link>
        </div>
        <ul className="mt-3 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
          {GUIDES.map((g) => (
            <li key={g.slug} className="border-b border-line">
              <Link href={`/guides/${g.slug}`} className="block py-2.5 text-ink hover:text-matcha">{g.h1}</Link>
            </li>
          ))}
        </ul>
      </section>

      {lang === "en" && <AboutMatchaDB />}
    </main>
  );
}
