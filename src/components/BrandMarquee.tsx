import type { ReactNode } from "react";
import Link from "@/i18n/Link";
import { getT } from "@/i18n/server";
import type { Locale } from "@/i18n/config";
import { BrandLogo } from "./product-cards";

// "Brands we track": two slow rows of logos moving in opposite directions. Well-known brands only, and only logos
// that stay readable at this size (very tall, narrow ones are left out).
const ROWS = [
  ["Ippodo", "Matchaful", "Marukyu Koyamaen", "Naoki Matcha", "Kettl", "Yamamasa Koyamaen", "Mizuba Tea Co", "Ito En", "Encha"],
  ["Cha Cha Matcha", "Rocky's", "Aiya", "Nakamura Tokichi", "Rishi Tea", "Matcha.com", "Ujido", "Pique Tea", "Tenzo Tea", "Maeda-en"],
];

// The second copy only makes the loop seamless. It scrolls into view like the first, so its logos must stay
// clickable (no `inert`); it is only taken out of the keyboard order and hidden from screen readers.
function Strip({ reverse, seconds, children }: { reverse?: boolean; seconds: number; children: (copy: boolean) => ReactNode }) {
  return (
    <div className="marquee">
      <div className="marquee-track" style={{ animationDuration: `${seconds}s`, animationDirection: reverse ? "reverse" : "normal" }}>
        <div className="marquee-set">{children(false)}</div>
        <div className="marquee-set" aria-hidden="true">{children(true)}</div>
      </div>
    </div>
  );
}

// `heading` shows the "Brands we track" title (home page); the Database page has its own title above.
export function BrandMarquee({ lang, heading = true, className = "" }: { lang: Locale; heading?: boolean; className?: string }) {
  const t = getT(lang);
  return (
    <section aria-label={t("h.brands.title")} data-brand-strips className={className}>
      {heading && <h2 className="mb-5 text-center font-display text-2xl font-semibold text-ink sm:text-3xl">{t("h.brands.title")}</h2>}
      {ROWS.map((row, i) => (
        <Strip key={i} reverse={i === 1} seconds={row.length * 4}>
          {(copy) =>
            row.map((b) => (
              <Link key={b} href={`/brands/${encodeURIComponent(b)}`} title={b} tabIndex={copy ? -1 : undefined} className="flex h-14 items-center px-6 opacity-90 transition-opacity hover:opacity-100">
                {b === "Matcha.com" ? (
                  // The full logo is mostly white space and unreadable this small, so the strip shows its wordmark alone.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src="/logos/matcha-com-wordmark.png" width={145} height={12} alt={t("pc.logoAlt", { brand: b })} />
                ) : (
                  <BrandLogo brandName={b} size={36} maxWidth={124} plain eager logoAlt={t("pc.logoAlt", { brand: b })} />
                )}
              </Link>
            ))
          }
        </Strip>
      ))}
    </section>
  );
}
