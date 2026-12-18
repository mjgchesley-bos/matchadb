import type { Metadata, Viewport } from "next";
import { Fraunces, Manrope, Geist_Mono, Inter } from "next/font/google";
import Link from "@/i18n/Link";
import Script from "next/script";
import { GoogleAnalyticsPageView } from "./google-analytics-pageview";
import { ConsentBanner, CookieSettingsButton } from "@/components/ConsentBanner";
import { AuthProvider } from "@/components/AuthProvider";
import { HeaderAccount } from "@/components/HeaderAccount";
import { HeaderMenu } from "@/components/HeaderMenu";
import { SiteSearch } from "@/components/SiteSearch";
import { CompareProvider } from "@/components/CompareProvider";
import { CompareTray } from "@/components/CompareTray";
import { MobileTabBar } from "@/components/MobileTabBar";
import { AccountTypeWelcome } from "@/components/AccountTypeWelcome";
import { RequestResume } from "@/components/RequestResume";
import { OwnerHome } from "@/components/OwnerHome";
import { SITE_URL, SITE_NAME, SOCIAL_PROFILES } from "@/lib/site";
import { I18nProvider } from "@/i18n/client";
import { LangSuggest } from "@/components/LangSuggest";
import { LOCALES, LOCALE_NAMES, HTML_LANG, OG_LOCALE, isLocale, localePath, type Locale } from "@/i18n/config";
import { getT, clientMessages } from "@/i18n/server";
import { notFound } from "next/navigation";
import "../globals.css";

const GA_MEASUREMENT_ID = "G-EED2DFH6L6";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz", "SOFT", "WONK"],
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "latin-ext"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// English is built ahead of time. The other languages are built the first time someone asks for a page, then kept
// (seven prebuilt copies of every page made the build too large for Amplify to deploy). A language code that isn't
// in the list is a 404 (see the check in the layout below).
export const dynamicParams = true;

// Phones: draw under the notch/home bar (the header and tab bar pad themselves with the safe-area insets) and tint the browser bar green.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#3c7a2a" };

export function generateStaticParams() {
  return [{ lang: "en" }];
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const l: Locale = isLocale(lang) ? lang : "en";
  const t = getT(l);
  return {
    metadataBase: new URL(SITE_URL),
    applicationName: SITE_NAME,
    // Lets a phone add the site to its home screen and open it full-screen like an app.
    manifest: "/manifest.webmanifest",
    appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
    title: {
      default: t("meta.title.default"),
      template: `%s | ${SITE_NAME}`,
    },
    description: t("meta.description"),
    openGraph: {
      siteName: SITE_NAME,
      type: "website",
      locale: OG_LOCALE[l],
      images: [{ url: "/images/hero-matcha-garden.jpg", width: 1024, height: 559 }],
    },
    twitter: {
      card: "summary_large_image",
    },
  };
}

export default async function RootLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}>) {
  const { lang: rawLang } = await params;
  if (!isLocale(rawLang)) notFound();
  const lang: Locale = rawLang;
  const t = getT(lang);
  return (
    <html
      lang={HTML_LANG[lang]}
      className={`${fraunces.variable} ${manrope.variable} ${geistMono.variable} ${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('consent', 'default', {
              ad_storage: 'denied',
              ad_user_data: 'denied',
              ad_personalization: 'denied',
              analytics_storage: 'denied',
              wait_for_update: 500
            });
            try {
              if (localStorage.getItem('matchadb-consent') === 'granted') {
                gtag('consent', 'update', {
                  ad_storage: 'granted',
                  ad_user_data: 'granted',
                  ad_personalization: 'granted',
                  analytics_storage: 'granted'
                });
              }
            } catch (e) {}
            // our own visits are not counted: staff browsers are marked at sign-in; ?notrack=1 marks any other device (?notrack=0 undoes it)
            try {
              var n = new URLSearchParams(location.search).get('notrack');
              if (n === '1') localStorage.setItem('mdb-notrack', '1');
              if (n === '0') localStorage.removeItem('mdb-notrack');
              if (localStorage.getItem('mdb-notrack')) window['ga-disable-${GA_MEASUREMENT_ID}'] = true;
            } catch (e) {}
            gtag('js', new Date());
            gtag('config', '${GA_MEASUREMENT_ID}', { send_page_view: false });
          `}
        </Script>
        <GoogleAnalyticsPageView />
        <I18nProvider lang={lang} messages={clientMessages(lang)}>
        <AuthProvider>
        <CompareProvider>
        <header className="sticky top-0 z-30 border-b border-line bg-white pt-[env(safe-area-inset-top)]">
          <div className="mx-auto w-full max-w-[90rem] px-4 sm:px-6 py-2.5 sm:py-4 flex flex-wrap items-center gap-x-4 lg:gap-x-12 gap-y-2">
            <Link href="/" className="flex items-baseline group">
              <span className="font-display text-[1.4rem] sm:text-[1.5rem] font-semibold tracking-tight text-forest">MatchaDB</span>
              <span className="h-1.5 w-1.5 rounded-full bg-matcha ml-0.5 mb-0.5 transition-transform duration-200 group-hover:scale-[1.8]" />
            </Link>
            {/* Sign in and the menu sit together in the far top-right corner at every screen size. The language list lives in the footer. */}
            <div className="order-2 ml-auto flex items-center gap-2 lg:order-3 lg:shrink-0">
              <HeaderAccount />
              <HeaderMenu />
            </div>
            <nav className="order-3 flex w-full flex-wrap items-center gap-x-5 gap-y-1 sm:gap-x-8 text-base lg:order-2 lg:w-auto lg:min-w-0 lg:flex-1 lg:justify-start">
              <Link
                href="/matcha-map"
                className="hidden sm:inline-flex items-center py-2 text-base font-medium text-ink decoration-matcha decoration-2 underline-offset-8 hover:underline focus-visible:underline"
              >
                <span className="sm:hidden">{t("nav.cafes.short")}</span>
                <span className="hidden sm:inline">{t("nav.cafes.long")}</span>
              </Link>
              <Link
                href="/review"
                className="hidden sm:inline-flex items-center py-2 text-base font-medium text-ink decoration-matcha decoration-2 underline-offset-8 hover:underline focus-visible:underline"
              >
                <span className="sm:hidden">{t("nav.review.short")}</span>
                <span className="hidden sm:inline">{t("nav.review.long")}</span>
              </Link>
              <Link
                href="/browse"
                className="hidden sm:inline-flex items-center py-2 text-base font-medium text-ink decoration-matcha decoration-2 underline-offset-8 hover:underline focus-visible:underline"
              >
                <span className="sm:hidden">{t("nav.search.short")}</span>
                <span className="hidden sm:inline">{t("nav.search.long")}</span>
              </Link>
              <Link
                href="/wholesale"
                className="hidden sm:inline-flex items-center py-2 text-base font-medium text-ink decoration-matcha decoration-2 underline-offset-8 hover:underline focus-visible:underline"
              >
                <span className="sm:hidden">{t("nav.wholesale.short")}</span>
                <span className="hidden sm:inline">{t("nav.wholesale.long")}</span>
              </Link>
              <SiteSearch />
            </nav>
          </div>
        </header>
        <LangSuggest lang={lang} />
        {children}
        <MobileTabBar labels={{ map: t("nav.cafes.short"), products: t("nav.search.short"), review: t("nav.review.short"), wholesale: t("nav.wholesale.short") }} />
        <footer className="border-t border-line bg-paper-raised mt-auto">
          <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col gap-3 text-xs text-ink-faint">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <span>{t("footer.tagline")}</span>
              <nav aria-label={t("footer.aria")} className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
                <Link href="/matcha-map" className="hover:text-ink-muted transition-colors">{t("footer.cafes")}</Link>
                <Link href="/cafes/in" className="hover:text-ink-muted transition-colors">{t("footer.places")}</Link>
                <Link href="/guides" className="hover:text-ink-muted transition-colors">{t("footer.guides")}</Link>
                <Link href="/wholesale" className="hover:text-ink-muted transition-colors">{t("footer.wholesale")}</Link>
                <Link href="/producers" className="hover:text-ink-muted transition-colors">{t("footer.producers")}</Link>
                <Link href="/cultivars" className="hover:text-ink-muted transition-colors">{t("footer.cultivars")}</Link>
                <Link href="/compare" className="hover:text-ink-muted transition-colors">{t("footer.compare")}</Link>
                <Link href="/regions" className="hover:text-ink-muted transition-colors">{t("footer.regions")}</Link>
                <Link href="/research" className="hover:text-ink-muted transition-colors">{t("footer.research")}</Link>
                <Link href="/about" className="hover:text-ink-muted transition-colors">{t("footer.about")}</Link>
                <Link href="/contact" className="hover:text-ink-muted transition-colors">{t("footer.contact")}</Link>
                <Link href="/badge" className="hover:text-ink-muted transition-colors">{t("footer.badge")}</Link>
                <Link href="/privacy" className="hover:text-ink-muted transition-colors">{t("footer.privacy")}</Link>
                <Link href="/terms" className="hover:text-ink-muted transition-colors">{t("footer.terms")}</Link>
                {SOCIAL_PROFILES.map((p) => (
                  <a key={p.url} href={p.url} target="_blank" rel="me noopener" className="hover:text-ink-muted transition-colors">{p.label}</a>
                ))}
                <CookieSettingsButton />
              </nav>
            </div>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1">
              <span>{t("footer.language")}:</span>
              {LOCALES.map((l) => (
                <a key={l} href={localePath(l, "/")} lang={l} hrefLang={HTML_LANG[l]} className={`hover:text-ink-muted transition-colors ${l === lang ? "font-semibold text-ink-muted" : ""}`} aria-current={l === lang ? "true" : undefined}>
                  {LOCALE_NAMES[l]}
                </a>
              ))}
            </div>
            <p className="text-center sm:text-left text-[0.7rem] text-ink-faint/80 border-t border-line pt-3">
              {t("footer.disclaimer")}
            </p>
          </div>
        </footer>
        <ConsentBanner />
        <CompareTray />
        <AccountTypeWelcome />
        <RequestResume />
        <OwnerHome />
        </CompareProvider>
        </AuthProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
