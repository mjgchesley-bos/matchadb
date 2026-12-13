import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/i18n/Link";
import { PageHero, Panel } from "@/components/PageUI";
import { prefecturePhoto } from "@/lib/photos";
import { JsonLd } from "@/components/JsonLd";
import { cityPath } from "@/lib/cafe-places";
import { districtLabel, getPrefectures, jpHours, muniLabel, prefLabel, visitorAreas, type PrefArea } from "@/lib/jp-places";
import { matchaItem } from "@/lib/cafe-snippet";
import { lattePrices, latteSummary, yenLabel } from "@/lib/jp-prices";
import { LattePrices } from "@/components/LattePrices";
import { cafeSlug, countryName, type Cafe } from "@/lib/cafe-types";
import { SITE_URL } from "@/lib/site";
import { isLocale, type Locale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { pageAlternates } from "@/i18n/seo";

// One page per Japanese prefecture: its matcha cafés by city, ward and town (2026-12-04). Tokyo's 23 wards on one page; Kyoto with Uji.
// Built the first time someone asks for it, then kept for a week (the data only changes when the site is rebuilt).
export const revalidate = 604800;
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

type Params = { lang: string; cc: string; pref: string };
const TOP = 8; // cafés shown per area before the link to the area's own page

const find = (cc: string, pref: string) => (cc.toLowerCase() === "jp" ? (getPrefectures().get(pref.toLowerCase()) ?? null) : null);
const isSpecialist = (c: Cafe) => c.focus || c.via === "name";
// Matcha specialists first, then cafés whose own menu shows a priced matcha item, then by name. Nothing is scored.
const order = (list: Cafe[]) => {
  const score = (c: Cafe) => (isSpecialist(c) ? 2 : 0) + (matchaItem(c) ? 1 : 0);
  return [...list].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name, "ja"));
};
const areaNames = (areas: PrefArea[], lang: Locale, n: number) => areas.filter((a) => a.city).slice(0, n).map((a) => muniLabel(a.city, lang).replace(/ \(.*\)$/, ""));

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { lang: raw, cc, pref } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  const p = find(cc, pref);
  if (!p || !p.cafes.length) return { title: t("cafe.notFound"), robots: { index: false } };
  const n = p.cafes.length.toLocaleString("en-US");
  const alternates = pageAlternates(lang, `/cafes/in/jp/prefecture/${p.slug}`);
  let title = t("pref.h1", { place: prefLabel(p.ja, lang) });
  let description = t("pref.desc", { n, m: p.areas.length, place: prefLabel(p.ja, lang) });
  if (lang === "en") {
    const names = areaNames(p.areas, lang, 3);
    const visit = visitorAreas(p).slice(0, 4).map((a) => a.en.replace(/ and .*/, ""));
    title = `Matcha Cafés in ${prefLabel(p.ja, lang, false)}, Japan: ${n} Places by Area`;
    description = `${n} cafés serve matcha in ${prefLabel(p.ja, lang)}${names.length ? `, in ${names.join(", ")} and ${Math.max(0, p.areas.length - names.length)} more areas` : ""}. ${visit.length ? `Includes ${visit.join(", ")}. ` : ""}Matcha specialists first, with each café's own menu items, prices and opening hours where its website shows them.`;
  }
  if (lang === "ja") description = `${p.ja}で抹茶を出すカフェ${n}軒を市区町村別に掲載。抹茶専門店、お店のメニューにある抹茶メニューと価格、営業時間、地図。`;
  return { title, description, alternates, openGraph: { title, description, url: alternates.canonical } };
}

export default async function CafePrefecture({ params }: { params: Promise<Params> }) {
  const { lang: raw, cc, pref } = await params;
  if (!isLocale(raw)) notFound();
  const lang: Locale = raw;
  const t = getT(lang);
  const p = find(cc, pref);
  if (!p || !p.cafes.length) notFound();
  const place = prefLabel(p.ja, lang);
  const short = prefLabel(p.ja, lang, false);
  const specialists = order(p.cafes.filter(isSpecialist));
  const withHours = p.cafes.filter((c) => jpHours(c.id)).length;
  const visit = visitorAreas(p);
  // What a matcha latte costs here: one price per café, from its own menu (src/lib/jp-prices.ts); shown from five cafés up.
  const latte = lattePrices(p.cafes);
  const latteSum = latteSummary(latte);
  const big = p.areas.filter((a) => a.city && a.cafes.length >= 3);
  const small = p.areas.filter((a) => !a.city || a.cafes.length < 3);
  const smallCafes = small.flatMap((a) => a.cafes.map((c) => ({ c, city: a.city })));
  const others = [...getPrefectures().values()].filter((x) => x.cafes.length > 0).sort((a, b) => b.cafes.length - a.cafes.length);
  const url = `${SITE_URL}/cafes/in/jp/prefecture/${p.slug}`;
  const asOf = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const faq: [string, string][] =
    lang === "en"
      ? [
          [`How many cafés serve matcha in ${short}?`, `${p.cafes.length.toLocaleString("en-US")} cafés in ${place} are on the MatchaDB map as of ${asOf}, across ${p.areas.length} cities, wards and towns. Each one lists matcha on its own menu or website, or has matcha in its name.`],
          ...(big.length ? [[`Where in ${short} are the most matcha cafés?`, `${big.slice(0, 5).map((a) => `${muniLabel(a.city, lang)}: ${a.cafes.length}`).join("; ")}.`] as [string, string]] : []),
          ...(specialists.length ? [[`Which cafés in ${short} specialise in matcha?`, `${specialists.slice(0, 8).map((c) => c.name).join(", ")}${specialists.length > 8 ? ` and ${specialists.length - 8} more` : ""}. These put matcha at the centre of the menu or carry it in their name.`] as [string, string]] : []),
          ...visit.slice(0, 6).map((a) => {
            const top = order(a.cafes);
            return [`Where can I find matcha in ${a.en}?`, `${a.cafes.length} cafés on the MatchaDB map have a street address in ${a.en} (${a.ja}), including ${top.slice(0, 5).map((c) => c.name).join(", ")}. The list is by address only; a café nearby in another district is not counted.`] as [string, string];
          }),
          ...(latteSum ? [[`How much is a matcha latte in ${short}?`, `The middle price is ${yenLabel(latteSum.median, "en")} across ${latteSum.n} cafés in ${short} whose own menu lists a matcha latte with its price${latteSum.q1 !== null && latteSum.q3 !== null && latteSum.q1 !== latteSum.q3 ? `; half of them charge between ${yenLabel(latteSum.q1, "en")} and ${yenLabel(latteSum.q3, "en")}` : ""}. Each price is as written on the café's own website, and every café is listed on this page with a link to its menu.`] as [string, string]] : []),
          [`Where do the menu items, prices and hours come from?`, `From each café's own website, as written there. A price or opening time is shown only when the café's site states it; check with the café before you go.`],
        ]
      : [];

  const Row = ({ c, city }: { c: Cafe; city?: string }) => {
    const it = matchaItem(c);
    const h = jpHours(c.id);
    return (
      <li className="py-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <Link href={`/cafes/${cafeSlug(c)}`} className="font-medium text-ink hover:text-matcha">{c.name}</Link>
          {it && <span className="text-sm tabular-nums text-forest">{it.name} {it.price}</span>}
        </div>
        <p className="text-sm text-ink-faint">
          {city ? `${muniLabel(city, lang)} · ` : ""}
          {c.address}
          {isSpecialist(c) && <span className="ml-2 rounded-full bg-matcha-soft px-2 py-0.5 text-xs font-medium text-forest">{t("cafe.chip.specialist")}</span>}
        </p>
        {h && <p className="text-sm text-ink-muted">{h.h[0]}{h.c ? ` · ${t("pref.closed")} ${h.c}` : ""}</p>}
      </li>
    );
  };

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "ItemList", name: `Matcha cafés in ${place}`, numberOfItems: p.cafes.length, itemListElement: order(p.cafes).slice(0, 50).map((c, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/cafes/${cafeSlug(c)}`, name: c.name })) },
            ...(faq.length ? [{ "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }] : []),
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Matcha cafés", item: `${SITE_URL}/cafes` },
                { "@type": "ListItem", position: 2, name: "Japan", item: `${SITE_URL}/cafes/in/jp` },
                { "@type": "ListItem", position: 3, name: prefLabel(p.ja, "en", false), item: url },
              ],
            },
          ],
        }}
      />
      <PageHero
        image={prefecturePhoto(p.slug)}
        eyebrow={countryName("JP", lang)}
        title={t("pref.h1", { place })}
        lede={t("pref.desc", { n: p.cafes.length.toLocaleString("en-US"), m: p.areas.length, place })}
        tiles={[
          [t("pref.tile.cafes"), p.cafes.length.toLocaleString("en-US")],
          ...(specialists.length ? [[t("pref.tile.spec"), String(specialists.length)] as [string, string]] : []),
          [t("pref.tile.areas"), String(p.areas.filter((a) => a.city).length)],
          ...(withHours ? [[t("pref.tile.hours"), String(withHours)] as [string, string]] : []),
          ...(latteSum ? [[t("latte.tile"), yenLabel(latteSum.median, lang)] as [string, string]] : []),
        ]}
      />

      {big.length > 1 && (
        <nav aria-label={t("pref.areas")} className="mt-6 rounded-md border-2 border-line bg-paper-raised p-4 shadow-sm sm:p-5">
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{t("pref.areas")}</h2>
          <p className="mt-3 flex flex-wrap gap-2 text-sm">
            {big.map((a, i) => (
              <a key={a.city} href={`#area-${i}`} className="rounded-full border-2 border-line-strong px-3 py-1 text-ink hover:bg-matcha-soft">
                {muniLabel(a.city, lang)} <span className="tabular-nums text-ink-faint">{a.cafes.length}</span>
              </a>
            ))}
            {smallCafes.length > 0 && (
              <a href="#area-small" className="rounded-full border-2 border-line-strong px-3 py-1 text-ink hover:bg-matcha-soft">
                {t("pref.small")} <span className="tabular-nums text-ink-faint">{smallCafes.length}</span>
              </a>
            )}
          </p>
        </nav>
      )}

      {specialists.length > 0 && (
        <Panel id="specialists" title={t("pref.spec", { place: short })} sub={t("pref.spec.note")} className="mt-6">
          <ul className="grid gap-x-8 divide-y divide-line sm:grid-cols-2 sm:divide-y-0">
            {specialists.slice(0, 12).map((c) => (
              <Row key={c.id} c={c} city={c.city} />
            ))}
          </ul>
        </Panel>
      )}

      {latteSum && <LattePrices list={latte} place={short} lang={lang} t={t as unknown as (k: string, v?: Record<string, string | number>) => string} />}

      {visit.length > 0 && (
        <Panel id="visit" title={t("pref.visit")} sub={t("pref.visit.note")} className="mt-6 scroll-mt-24">
          <p className="flex flex-wrap gap-2 text-sm">
            {visit.map((a) => (
              <a key={a.key} href={`#visit-${a.key}`} className="rounded-full border-2 border-line-strong px-3 py-1 text-ink hover:bg-matcha-soft">
                {districtLabel(a, lang, false)} <span className="tabular-nums text-ink-faint">{a.cafes.length}</span>
              </a>
            ))}
          </p>
          <div className="mt-4 grid gap-x-8 gap-y-6 lg:grid-cols-2">
            {visit.map((a) => (
              <section key={a.key} id={`visit-${a.key}`} aria-labelledby={`visit-h-${a.key}`} className="scroll-mt-24 border-t border-line pt-3">
                <h3 id={`visit-h-${a.key}`} className="flex items-baseline justify-between gap-3 font-semibold text-ink">
                  <span>{lang === "en" ? `Matcha in ${districtLabel(a, lang)}` : districtLabel(a, lang)}</span>
                  <span className="text-sm font-normal tabular-nums text-ink-faint">{a.cafes.length}</span>
                </h3>
                <ul className="mt-1 divide-y divide-line">
                  {order(a.cafes).slice(0, TOP).map((c) => (
                    <Row key={c.id} c={c} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Panel>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {big.map((a, i) => (
          <section key={a.city} id={`area-${i}`} aria-labelledby={`area-h-${i}`} className="scroll-mt-24 rounded-md border-2 border-line bg-paper-raised p-5 shadow-sm">
            <h2 id={`area-h-${i}`} className="flex items-baseline justify-between gap-3 font-mono text-xs uppercase tracking-[0.2em] text-forest">
              <span>{muniLabel(a.city, lang)}</span>
              <span className="tabular-nums text-ink-faint">{a.cafes.length}</span>
            </h2>
            <ul className="mt-2 divide-y divide-line">
              {order(a.cafes).slice(0, TOP).map((c) => (
                <Row key={c.id} c={c} />
              ))}
            </ul>
            {a.cafes.length > TOP && a.page && (
              <p className="mt-3 text-sm">
                <Link href={cityPath(a.page)} className="font-medium text-matcha underline hover:text-forest">
                  {t("pref.all", { n: a.cafes.length, city: muniLabel(a.city, lang) })}
                </Link>
              </p>
            )}
          </section>
        ))}
      </div>

      {smallCafes.length > 0 && (
        <Panel id="area-small" title={t("pref.small")} className="mt-6 scroll-mt-24">
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {smallCafes.map(({ c, city }) => (
              <Row key={c.id} c={c} city={city} />
            ))}
          </ul>
        </Panel>
      )}

      {faq.length > 0 && (
        <Panel id="pref-faq" title={`Matcha in ${short}: quick answers`} className="mt-6">
          <dl className="divide-y divide-line">
            {faq.map(([q, a]) => (
              <div key={q} className="py-3">
                <dt className="font-medium text-ink">{q}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-ink-muted">{a}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}

      <Panel id="others" title={t("pref.others")} className="mt-6">
        <p className="flex flex-wrap gap-2 text-sm">
          {others.filter((x) => x.slug !== p.slug).map((x) => (
            <Link key={x.slug} href={`/cafes/in/jp/prefecture/${x.slug}`} className="rounded-full border border-line-strong bg-paper px-3 py-1 text-ink hover:border-matcha">
              {prefLabel(x.ja, lang, false)} <span className="tabular-nums text-ink-faint">{x.cafes.length}</span>
            </Link>
          ))}
          <Link href="/cafes/in/jp" className="rounded-full border border-line-strong bg-paper px-3 py-1 font-medium text-matcha hover:border-matcha">{t("pref.back")}</Link>
        </p>
      </Panel>
    </main>
  );
}
