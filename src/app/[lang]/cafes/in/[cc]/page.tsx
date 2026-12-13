import type { Metadata } from "next";
import { PageHero, Panel } from "@/components/PageUI";
import { countryPhoto } from "@/lib/photos";
import Link from "@/i18n/Link";
import { notFound } from "next/navigation";
import { cityPath, getPlaceIndex, otherPages, otherCafes, cityLabel } from "@/lib/cafe-places";
import { countryName } from "@/lib/cafe-types";
import { districtLabel, getPrefectures, prefLabel, visitorAreas } from "@/lib/jp-places";
import { lattePrices, latteSummary, moneyLabel, yenLabel } from "@/lib/jp-prices";
import { LattePrices } from "@/components/LattePrices";
import { isLocale, type Locale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { pageAlternates } from "@/i18n/seo";

// Built the first time someone asks for it, then kept for a day.
// A week: this page's data only changes when the site is rebuilt, and a rebuild clears the cache anyway. Shorter lifetimes just made
// the host re-render every crawled page daily (hosting bill). Pages a business owns still lower themselves to 5 minutes.
export const revalidate = 604800;
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

type Params = { lang: string; cc: string };

const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "Washington, DC", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho",
  IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri",
  MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico",
};

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { lang: raw, cc } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  const up = cc.toUpperCase();
  const n = getPlaceIndex().countries.get(up);
  if (!n) return { title: t("cafe.notFound"), robots: { index: false } };
  const place = countryName(up, lang);
  const alternates = pageAlternates(lang, `/cafes/in/${cc.toLowerCase()}`);
  let title = t("pl.country.h1", { place });
  let description = t("pl.country.desc", { n: n.toLocaleString("en-US"), place });
  if (lang === "en") {
    // say how many, and name the cities people search for
    const top = [...(getPlaceIndex().byCountry.get(up) ?? [])].sort((a, b) => b.cafes.length - a.cafes.length).slice(0, 4).map((e) => e.city);
    const the = up === "US" || up === "GB" || up === "NL" || up === "PH" || up === "CZ" ? "the " : "";
    title = `Matcha Cafés in ${the}${place}: ${n.toLocaleString("en-US")} Places by City`;
    description = `${n.toLocaleString("en-US")} cafés serve matcha in ${the}${place}${top.length ? `, including ${top.join(", ")}` : ""}. Browse by city: every listing shows the café's own menu evidence, with directions and member ratings.`;
  }
  return { title, description, alternates, openGraph: { title, description, url: alternates.canonical } };
}

export default async function CafeCountry({ params }: { params: Promise<Params> }) {
  const { lang: raw, cc } = await params;
  if (!isLocale(raw)) notFound();
  const lang: Locale = raw;
  const t = getT(lang);
  const up = cc.toUpperCase();
  const idx = getPlaceIndex();
  const total = idx.countries.get(up);
  if (!total) notFound();
  const place = countryName(up, lang);
  const cities = idx.byCountry.get(up) ?? [];
  const byState = new Map<string, typeof cities>();
  for (const e of cities) byState.set(e.state, [...(byState.get(e.state) ?? []), e]);
  // Europe: what a matcha latte costs, from the cafés' own menus: the country, then every city with five or more.
  const euLatte = up === "JP" ? [] : lattePrices([...cities.flatMap((e) => e.cafes), ...otherCafes(up)]);
  const euCities = euLatte.length ? cities.map((e) => ({ e, s: latteSummary(lattePrices(e.cafes)) })).filter((r) => r.s).sort((a, b) => b.s!.n - a.s!.n) : [];
  const states = [...byState.entries()].filter(([st]) => st).sort((x, y) => y[1].reduce((n, e) => n + e.cafes.length, 0) - x[1].reduce((n, e) => n + e.cafes.length, 0));
  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-10">
      <PageHero image={countryPhoto(cc)} eyebrow={t("pl.back")} title={t("pl.country.h1", { place })} lede={t("pl.country.desc", { n: total.toLocaleString("en-US"), place })} />
      {up === "JP" && (
        <Panel id="prefectures" title={t("pref.by")} className="mt-6">
          <p className="flex flex-wrap gap-2 text-sm">
            {[...getPrefectures().values()].filter((x) => x.cafes.length > 0).sort((a, b) => b.cafes.length - a.cafes.length).map((x) => (
              <Link key={x.slug} href={`/cafes/in/jp/prefecture/${x.slug}`} className="rounded-full border-2 border-line-strong px-3 py-1 text-ink hover:bg-matcha-soft">
                {prefLabel(x.ja, lang, false)} <span className="tabular-nums text-ink-faint">{x.cafes.length}</span>
              </Link>
            ))}
          </p>
          <h3 className="mt-5 font-mono text-xs uppercase tracking-[0.2em] text-forest">{t("pref.visit")}</h3>
          <p className="mt-3 flex flex-wrap gap-2 text-sm">
            {[...getPrefectures().values()].flatMap((x) => visitorAreas(x).map((a) => (
              <Link key={a.key} href={`/cafes/in/jp/prefecture/${x.slug}#visit-${a.key}`} className="rounded-full border-2 border-line-strong px-3 py-1 text-ink hover:bg-matcha-soft">
                {districtLabel(a, lang, false)} <span className="tabular-nums text-ink-faint">{a.cafes.length}</span>
              </Link>
            )))}
          </p>
          {(() => {
            // What a matcha latte costs, prefecture by prefecture (one price per café from its own menu; five cafés or more).
            const all = lattePrices([...getPrefectures().values()].flatMap((x) => x.cafes));
            const sum = latteSummary(all);
            const rows = [...getPrefectures().values()].map((x) => ({ x, s: latteSummary(lattePrices(x.cafes)) })).filter((r) => r.s).sort((a, b) => b.s!.n - a.s!.n);
            if (!sum || !rows.length) return null;
            return (
              <div id="latte" className="scroll-mt-24">
                <h3 className="mt-5 font-mono text-xs uppercase tracking-[0.2em] text-forest">{t("latte.jp.h")}</h3>
                <p className="mt-2 text-sm text-ink-muted">{t("latte.jp.sum", { median: yenLabel(sum.median, lang), n: sum.n })}</p>
                <p className="mt-3 flex flex-wrap gap-2 text-sm">
                  {rows.map(({ x, s }) => (
                    <Link key={x.slug} href={`/cafes/in/jp/prefecture/${x.slug}#latte`} className="rounded-full border-2 border-line-strong px-3 py-1 text-ink hover:bg-matcha-soft">
                      {prefLabel(x.ja, lang, false)} <span className="font-semibold tabular-nums text-forest">{yenLabel(s!.median, lang)}</span> <span className="tabular-nums text-ink-faint">{s!.n}</span>
                    </Link>
                  ))}
                </p>
                <p className="mt-2 text-xs text-ink-faint">{t("latte.jp.note")}</p>
              </div>
            );
          })()}
        </Panel>
      )}
      {latteSummary(euLatte) && <LattePrices list={euLatte} place={place} lang={lang} t={t as unknown as (k: string, v?: Record<string, string | number>) => string} />}
      {euCities.length > 0 && (
        <p className="mt-3 flex flex-wrap gap-2 text-sm">
          {euCities.map(({ e, s }) => (
            <Link key={e.slug} href={`${cityPath(e)}#latte`} className="rounded-full border-2 border-line-strong px-3 py-1 text-ink hover:bg-matcha-soft">
              {cityLabel(e, lang)} <span className="font-semibold tabular-nums text-forest">{moneyLabel(s!.median, s!.cur, lang)}</span> <span className="tabular-nums text-ink-faint">{s!.n}</span>
            </Link>
          ))}
        </p>
      )}
      {up === "US" && states.length > 0 ? (
        <>
          {/* 1,100 US cities in one flat list was unusable; grouped by state, biggest first, with a jump list */}
          <nav aria-label="States" className="mt-6 flex flex-wrap gap-2 text-sm">
            {states.map(([st, list]) => (
              <a key={st} href={`#state-${st.toLowerCase()}`} className="rounded-full border-2 border-line-strong px-3 py-1 text-ink hover:bg-matcha-soft">{US_STATES[st] ?? st} <span className="tabular-nums text-ink-faint">{list.reduce((n, e) => n + e.cafes.length, 0)}</span></a>
            ))}
          </nav>
          {states.map(([st, list]) => (
            <section key={st} id={`state-${st.toLowerCase()}`} aria-labelledby={`h-${st}`} className="mt-6 scroll-mt-24 rounded-md border-2 border-line bg-paper-raised p-5 shadow-sm sm:p-6">
              <h2 id={`h-${st}`} className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Matcha cafés in {US_STATES[st] ?? st}</h2>
              <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((e) => (
                  <li key={e.slug} className="flex items-baseline justify-between gap-3 rounded-sm border border-line bg-paper px-3 py-2 hover:border-matcha hover:bg-matcha-soft">
                    <Link href={cityPath(e)} className="text-ink hover:text-matcha">{e.city}</Link>
                    <span className="text-sm tabular-nums text-ink-faint">{e.cafes.length}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : cities.length > 0 ? (
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cities.map((e) => (
            <li key={e.slug} className="flex items-baseline justify-between gap-3 rounded-md border-2 border-line bg-paper-raised px-4 py-3 shadow-sm hover:border-matcha hover:bg-matcha-soft">
              <Link href={cityPath(e)} className="text-ink hover:text-matcha">{cityLabel(e, lang)}{e.state ? `, ${e.state}` : ""}</Link>
              <span className="text-sm tabular-nums text-ink-faint">{e.cafes.length}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {otherPages(up) > 0 && (
        <section className="mt-8 rounded-md border-2 border-line bg-paper-raised p-5 shadow-sm sm:p-6" aria-labelledby="other-towns">
          <h2 id="other-towns" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Smaller towns</h2>
          <p className="mt-1 text-sm text-ink-muted">{otherCafes(up).length.toLocaleString("en-US")} more cafés in places with fewer than three, listed alphabetically.</p>
          <p className="mt-3 flex flex-wrap gap-2 text-sm">
            {Array.from({ length: otherPages(up) }, (_, i) => (
              <Link key={i} href={`/cafes/in/${cc.toLowerCase()}/other-${i + 1}`} className="rounded-full border-2 border-line-strong px-3 py-1 text-ink hover:bg-matcha-soft">
                Page {i + 1}
              </Link>
            ))}
          </p>
        </section>
      )}
      {cities.length === 0 && otherPages(up) === 0 && (
        <p className="mt-6 rounded-md border-2 border-line bg-paper-raised p-5 text-ink-muted">
          <Link href="/matcha-map" className="text-matcha underline hover:text-forest">{t("nav.cafes.long")}</Link>
        </p>
      )}
    </main>
  );
}
