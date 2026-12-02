import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalPage } from "@/components/LegalPage";
import { BadgeCode } from "@/components/BadgeCode";
import Link from "@/i18n/Link";
import { isLocale, type Locale } from "@/i18n/config";
import { pageAlternates } from "@/i18n/seo";

// "Listed on MatchaDB" badge: a small image a café or supplier can put on its own website, linking to its page here.
// English only for now. Free, optional, and has no effect on where a place appears on the map.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const title = "Listed on MatchaDB Badge for Cafés and Suppliers";
  const description = "A free badge for cafés and matcha suppliers listed on MatchaDB. Pick a colour, copy one line of HTML, and link your website to your MatchaDB page.";
  return { title, description, alternates: pageAlternates(lang, "/badge"), openGraph: { title, description } };
}

export default async function BadgePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: raw } = await params;
  if (!isLocale(raw)) notFound();
  const lang: Locale = raw;
  return (
    <LegalPage lang={lang} englishOnly eyebrow="For cafés and suppliers" title="Listed on MatchaDB badge">
      <p>
        If your café or matcha business is listed on MatchaDB, you can show this badge on your own website. It links your visitors to your page here, where they can see your matcha menu, directions and member ratings.
      </p>
      <p>The badge is free and optional. It does not change where you appear on the map or in search: nobody can pay or trade for a better position.</p>

      <h2>Get the badge</h2>
      <BadgeCode />

      <h2>Where to put it</h2>
      <p>Most cafés place it in the footer of their website or on their menu or contact page. Paste the code wherever your website builder accepts HTML (often called an "embed" or "custom code" block).</p>

      <h2>Not listed yet, or not the owner on record?</h2>
      <p>
        Find your café on the <Link href="/matcha-map">matcha map</Link> and use "Are you the owner?" on its page to claim it, or <Link href="/contact">tell us</Link> about a café we are missing.
      </p>
    </LegalPage>
  );
}
