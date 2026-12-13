import { cityPhoto } from "@/lib/photos";
import { PhotoBanner } from "@/components/PhotoBanner";
import type { Metadata } from "next";
import { PageHero } from "@/components/PageUI";
import { CityLead } from "@/components/PageLead";
import Link from "@/i18n/Link";
import { notFound, permanentRedirect } from "next/navigation";
import { MIN_CAFES_FOR_CITY_PAGE, OTHER_CHUNK, cityLabel, cityPath, cityRedirect, getPlaceIndex, otherCafes, otherPages } from "@/lib/cafe-places";
import { getCafeExtras, getCafeProfile } from "@/lib/cafe-profiles";
import { jpHours, prefLabel, prefPath } from "@/lib/jp-places";
import { euHours, LOCAL_LANG } from "@/lib/eu-pages";
import { formatHours } from "@/lib/hours-format";
import { matchaItem } from "@/lib/cafe-snippet";
import { lattePrices, latteSummary } from "@/lib/jp-prices";
import { LattePrices } from "@/components/LattePrices";
import { JsonLd } from "@/components/JsonLd";
import { SITE_URL } from "@/lib/site";
import { cafeSlug, countryName, formatPlace } from "@/lib/cafe-types";
import type { Cafe } from "@/lib/cafe-types";
import { CityCafeGrid } from "@/components/CityCafeGrid";
import type { Key } from "@/i18n/dictionaries";
import { isLocale, localePath, type Locale } from "@/i18n/config";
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

type Params = { lang: string; cc: string; city: string };
// Section label: small, spaced capitals over a hairline (the restrained look).
const KICK = "text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-forest";

function find(cc: string, city: string) {
  const slug = decodeURIComponent(city);
  const e = getPlaceIndex().cities.get(`${cc.toUpperCase()}/${slug}`);
  return e && e.cafes.length >= MIN_CAFES_FOR_CITY_PAGE ? e : null;
}
// "Nagoya, Japan" reads naturally in European languages; a Japanese reader expects 愛知県名古屋市 for a place in Japan and
// イギリス・ロンドン abroad ("名古屋市, 日本" was what every Japanese city page said until 2026-12-04).
// The prefecture is the one its cafés carry (from their postcodes), and is left off when they do not all agree.
const placeOf = (e: { city: string; state: string; cc: string; cafes?: { state?: string }[] }, lang: Locale) => {
  if (lang === "ja" && e.cc === "JP") {
    const prefs = new Set((e.cafes ?? []).map((c) => c.state).filter(Boolean));
    const pref = prefs.size === 1 ? [...prefs][0]! : "";
    return `${/[都道府県]$/.test(pref) ? pref : ""}${cityLabel(e, lang)}`;
  }
  if (lang === "ja" && e.cc !== "US") return `${countryName(e.cc, lang)}・${cityLabel(e, lang)}`;
  return `${cityLabel(e, lang)}, ${e.cc === "US" ? e.state : countryName(e.cc, lang)}`.replace(/, $/, "");
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
// Prices are shown in the currency the café's own menu uses ($ or ¥); the sign comes from the menu item itself.
const amount = (price: string) => Number(price.replace(/[^\d.]/g, ""));
const moneyIn = (sym: string) => (n: number) => `${sym}${Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(2)}`;

// Matcha-focused cafés first (matcha in the name or all over the menu), then those with a priced matcha item, then the rest.
function pickCafes(list: Cafe[]): Cafe[] {
  const score = (c: Cafe) => (c.focus ? 2 : 0) + (c.via === "name" ? 1 : 0) + (matchaItem(c) ? 1 : 0);
  return [...list].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}

const otherN = (city: string): number | null => {
  const m = /^other-(\d+)$/.exec(decodeURIComponent(city));
  return m ? Number(m[1]) : null;
};

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { lang: raw, cc, city } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  const on = otherN(city);
  if (on !== null) {
    if (on < 1 || on > otherPages(cc)) return { title: t("cafe.notFound"), robots: { index: false } };
    const cn = countryName(cc.toUpperCase(), lang);
    const title = lang === "ja" ? `${cn}のその他の町の抹茶カフェ（${on}ページ目）` : `Matcha cafés in smaller towns of ${cn} (page ${on})`;
    const description = lang === "ja" ? `掲載が3軒未満の町にある${cn}の抹茶カフェ。各店の抹茶メニュー、地図、評価をご覧いただけます。` : `Matcha cafés in ${cn} towns with fewer than three listings, with their menus, directions and ratings.`;
    const alternates = pageAlternates(lang, `/cafes/in/${cc.toLowerCase()}/other-${on}`);
    return { title, description, alternates, openGraph: { title, description, url: alternates.canonical } };
  }
  const e = find(cc, city) ?? cityRedirect(cc, decodeURIComponent(city));
  if (!e) return { title: t("cafe.notFound"), robots: { index: false } };
  const place = placeOf(e, lang);
  const alternates = pageAlternates(lang, `/cafes/in/${cc.toLowerCase()}/${encodeURIComponent(e.slug)}`);
  let title = t("pl.city.h1", { place });
  let description = t("pl.city.desc", { n: e.cafes.length, place });
  if (lang === "en") {
    // The page people search for is "matcha in {city}" or "matcha near me": name the city, the count and a few real cafés.
    const names = pickCafes(e.cafes).slice(0, 3).map((c) => c.name);
    title = `Matcha in ${place}: ${e.cafes.length} Cafés That Serve It`;
    description = `${e.cafes.length} cafés in ${place} serve matcha${names.length ? `, including ${names.join(", ")}` : ""}. Menus, matcha prices where listed, and directions.`;
  }
  if (lang === "ja" && e.cc === "JP") {
    // what people in Japan search with a place name: 抹茶 カフェ, メニュー, 営業時間
    const names = pickCafes(e.cafes).slice(0, 3).map((c) => c.name);
    title = `${place}の抹茶カフェ${e.cafes.length}軒｜抹茶メニュー・営業時間・地図`;
    description = `${place}で抹茶を出すカフェ${e.cafes.length}軒${names.length ? `（${names.join("、")}など）` : ""}。各店の公式サイトに載っている抹茶メニューと価格、営業時間、住所と地図をまとめています。`;
  }
  // Europe: the local-language page says what people there search with a town name.
  if (lang !== "en" && LOCAL_LANG[e.cc] === lang) {
    const names = pickCafes(e.cafes).slice(0, 3).map((c) => c.name).join(", ");
    const n = e.cafes.length;
    const town = cityLabel(e, lang);
    if (lang === "de") [title, description] = [`Matcha in ${town}: ${n} Cafés mit Speisekarte und Öffnungszeiten`, `${n} Cafés in ${town} mit Matcha, zum Beispiel ${names}. Speisekarten, Preise, Öffnungszeiten und Karte, soweit auf der Website der Cafés angegeben.`];
    if (lang === "fr") [title, description] = [`Matcha à ${town} : ${n} cafés, cartes et horaires`, `${n} cafés à ${town} servent du matcha, dont ${names}. Cartes, prix, horaires et plan, tels qu'indiqués sur les sites des cafés.`];
    if (lang === "ko") [title, description] = [`${town} 말차 카페 ${n}곳: 메뉴와 영업시간`, `${town}에서 말차를 파는 카페 ${n}곳 (${names} 등). 카페 웹사이트에 나온 메뉴, 가격, 영업시간과 지도.`];
    if (lang === "es") [title, description] = [`Matcha en ${town}: ${n} cafeterías con carta y horario`, `${n} cafeterías en ${town} sirven matcha, como ${names}. Cartas, precios, horarios y mapa, según la web de cada local.`];
  }
  return { title, description, alternates, openGraph: { title, description, url: alternates.canonical } };
}

export default async function CafeCity({ params }: { params: Promise<Params> }) {
  const { lang: raw, cc, city } = await params;
  if (!isLocale(raw)) notFound();
  const lang: Locale = raw;
  const t = getT(lang);
  const on = otherN(city);
  if (on !== null) {
    const list = otherCafes(cc).slice((on - 1) * OTHER_CHUNK, on * OTHER_CHUNK);
    if (!list.length) notFound();
    const cname = countryName(cc.toUpperCase(), lang);
    return (
      <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-10">
        <PageHero eyebrow={t("pl.backCountry", { place: cname })} title={lang === "ja" ? `${cname}のその他の町の抹茶カフェ（${on}ページ目）` : `Matcha cafés in smaller towns of ${cname} (page ${on})`} lede={lang === "ja" ? `掲載が3軒未満の町にあるカフェ${list.length}軒。各店のページで抹茶メニュー、地図、評価をご覧いただけます。` : `${list.length} cafés in towns with fewer than three listings. Each links to its own page with menu evidence, directions and member ratings.`} />
        <section className="mt-6 rounded-md border-2 border-line bg-paper-raised p-5 shadow-sm sm:p-6">
          <ul className="divide-y-2 divide-line">
            {list.map((c) => (
              <li key={c.id} className="py-3">
                <Link href={`/cafes/${cafeSlug(c)}`} className="font-medium text-ink hover:text-matcha">{c.name}</Link>
                <span className="block text-sm text-ink-faint">{formatPlace(c, lang)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex flex-wrap gap-3 text-sm">
            {on > 1 && <Link href={`/cafes/in/${cc.toLowerCase()}/other-${on - 1}`} className="text-matcha underline hover:text-forest">Previous page</Link>}
            {on < otherPages(cc) && <Link href={`/cafes/in/${cc.toLowerCase()}/other-${on + 1}`} className="text-matcha underline hover:text-forest">Next page</Link>}
          </p>
        </section>
      </main>
    );
  }
  const found = find(cc, city);
  if (!found) {
    const to = cityRedirect(cc, decodeURIComponent(city)); // its cafés were folded into another city name
    if (to) permanentRedirect(localePath(lang, cityPath(to)));
    notFound();
  }
  const e = found;
  const banner = cityPhoto(e.cc, e.slug, e.cafes.filter((c) => c.state === "東京都").length * 2 > e.cafes.length ? "東京都" : "");
  const place = placeOf(e, lang);
  const cafes = [...e.cafes].sort((a, b) => a.name.localeCompare(b.name));
  const en = lang === "en";
  // Japan: what a matcha latte costs in this town, from the cafés' own menus (src/lib/jp-prices.ts); shown from five cafés up.
  const latte = lattePrices(e.cafes);
  const itemOf = new Map(cafes.map((c) => [c.id, matchaItem(c)]));
  const picks = pickCafes(e.cafes).filter((c) => c.focus || c.via === "name" || itemOf.get(c.id)).slice(0, 8);
  const prices = [...itemOf.values()].flatMap((x) => (x ? [amount(x.price)] : []));
  // Japanese menus are read for any matcha item with a price (a latte, a parfait), Latin-script menus for drinks and bakes: say what was counted.
  const thing = e.cc === "JP" ? "matcha item" : "matcha drink";
  const money = moneyIn([...itemOf.values()].find(Boolean)?.price[0] ?? "$");
  const nearby = [...(getPlaceIndex().byCountry.get(e.cc) ?? [])]
    .filter((x) => x.slug !== e.slug && (e.cc !== "US" || x.state === e.state))
    .map((x) => ({ x, d: Math.hypot(x.cafes[0].lat - e.cafes[0].lat, x.cafes[0].lng - e.cafes[0].lng) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 8)
    .map((v) => v.x);
  const url = `${SITE_URL}${cityPath(e)}`;
  // Japan: the prefecture most of this town's cafés are in, for the link to its prefecture page
  const prefCount = new Map<string, number>();
  if (e.cc === "JP") for (const c of e.cafes) if (c.state) prefCount.set(c.state, (prefCount.get(c.state) ?? 0) + 1);
  const jpPref = [...prefCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  // Facts for the summary, the rows and the questions below: all from the cafés' own menus and websites, nothing estimated.
  const label = cityLabel(e, lang);
  const specialists = pickCafes(e.cafes).filter((c) => c.focus || c.via === "name");
  const hoursOf = new Map(
    cafes.map((c) => {
      const h = getCafeProfile(c.id)?.hours ?? getCafeExtras(c.id)?.hours ?? null;
      const site = !(h && h.length) ? (c.cc === "JP" ? jpHours(c.id) : euHours(c.id)) : null; // as written on the café's own site
      if (site) return [c.id, site.h.slice(0, 2).map((time) => ({ days: "", time }))] as const;
      return [c.id, h && h.length ? formatHours(h, c.cc).slice(0, 3) : null] as const;
    }),
  );
  const withHours = [...hoursOf.values()].filter(Boolean).length;
  const asOf = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const faq: [string, string][] = en
    ? [
        [`How many cafés serve matcha in ${label}?`, `${cafes.length} cafés in ${place} are on the MatchaDB map as of ${asOf}. Each one lists matcha on its own menu or website, has matcha in its name, or was confirmed by its owner or by locals.`],
        ...(specialists.length ? [[`Which cafés in ${label} specialise in matcha?`, `${specialists.slice(0, 8).map((c) => c.name).join(", ")}${specialists.length > 8 ? ` and ${specialists.length - 8} more` : ""}. These put matcha at the centre of the menu or carry it in their name.`] as [string, string]] : []),
        ...(prices.length >= 3 ? [[`How much does a ${thing} cost in ${label}?`, `On the ${prices.length} menus that show a price, a ${thing} costs ${money(Math.min(...prices))} to ${money(Math.max(...prices))}, with ${money(median(prices))} in the middle. Prices are the cafés' own and can change.`] as [string, string]] : []),
        [`How does a café get on this list?`, `We read each café's own menu or website and list it when matcha is on it. Large chains are left out, and a café is removed if it closes or stops serving matcha. Owners can claim their page and add their menu, hours and photos.`],
      ]
    : [];
  return (
    <main className="cafe-look flex-1 max-w-6xl mx-auto w-full px-6 py-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "ItemList",
              name: `Matcha cafés in ${place}`,
              numberOfItems: cafes.length,
              itemListElement: cafes.slice(0, 50).map((c, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/cafes/${cafeSlug(c)}`, name: c.name })),
            },
            ...(faq.length ? [{ "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }] : []),
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Matcha cafés", item: `${SITE_URL}/cafes` },
                { "@type": "ListItem", position: 2, name: countryName(e.cc, "en"), item: `${SITE_URL}/cafes/in/${cc.toLowerCase()}` },
                { "@type": "ListItem", position: 3, name: label, item: url },
              ],
            },
          ],
        }}
      />
      <nav aria-label={t("prod.crumb.aria")} className="mb-5 text-sm text-ink-muted">
        <Link href={`/cafes/in/${cc.toLowerCase()}`} className="hover:text-matcha">{t("pl.backCountry", { place: countryName(e.cc, lang) })}</Link>
      </nav>
      {banner && <PhotoBanner photo={banner} className="mb-4" />}
      <CityLead label={`Map of matcha cafés in ${place}`} spots={cafes.map((c) => ({ id: c.id, name: c.name, lat: c.lat, lng: c.lng }))} />
      <header className="mt-8">
        <h1 className="font-display text-4xl font-semibold leading-[1.02] text-ink text-balance sm:text-6xl">{t("pl.city.h1", { place })}</h1>
        <p className="mt-4 max-w-3xl text-lg leading-relaxed text-ink-muted">
          {en
            ? `${cafes.length} cafés in ${place} list matcha on their own menu or website${prices.length >= 3 ? `; where a price is shown, matcha items run about ${money(Math.min(...prices))}–${money(Math.max(...prices))}` : ""}. Each entry links to the café's page with its menu evidence, directions, and member ratings and reviews.`
            : t("pl.city.desc", { n: cafes.length, place })}
        </p>
        {en && (
          <dl className="mt-6 flex flex-wrap gap-x-12 gap-y-4 border-t border-line pt-4">
            {([
              ["cafés with matcha", String(cafes.length)],
              ...(specialists.length ? [["matcha specialists", String(specialists.length)]] : []),
              ...(prices.length >= 3 ? [[`${thing} price`, `${money(Math.min(...prices))}–${money(Math.max(...prices))}`]] : []),
              ...(withHours ? [["with hours listed", String(withHours)]] : []),
            ] as [string, string][]).map(([k, v]) => (
              <div key={k} className="flex flex-col-reverse">
                <dt className="text-sm text-ink-muted">{k}</dt>
                <dd className="font-display text-2xl font-semibold tabular-nums text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </header>
      {en && picks.length > 0 && (
        <section className="mt-8 border-t border-line pt-7" aria-labelledby="picks">
          <h2 id="picks" className={KICK}>Best places for matcha in {label}</h2>
          <p className="mt-1 text-sm text-ink-muted">Cafés where matcha is front and centre, or where we found a priced matcha item on their own menu.</p>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {picks.map((c) => {
              const it = itemOf.get(c.id);
              return (
                <li key={c.id} className="rounded-[10px] border border-line bg-paper-raised p-4 transition-colors hover:border-matcha">
                  <Link href={`/cafes/${cafeSlug(c)}`} className="font-medium text-ink hover:text-matcha">{c.name}</Link>
                  <span className="block text-sm text-ink-faint">{formatPlace(c, lang)}</span>
                  {it && <span className="mt-1 block text-sm text-ink-muted">{it.name}, {it.price}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {latteSummary(latte) && <LattePrices list={latte} place={lang === "ja" ? place : label} lang={lang} t={t as unknown as (k: string, v?: Record<string, string | number>) => string} className="mt-8" />}
      <section className="mt-8 border-t border-line pt-7" aria-labelledby="all-cafes">
        <h2 id="all-cafes" className={KICK}>{en ? `All ${cafes.length} matcha cafés in ${label}` : t("pl.city.h1", { place })}</h2>
        <CityCafeGrid
          labels={{ all: t("city.f.all"), specialist: t("cafe.chip.specialist"), menu: t("city.f.menu"), hours: t("city.f.hours"), price: t("city.f.price"), none: t("city.none"), near: t("city.near"), nearFail: t("city.nearFail") }}
          miles={e.cc === "US" || e.cc === "GB"}
          cafes={cafes.map((c) => {
            const it = itemOf.get(c.id);
            const h = hoursOf.get(c.id);
            const catKey = `cafe.cat.${c.cat}` as Key;
            const cat = t(catKey);
            return {
              slug: cafeSlug(c),
              name: c.name,
              place: formatPlace(c, lang),
              specialist: c.focus || c.via === "name",
              menu: !!c.menu,
              item: it ? `${it.name}, ${it.price}` : null,
              hours: h ? h.map((x) => `${x.days ? x.days + " " : ""}${x.time}`).join(" · ") : null,
              cat: cat === catKey ? null : cat,
              ll: [c.lat, c.lng] as [number, number],
            };
          })}
        />
      </section>
      {faq.length > 0 && (
        <section className="mt-8 border-t border-line pt-7" aria-labelledby="city-faq">
          <h2 id="city-faq" className={KICK}>Matcha in {label}: quick answers</h2>
          <dl className="mt-3 divide-y divide-line">
            {faq.map(([q, a]) => (
              <div key={q} className="py-3">
                <dt className="font-medium text-ink">{q}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-ink-muted">{a}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {jpPref && prefPath(jpPref) && (
        <p className="mt-8 border-t border-line pt-7 text-sm">
          <Link href={prefPath(jpPref)!} className="font-medium text-matcha underline hover:text-forest">{t("pref.h1", { place: prefLabel(jpPref, lang) })} →</Link>
        </p>
      )}
      {en && nearby.length > 0 && (
        <section className="mt-8 border-t border-line pt-7" aria-labelledby="nearby">
          <h2 id="nearby" className={KICK}>Matcha in nearby cities</h2>
          <p className="mt-3 flex flex-wrap gap-2 text-sm">
            {nearby.map((x) => (
              <Link key={x.slug} href={cityPath(x)} className="rounded-full border border-line-strong bg-paper-raised px-3 py-1 text-ink hover:border-matcha">
                {cityLabel(x, lang)} ({x.cafes.length})
              </Link>
            ))}
          </p>
        </section>
      )}
    </main>
  );
}
