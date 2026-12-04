import type { Metadata } from "next";
import Link from "@/i18n/Link";
import { WholesaleCompare } from "@/components/WholesaleCompare";
import { supplierViews } from "@/lib/supplier-views";
import { langOf } from "@/i18n/params";
import { isLocale, type Locale } from "@/i18n/config";
import { getT } from "@/i18n/server";

// The buyer's wholesale shortlist side by side. The list lives in the visitor's browser, so this page has nothing of its own to index.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  return { title: t("wsc.title"), description: t("wsc.desc"), robots: { index: false, follow: true } };
}

export default async function WholesaleComparePage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = await langOf(params);
  const t = getT(lang);
  // the comparison needs the facts, not each supplier's product list
  const suppliers = (await supplierViews()).map((s) => ({ ...s, catalog: undefined, catalogNote: undefined }));
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <nav aria-label={t("prod.crumb.aria")} className="flex items-center gap-1.5 text-sm text-ink-muted">
        <Link href="/" className="transition-colors hover:text-matcha">MatchaDB</Link>
        <span aria-hidden="true">/</span>
        <Link href="/wholesale" className="transition-colors hover:text-matcha">{t("footer.wholesale")}</Link>
        <span aria-hidden="true">/</span>
        <span className="text-ink-faint">{t("wsc.crumb")}</span>
      </nav>
      <header className="mt-4 rounded-md border-2 border-matcha bg-gradient-to-br from-matcha-soft to-paper-raised px-4 py-4 shadow-sm sm:px-6 sm:py-5">
        <p className="font-mono text-[0.65rem] uppercase tracking-[0.2em] text-forest">{t("footer.wholesale")}</p>
        <h1 className="mt-1 text-balance font-display text-2xl font-semibold leading-tight text-ink sm:text-3xl">{t("wsc.h1")}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-snug text-ink-muted sm:text-base">{t("wsc.lead")}</p>
      </header>
      <WholesaleCompare suppliers={suppliers} />
    </main>
  );
}
