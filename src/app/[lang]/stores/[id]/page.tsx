import type { Metadata } from "next";
import Link from "@/i18n/Link";
import { notFound } from "next/navigation";
import { Comments } from "@/components/Comments";
import { ProductRating } from "@/components/ProductRating";
import { JsonLd } from "@/components/JsonLd";
import { formatPlace } from "@/lib/cafe-types";
import { getStores, getStoreProfile } from "@/lib/stores";
import { AboutCard } from "@/components/AboutCard";
import { CultivarMap } from "@/components/CultivarMap";
import { getBrandProducts } from "@/lib/db";
import { PRODUCERS } from "@/lib/producers";
import { REGION_COORDINATES } from "@/lib/regions";
import { SITE_URL } from "@/lib/site";
import { langOf } from "@/i18n/params";
import { isLocale, type Locale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { pageAlternates } from "@/i18n/seo";

// A shop on the stores map that has its own page, for the comments members left about it. Only stores that carry
// a `commentsFrom` id are linked from the map; the id keeps comments left when the venue was on the café map.
export function generateStaticParams() {
  return getStores().filter((s) => s.commentsFrom).map((s) => ({ id: s.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string; id: string }> }): Promise<Metadata> {
  const { lang: raw, id } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const s = getStores().find((x) => x.id === id);
  if (!s) return {};
  const alternates = pageAlternates(lang, `/stores/${s.id}`);
  const title = `${s.name}, ${s.city}`;
  return { title, description: s.note ?? `${s.name} in ${s.city}: a shop that sells matcha.`, alternates, openGraph: { title, url: alternates.canonical } };
}

export default async function StorePage({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { id } = await params;
  const lang = await langOf(params);
  const t = getT(lang);
  const s = getStores().find((x) => x.id === id);
  if (!s) notFound();
  const place = formatPlace(s, lang);
  const profile = getStoreProfile(s.id);
  // The brands this store carries, each with its MatchaDB brand page and, where we have written one, the producer's page and a pin for where the producer is.
  const sourced = await Promise.all(s.brands.map(async (b) => {
    const prod = PRODUCERS.find((p) => p.brand === b.name);
    const region = prod ? REGION_COORDINATES[prod.base] : undefined;
    const count = region ? (await getBrandProducts(b.name)).length : 0;
    return { b, prod, region, count };
  }));
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${s.name}, ${place}`)}`;
  return (
    <main className="flex-1 max-w-3xl mx-auto w-full px-6 py-10">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Store",
          name: s.name,
          url: s.url,
          description: s.note,
          address: { "@type": "PostalAddress", streetAddress: s.address, addressLocality: s.city, postalCode: s.zip, addressCountry: s.cc ?? "US" },
          geo: { "@type": "GeoCoordinates", latitude: s.lat, longitude: s.lng },
          mainEntityOfPage: `${SITE_URL}/stores/${s.id}`,
        }}
      />
      <nav className="flex items-center gap-1.5 text-sm text-ink-muted">
        <Link href="/" className="hover:text-matcha transition-colors">MatchaDB</Link>
        <span aria-hidden="true">/</span>
        <Link href="/matcha-map" className="hover:text-matcha transition-colors">{t("c.st.page.crumb")}</Link>
        <span aria-hidden="true">/</span>
        <span className="text-ink-faint">{s.name}</span>
      </nav>
      <header className="mt-6 rounded-md border-2 border-matcha bg-gradient-to-br from-matcha-soft to-paper-raised p-5 shadow-sm sm:p-8">
        <h1 className="font-display text-3xl font-semibold text-ink leading-tight">{s.name}</h1>
        <p className="mt-2 text-ink-muted">{place}</p>
        {s.note && <p className="mt-4 max-w-2xl leading-relaxed text-ink-muted">{s.note}</p>}
        {s.evidence && <p className="mt-2 text-sm text-ink-muted"><a href={s.evidence} target="_blank" rel="noopener noreferrer" className="text-matcha underline hover:text-forest">See the matcha on its own site</a> (checked {s.checked})</p>}
        <p className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-5">
          {s.url && (
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-forest">
              {t("c.st.website")}
            </a>
          )}
          <a href={directions} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full border border-line-strong bg-paper-raised px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-matcha-soft">
            {t("c.cf.directions")}
          </a>
        </p>
      </header>
      {profile && (profile.about || profile.matcha || (profile.facts?.length ?? 0) > 0) && (
        <AboutCard id="store-about" name={s.name} story={profile.about} matcha={profile.matcha} matchaLabel="The matcha" facts={(profile.facts ?? []) as [string, string][]} />
      )}
      {profile?.hours && profile.hours.length > 0 && (
        <section aria-labelledby="store-hours" className="mt-6 rounded-md border-2 border-line bg-paper-raised p-5 shadow-sm sm:p-6">
          <h2 id="store-hours" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Opening hours</h2>
          <ul className="mt-3 flex flex-col gap-1 text-sm text-ink">{profile.hours.map((h) => <li key={h}>{h}</li>)}</ul>
          <p className="mt-2 text-xs text-ink-faint">From their website (checked {profile.checked ?? s.checked}); check before you go.</p>
        </section>
      )}
      {profile?.shop && profile.shop.length > 0 && (
        <section aria-labelledby="store-shop" className="mt-6 overflow-hidden rounded-md border-2 border-gold bg-gradient-to-br from-gold-soft to-paper-raised shadow-sm">
          <div className="border-b-2 border-gold/40 px-5 py-4 sm:px-7">
            <h2 id="store-shop" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Matcha and matcha gear</h2>
            <p className="mt-1 text-sm text-ink-muted">Sold in {s.name}&rsquo;s own online shop. Prices and stock are theirs and were checked {profile.checked ?? s.checked}, so check the product page.</p>
          </div>
          <ul className="grid gap-3 p-5 sm:grid-cols-2 sm:p-7">
            {profile.shop.map((x) => (
              <li key={x.name + x.url} className="flex flex-col rounded-md border-2 border-line bg-paper-raised px-4 py-3 shadow-sm">
                <p className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-display text-lg font-semibold text-ink">{x.name}</span>{x.price && <span className="tabular-nums text-ink-muted">{x.price}</span>}</p>
                {x.note && <p className="mt-1 text-sm text-ink-muted">{x.note}</p>}
                <a href={x.url} target="_blank" rel="nofollow noopener noreferrer" className="mt-auto pt-3 text-sm text-matcha underline hover:text-forest">View in their shop ↗</a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {sourced.length > 0 && (
        <section aria-labelledby="store-brands" className="mt-6 rounded-md border-2 border-line bg-paper-raised p-5 shadow-sm sm:p-6">
          <h2 id="store-brands" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Where the matcha comes from</h2>
          <ul className="mt-4 flex flex-col gap-6">
            {sourced.map(({ b, prod, region, count }) => (
              <li key={b.name}>
                <p className="font-display text-xl font-semibold text-ink">{b.name}</p>
                {prod && <p className="mt-1 text-sm text-ink-muted">{prod.kind}, based in {prod.basedIn}. {prod.headline}.</p>}
                <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  <Link href={`/brands/${encodeURIComponent(b.name)}`} className="text-matcha underline hover:text-forest">All {b.name} matcha on MatchaDB</Link>
                  {prod && <Link href={`/producers/${prod.slug}`} className="text-matcha underline hover:text-forest">The story of {prod.name}</Link>}
                  <Link href="/map" className="text-matcha underline hover:text-forest">Sourcing map</Link>
                  <a href={b.evidence} target="_blank" rel="noopener noreferrer" className="text-matcha underline hover:text-forest">Where {s.name} says it carries it ↗</a>
                </p>
                {prod && region && (
                  <div className="mt-4">
                    <CultivarMap pins={[{ name: prod.basedIn, sub: region.country, lat: region.lat, lng: region.lng, count, href: null }]} label={`Map showing ${prod.basedIn}, where ${prod.name} is based`} one="{n} product in MatchaDB" many="{n} products in MatchaDB" openLabel="" />
                    <p className="mt-2 text-xs text-ink-faint">The pin marks the town {prod.name} is based in, not a street address.</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {profile && ((profile.links?.length ?? 0) > 0 || (profile.sources?.length ?? 0) > 0) && (
        <section aria-labelledby="store-links" className="mt-6 rounded-md border border-line bg-paper-raised p-5 sm:p-6">
          <h2 id="store-links" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">On their website</h2>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {(profile.links ?? []).map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer" className="text-matcha underline hover:text-forest">{l.label} ↗</a></li>)}
          </ul>
          {(profile.sources?.length ?? 0) > 0 && (
            <p className="mt-4 text-xs text-ink-faint">Source: {(profile.sources ?? []).map((x, i) => <span key={x.url}>{i > 0 && ", "}<a href={x.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-ink-muted">{x.label}</a></span>)}. Checked {profile.checked ?? s.checked}.</p>
          )}
        </section>
      )}
      <div className="mt-6 rounded-sm border border-line bg-paper-raised p-5 sm:p-6">
        <ProductRating key={s.commentsFrom ?? s.id} cafeId={s.commentsFrom ?? s.id} productName={s.name} className="rounded-sm border border-line bg-paper px-4 py-3 max-w-md" />
      </div>
      <div className="mt-6 rounded-sm border border-line bg-paper-raised p-5 sm:p-6 [&>section]:mt-0">
        <Comments targetType="cafe" targetKey={s.commentsFrom ?? s.id} subject={s.name} />
      </div>
      <p className="mt-6 text-sm">
        <Link href="/matcha-map" className="text-matcha hover:text-forest">&larr; {t("c.st.page.back")}</Link>
      </p>
    </main>
  );
}
