import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { WholesaleDirectory } from "@/components/WholesaleDirectory";
import { REGION_ORDER, supplierViews } from "@/lib/supplier-views";
import { CONTACT_EMAIL, SITE_URL } from "@/lib/site";
import { SUPPLIERS } from "@/lib/suppliers";
import { langOf } from "@/i18n/params";
import { isLocale, type Locale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { pageAlternates } from "@/i18n/seo";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  const alternates = pageAlternates(lang, "/wholesale");
  const title = t("ws.title");
  const description = t("ws.desc");
  return { title, description, alternates, openGraph: { title, description, url: alternates.canonical } };
}

export default async function WholesalePage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = await langOf(params);
  const t = getT(lang);
  const description = t("ws.desc");
  const suppliers = await supplierViews();
  const brandCount = new Set(SUPPLIERS.flatMap((s) => s.brands)).size;
  const fromBrands = SUPPLIERS.filter((s) => s.brands.length > 0).length;
  const independent = SUPPLIERS.length - fromBrands;
  return (
    <main className="flex-1 max-w-5xl mx-auto w-full px-6 py-10">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Wholesale matcha suppliers",
          url: `${SITE_URL}/wholesale`,
          description,
          mainEntity: {
            "@type": "ItemList",
            itemListElement: SUPPLIERS.map((s, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: s.name,
              url: s.profile ? `${SITE_URL}/wholesale/${s.slug}` : `${SITE_URL}/wholesale#${s.slug}`,
            })),
          },
        }}
      />
      <header className="rounded-md border-2 border-matcha bg-gradient-to-br from-matcha-soft to-paper-raised px-4 py-4 shadow-sm sm:px-6 sm:py-5">
        <p className="font-mono text-[0.65rem] tracking-[0.2em] uppercase text-forest">{t("footer.wholesale")}</p>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-ink leading-tight text-balance">
          {t("ws.h1")}
        </h1>
        <p className="mt-2 text-sm sm:text-base text-ink-muted leading-snug line-clamp-2 sm:line-clamp-none">
          {t(independent === 1 ? "ws.lead.one" : "ws.lead.other", { from: fromBrands, brands: brandCount, n: independent })}
        </p>
        {/* the caveats stay on the page (and in its HTML), one tap away */}
        <details className="mt-2 text-xs sm:text-sm text-ink-muted">
          <summary className="w-fit cursor-pointer font-medium text-matcha underline underline-offset-2 hover:text-forest">{t("ws.lead2.more")}</summary>
          <p className="mt-1.5 leading-relaxed">{t("ws.lead2")}</p>
        </details>
        {/* what a café owner can do here (2026-12-03) */}
        <p className="mt-3 border-t border-matcha/30 pt-3 text-sm leading-snug text-ink">{t("ws.tools")}</p>
      </header>

      <div className="mt-4">
        <WholesaleDirectory suppliers={suppliers} regionOrder={REGION_ORDER} />
      </div>

      <section className="mt-6 rounded-md border-2 border-line bg-paper-raised p-5 shadow-sm sm:p-6 [&_p]:max-w-3xl" aria-labelledby="list-h">
        <h2 id="list-h" className="font-display text-2xl font-semibold text-ink">
          {t("ws.supplier.h")}
        </h2>
        <p className="mt-3 text-ink-muted leading-relaxed">
          {t("ws.supplier.p")}
        </p>
        <p className="mt-4">
          <a
            href={`mailto:${CONTACT_EMAIL}?subject=Wholesale%20listing%20request`}
            className="inline-flex items-center rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-forest"
          >
            {t("ws.supplier.cta")}
          </a>
        </p>
      </section>
    </main>
  );
}
