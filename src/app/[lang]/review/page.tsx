import type { Metadata } from "next";
import { PageHero } from "@/components/PageUI";
import { ReviewFinder } from "@/components/ReviewFinder";
import { isLocale, type Locale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { pageAlternates } from "@/i18n/seo";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  const alternates = pageAlternates(lang, "/review");
  return { title: t("review.title"), description: t("review.desc"), alternates, robots: { index: false, follow: true } };
}

export default async function ReviewPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  return (
    <main className="flex-1 max-w-3xl mx-auto w-full px-6 py-10">
      <PageHero eyebrow={t("review.eyebrow")} title={t("review.title")} lede={t("review.desc")} />
      <ReviewFinder />
    </main>
  );
}
