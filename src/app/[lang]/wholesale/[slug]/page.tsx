import type { Metadata } from "next";
import Link from "@/i18n/Link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { BrandLogo } from "@/components/product-cards";
import { CONTACT_EMAIL, SITE_URL } from "@/lib/site";
import { SUPPLIERS, supplierBySlug, TAG_LABELS, type Supplier } from "@/lib/suppliers";
import { CatalogCard, WholesaleProductCard } from "@/components/WholesaleCards";
import { getBrandProducts, recheckOwnerListings } from "@/lib/db";
import { langOf } from "@/i18n/params";
import { INTL_LANG, isLocale, type Locale } from "@/i18n/config";
import { getT, getTV } from "@/i18n/server";
import { rich } from "@/i18n/rich";
import { pageAlternates } from "@/i18n/seo";

// Full profiles exist only for suppliers whose own site gives enough detail to fill one in;
// every other supplier is listed on /wholesale.
// Built the first time someone asks for each page, then kept for a day: prebuilding every supplier page in every language
// was ~35 MB of the build output, and the host refuses a deployment over 220 MB.
export const revalidate = 86400;
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string; slug: string }> }): Promise<Metadata> {
  const { slug, lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  const s = supplierBySlug(slug);
  if (!s) return {};
  const alternates = pageAlternates(lang, `/wholesale/${s.slug}`);
  const title = t("ws.slug.title", { name: s.name });
  const description = s.profile
    ? `${s.name}${s.hq ? ` (${s.hq})` : ""} supplies bulk matcha from ${s.profile.origins.join(" and ")}. ${/^\s*not stated/i.test(s.profile.minimumOrder) ? "" : `${s.profile.minimumOrder}. `}Terms and certifications as the supplier states them.`
    : `${s.name}: ${s.summary} Wholesale details and products as the supplier states them.`;
  return { title, description: lang === "en" ? description : t("ws.desc"), alternates, openGraph: { title, description, url: alternates.canonical }, ...(s.slug === DEMO_SUPPLIER_SLUG ? { robots: { index: false, follow: false } } : {}) };
}

import { DEMO_SUPPLIER_SLUG } from "@/lib/demo-supplier-data";
import { getSupplierOwnerData, supplierHasOwner } from "@/lib/supplier-owner-server";
import { sampleLine } from "@/lib/supplier-owner-page";
import { ownedPageFreshness } from "@/lib/cafe-owner-page-server";
import { OwnerFreshness } from "@/components/OwnerFreshness";
import { SupplierOwnerSections } from "@/components/SupplierOwnerSections";
import { SupplierCertificates } from "@/components/SupplierCertificates";
import { ClaimButton } from "@/components/ClaimButton";
import { WholesaleMessageButton } from "@/components/WholesaleMessageButton";
import { ShortlistButton, WholesaleShortlistTray } from "@/components/WholesaleShortlist";
import { ServedAt } from "@/components/CafeSuppliers";
import { Fragment } from "react";
import { SUPPLIER_SECTIONS, sectionOrder, type SupplierSection } from "@/lib/section-order";
import { WholesaleOffer } from "@/components/WholesaleOffer";
import { cafeMediaUrl } from "@/lib/cafe-owner-page";
import { PlaceMap } from "@/components/PlaceMap";
import { placesFor, placeLine } from "@/lib/supplier-places";

export default async function SupplierPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { slug } = await params;
  const lang = await langOf(params);
  const t = getT(lang);
  const tv = getTV(lang);
  const s = supplierBySlug(slug);
  if (!s) notFound();
  const p = s.profile;
  const geo = placesFor(s.slug);
  // the base and the one source are the same place (ZJ Matcha: Jingshan both times): one map, one combined title
  const same = !!geo.base && geo.sources.length === 1 && Math.abs(geo.base.lat - geo.sources[0].lat) < 0.05 && Math.abs(geo.base.lng - geo.sources[0].lng) < 0.05;
  const [owner, hasOwner] = await Promise.all([getSupplierOwnerData(slug), supplierHasOwner(slug)]);
  if (owner || hasOwner) await ownedPageFreshness();  // a business edits this page: cache it for minutes, not a day
  recheckOwnerListings();
  const dbProducts = await Promise.all(s.brands.map(async (b) => ({ brand: b, products: await getBrandProducts(b) })));
  const productCount = dbProducts.reduce((n, x) => n + x.products.length, 0);
  const url = pageAlternates(lang, `/wholesale/${s.slug}`).canonical;
  const verified = new Intl.DateTimeFormat(INTL_LANG[lang], { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${s.verified}T00:00:00Z`));
  const hq = s.hq ?? "";

  const rows: { label: string; value: React.ReactNode }[] = !p ? [] : [
    ...(hq ? [{ label: t("ws.slug.r.hq"), value: hq }] : []),
    { label: t("ws.slug.r.src"), value: p.origins.join(" and ") },
    { label: t("ws.slug.r.grades"), value: p.organic },
    ...(/^\s*not stated/i.test(p.minimumOrder) ? [] : [{ label: t("ws.slug.r.min"), value: p.minimumOrder }]),
    { label: t("ws.slug.r.docs"), value: p.documentation },
    { label: t("ws.slug.r.samples"), value: p.samples },
    { label: t("ws.slug.r.pl"), value: p.privateLabel },
    { label: t("ws.slug.r.ship"), value: p.shipping },
    { label: t("ws.slug.r.price"), value: p.pricing },
    { label: t("ws.slug.r.sells"), value: p.customers },
  ];

  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-10">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: s.name,
          url: s.website,
          description: s.summary,
          ...(hq ? { address: { "@type": "PostalAddress", addressLocality: hq.split(",")[0].trim(), addressCountry: hq.split(",").pop()?.trim() } } : {}),
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "MatchaDB", item: SITE_URL },
            { "@type": "ListItem", position: 2, name: t("footer.wholesale"), item: pageAlternates(lang, "/wholesale").canonical },
            { "@type": "ListItem", position: 3, name: s.name, item: url },
          ],
        }}
      />
      {s.slug === DEMO_SUPPLIER_SLUG && <p className="mb-3 rounded-sm border-2 border-gold bg-gold-soft px-4 py-2 text-sm text-ink">Demo page: a made-up supplier that MatchaDB staff use to preview what a wholesaler&apos;s page looks like. It is not a real business.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t("prod.crumb.aria")} className="flex items-center gap-1.5 text-sm text-ink-muted">
          <Link href="/" className="hover:text-matcha transition-colors">MatchaDB</Link>
          <span aria-hidden="true">/</span>
          <Link href="/wholesale" className="hover:text-matcha transition-colors">{t("footer.wholesale")}</Link>
          <span aria-hidden="true">/</span>
          <span className="text-ink-faint">{s.name}</span>
        </nav>
        {s.slug !== DEMO_SUPPLIER_SLUG && <WholesaleMessageButton slug={s.slug} name={s.name} website={s.url} samples={(owner?.page.sample_policy ? sampleLine(owner.page) : (owner?.page.samples ?? p?.samples)) || null} />}
      </div>

      {owner?.page.cover_path && (
        // eslint-disable-next-line @next/next/no-img-element -- supplier cover photo from storage
        <img src={cafeMediaUrl(owner.page.cover_path)} alt={s.name} className="mt-6 h-40 w-full rounded-sm border-2 border-line-strong object-cover sm:h-64" />
      )}
      <header className="mt-6">
        {/* like a café page: it opens on a picture when the owner has one, otherwise on maps of where the supplier is and where its matcha is from */}
        {!owner?.page.cover_path && (geo.base || geo.sources.length > 0) && (
          <div className={`mb-8 grid gap-4 ${geo.base && geo.sources.length > 0 && !same ? "md:grid-cols-2" : ""}`}>
            {same && geo.base && <section aria-labelledby="ws-both" className="overflow-hidden rounded-md border-2 border-line bg-paper-raised shadow-sm">
              <h2 id="ws-both" className="border-b border-line px-4 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-forest">Where we are and where our matcha is from</h2>
              <PlaceMap places={[geo.base]} label={`Map of ${geo.base.label}, where ${s.name} is based and where it says its matcha is from`} />
              <p className="border-t border-line px-4 py-2 text-sm text-ink-muted">{s.hq && s.hq.length <= 50 ? s.hq : geo.base.label}{geo.base.approx ? " (approximate area)" : ""}, as the supplier lists it</p>
            </section>}
            {!same && geo.base && <section aria-labelledby="ws-where" className="overflow-hidden rounded-md border-2 border-line bg-paper-raised shadow-sm">
              <h2 id="ws-where" className="border-b border-line px-4 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-forest">Where we are</h2>
              <PlaceMap places={[geo.base]} label={`Map of ${geo.base.label}, where ${s.name} is based`} />
              <p className="border-t border-line px-4 py-2 text-sm text-ink-muted"><>{s.hq && s.hq.length <= 50 ? s.hq : geo.base.label}{geo.base.approx ? " (approximate area)" : ""}</></p>
            </section>}
            {!same && geo.sources.length > 0 && <section aria-labelledby="ws-from" className="overflow-hidden rounded-md border-2 border-line bg-paper-raised shadow-sm">
              <h2 id="ws-from" className="border-b border-line px-4 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-forest">Where our matcha is from</h2>
              <PlaceMap places={geo.sources} label={`Map of where ${s.name} says its matcha is from: ${placeLine(geo.sources)}`} />
              <p className="border-t border-line px-4 py-2 text-sm text-ink-muted">{`${placeLine(geo.sources)}, as the supplier lists it${geo.sources.some((x) => x.approx) ? " (dashed areas are approximate)" : ""}`}</p>
            </section>}
            {!same && !(geo.base && geo.sources.length > 0) && <p className="text-sm text-ink-faint">{geo.base ? "This supplier doesn't say where its matcha is grown." : "Where this supplier is based isn't listed on its site yet."}</p>}
          </div>
        )}
        <p className="font-mono text-xs tracking-[0.2em] uppercase text-forest mb-2">{t("ws.slug.eyebrow")}</p>
        <div className="flex items-center gap-4">
          {owner?.page.logo_path ? (
            // eslint-disable-next-line @next/next/no-img-element -- supplier logo from storage
            <img src={cafeMediaUrl(owner.page.logo_path)} alt={`${s.name} logo`} width={96} height={96} className="h-20 w-20 shrink-0 rounded-md border border-line bg-paper object-contain p-1 sm:h-24 sm:w-24" />
          ) : (
            <BrandLogo brandName={s.name} size={64} maxWidth={200} allowTallerThanSize />
          )}
          <h1 className="font-display text-4xl sm:text-6xl font-semibold text-ink leading-[1.02] text-balance min-w-0 break-words">{s.name}</h1>
        </div>
        {(s.hq || geo.base) && <p className="mt-2 text-ink-muted">{s.hq && s.hq.length <= 50 ? s.hq : geo.base?.label ?? s.hq}</p>}
        {owner?.page.tagline && <p className="mt-2 font-display text-lg text-forest">{owner.page.tagline}</p>}
        <p className="mt-3 flex flex-wrap gap-2">
          {hasOwner && <span className="inline-flex items-center gap-1.5 rounded-full border border-matcha bg-matcha-soft px-3 py-0.5 text-xs font-medium text-forest">&#10003; Verified supplier account</span>}
          {s.tags.map((tg) => <span key={tg} className="inline-flex items-center rounded-full border border-line-strong bg-paper-raised px-3 py-0.5 text-xs font-medium text-ink-muted">{TAG_LABELS[tg]}</span>)}
        </p>
        {owner?.page.certificates && <SupplierCertificates name={s.name} items={owner.page.certificates} />}
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 border-y border-line py-3 text-sm">
          <a
            href={s.website}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-forest"
          >
            {t("ws.slug.visit", { name: s.name })}
          </a>
          {s.slug !== DEMO_SUPPLIER_SLUG && <ShortlistButton slug={s.slug} name={s.name} className="px-5 py-2.5" />}
          {!hasOwner && s.slug !== DEMO_SUPPLIER_SLUG && <OwnerFreshness kind="supplier" id={s.slug} />}
          {!hasOwner && s.slug !== DEMO_SUPPLIER_SLUG && <ClaimButton kind="wholesale" id={s.slug} name={s.name} className="bg-paper-raised px-5 py-2.5" />}
          {(s.links ?? []).map((l) => (
            <a
              key={l.url}
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-full border border-line-strong bg-paper-raised px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-matcha-soft"
            >
              {l.label}
            </a>
          ))}
        </div>
        <p className="mt-5 max-w-3xl text-lg text-ink-muted leading-relaxed">{s.summary}</p>
        {(() => {
          // At-a-glance facts, straight from the supplier's own site; anything the site does not state is left out, never guessed.
          const stated = (v?: string) => (v && !/^\s*not stated/i.test(v) ? v : null);
          const facts: [string, string | null][] = [
            [t("ws.slug.r.min"), stated(p?.minimumOrder)],
            [t("ws.slug.r.ship"), stated(p?.shipping)],
            [t("ws.slug.r.samples"), owner?.page.sample_policy ? sampleLine(owner.page) : stated(owner?.page.samples ?? p?.samples)],
            [t("ws.slug.r.src"), p?.origins?.length ? p.origins.join(" and ") : null],
          ];
          const shown = facts.filter((f): f is [string, string] => !!f[1]);
          if (shown.length === 0) return null;
          return (
            <dl className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-px overflow-hidden rounded-md border border-line bg-line">
              {shown.map(([k, v]) => (
                <div key={k} className="bg-white px-4 py-3">
                  <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">{k}</dt>
                  <dd className="mt-1 text-sm leading-snug text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          );
        })()}
      </header>

      {/* The cards below the header, in the owner's order. */}
      {(() => {
        const cards: Record<SupplierSection, React.ReactNode> = {
          about: (
            <>
          {owner && <SupplierOwnerSections name={s.name} data={owner} part="about" />}
            </>
          ),
          terms: (
            <>
          {owner && <SupplierOwnerSections name={s.name} data={owner} part="terms" />}
            </>
          ),
          products: (
            <>
          {owner && <SupplierOwnerSections name={s.name} data={owner} part="products" />}
            </>
          ),
          photos: (
            <>
          {owner && <SupplierOwnerSections name={s.name} data={owner} part="photos" />}
            </>
          ),
          files: (
            <>
          {owner && <SupplierOwnerSections name={s.name} data={owner} part="files" />}
            </>
          ),
          contact: (
            <>
          {owner && <SupplierOwnerSections name={s.name} data={owner} part="contact" />}
            </>
          ),
          offer: (
            <>
          <WholesaleOffer s={s} t={t} />
            </>
          ),
          catalog: (
            <>
          {((s.catalog?.length ?? 0) > 0 || productCount > 0) && (
          <section className="mt-6 overflow-hidden rounded-sm border border-line bg-paper-raised" aria-labelledby="catalog-h">
            <h2 id="catalog-h" className="border-b border-line bg-matcha-soft px-5 py-3 font-display text-xl font-semibold text-ink">{t("ws.slug.catalog")}</h2>
            <div className="flex flex-col gap-5 p-5">
              {s.catalog && s.catalog.length > 0 && <p className="text-sm text-ink-faint">{t("ws.slug.catalogNote", { name: s.name, date: verified })}</p>}
              <ul className="grid gap-4 sm:grid-cols-2">
                {(s.catalog ?? []).map((item) => (
                  <CatalogCard key={item.name} item={item} t={t} tv={tv} />
                ))}
              </ul>
              {productCount > 0 && (
                <>
                  <p className="text-sm text-ink-faint">{t("ws.slug.dbNote", { brands: s.brands.join(", ") })}</p>
                  {dbProducts.filter((x) => x.products.length > 0).map((x) => (
                    <div key={x.brand}>
                      {s.brands.length > 1 && (
                        <h3 className="mb-3 text-base font-bold text-ink">
                          <Link href={`/brands/${encodeURIComponent(x.brand)}`} className="hover:text-matcha">{x.brand}</Link>
                        </h3>
                      )}
                      <ul className="grid gap-4 sm:grid-cols-2">
                        {x.products.map((pr) => (
                          <li key={pr.id}>
                            <WholesaleProductCard product={pr} lang={lang} t={t} tv={tv} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </>
              )}
            </div>
            {s.catalog && s.catalog.length > 0 && (s.catalogNote || s.catalog.some((c) => c.flavor)) && (
              <p className="border-t border-line px-5 py-3 text-xs leading-relaxed text-ink-faint">
                {s.catalog.some((c) => c.flavor) && <>{t("ws.slug.f.note")} </>}
                {s.catalogNote}
              </p>
            )}
          </section>
          )}
            </>
          ),
          details: (
            <>
          {rows.length > 0 && (
          <section className="mt-6 overflow-hidden rounded-sm border border-line bg-paper-raised" aria-labelledby="terms-h">
            <h2 id="terms-h" className="border-b border-line bg-matcha-soft px-5 py-3 font-display text-xl font-semibold text-ink">{t("ws.slug.terms")}</h2>
            <dl className="divide-y divide-line px-5">
              {rows.map((r) => (
                <div key={r.label} className="grid grid-cols-1 sm:grid-cols-[11rem_1fr] gap-x-6 gap-y-1 py-3.5">
                  <dt className="text-sm text-ink-faint">{r.label}</dt>
                  <dd className="text-ink leading-relaxed">{r.value}</dd>
                </div>
              ))}
            </dl>
          </section>
          )}

          {p && (
          <section className={`mt-6 grid gap-6 ${s.catalog?.length || productCount > 0 ? "" : "sm:grid-cols-2"}`}>
            {!s.catalog?.length && productCount === 0 && (
            <div className="overflow-hidden rounded-sm border border-line bg-paper-raised">
              <h2 className="border-b border-line bg-matcha-soft px-5 py-3 font-display text-xl font-semibold text-ink">{t("ws.slug.products")}</h2>
              <ul className="list-disc pl-10 pr-5 py-4 flex flex-col gap-1.5 text-ink-muted">
                {p.products.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
            )}
            <div className="overflow-hidden rounded-sm border border-line bg-paper-raised">
              <h2 className="border-b border-line bg-matcha-soft px-5 py-3 font-display text-xl font-semibold text-ink">{t("ws.slug.certs")}</h2>
              <ul className="list-disc pl-10 pr-5 py-4 flex flex-col gap-1.5 text-ink-muted">
                {p.certifications.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          </section>
          )}
            </>
          ),
        };
        return sectionOrder(owner?.page.section_order, SUPPLIER_SECTIONS).map((k) => <Fragment key={k}>{cards[k]}</Fragment>);
      })()}

      {s.slug !== DEMO_SUPPLIER_SLUG && <ServedAt slug={s.slug} name={s.name} />}
      {s.slug !== DEMO_SUPPLIER_SLUG && <WholesaleShortlistTray />}

      <section className="mt-6 rounded-sm border border-dashed border-line-strong px-5 py-4 text-sm text-ink-muted leading-relaxed">
        <p>
          <strong className="text-ink">{t("ws.slug.where")}</strong> {t("ws.slug.note", { name: s.name, date: verified })}{" "}
          {s.sources.map((src, i) => (
            <span key={src.url}>
              {i > 0 && ", "}
              <a href={src.url} target="_blank" rel="noopener noreferrer" className="text-matcha underline hover:text-forest">
                {src.label}
              </a>
            </span>
          ))}
          {lang === "ja" || lang === "zh" ? "。" : "."}{" "}
          {rich(t("ws.slug.disclaimer", { link: "{link}" }), {
            link: (
              <a href={`mailto:${CONTACT_EMAIL}?subject=Wholesale%20listing%20update:%20${encodeURIComponent(s.name)}`} className="text-matcha underline hover:text-forest">
                {t("ws.slug.tell")}
              </a>
            ),
          })}
        </p>
      </section>

      <p className="mt-8 text-sm">
        <Link href="/wholesale" className="text-matcha hover:text-forest">&larr; {t("ws.slug.all")}</Link>
      </p>
    </main>
  );
}
