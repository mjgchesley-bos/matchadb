import type { Metadata } from "next";
import Link from "@/i18n/Link";
import { getBrandIndex } from "@/lib/db";
import { BrandLogo } from "@/components/product-cards";
import { getBrandLogoPath } from "@/lib/logos";
import { langOf } from "@/i18n/params";
import { isLocale, type Locale } from "@/i18n/config";
import { pageAlternates } from "@/i18n/seo";

// Built once, kept for a day (same reason as the brand pages: no per-request rendering).
export const revalidate = 86400;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const alternates = pageAlternates(lang, "/brands");
  const title = "Matcha brands";
  const description = "Every matcha brand on MatchaDB, with its products, prices and sourcing.";
  return { title, description, alternates, openGraph: { title, description, url: alternates.canonical } };
}

export default async function BrandsIndex({ params }: { params: Promise<{ lang: string }> }) {
  await langOf(params);
  const brands = await getBrandIndex();
  return (
    <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-10">
      <header className="border-b border-line pb-6">
        <h1 className="font-display text-3xl font-semibold leading-tight text-ink text-balance sm:text-4xl">Matcha brands</h1>
        <p className="mt-3 max-w-3xl text-lg leading-relaxed text-ink-muted">
          {brands.length} brands with products listed. Best-known first, then A to Z.
        </p>
      </header>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {brands.map((b) => (
          <li key={b.name}>
            <Link
              href={`/brands/${encodeURIComponent(b.name)}`}
              className="flex items-center gap-3 rounded-md border border-line bg-white px-4 py-3 hover:border-matcha"
            >
              {getBrandLogoPath(b.name) ? <BrandLogo brandName={b.name} size={28} maxWidth={96} plain /> : null}
              <span className="min-w-0 flex-1 truncate font-medium text-ink">{b.name}</span>
              <span className="shrink-0 text-sm text-ink-muted">{b.products} {b.products === 1 ? "product" : "products"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
