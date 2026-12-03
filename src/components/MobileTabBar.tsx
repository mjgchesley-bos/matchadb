"use client";

import { usePathname } from "next/navigation";
import Link from "@/i18n/Link";

// Phones only: the four main sections as a fixed bar at the bottom of the screen, the way an app's tab bar works
// (thumb reach, always visible, the current section highlighted). Larger screens keep the links in the header.
// The height is the CSS variable --tabbar (globals.css) so the cookie notice and compare tray can sit above it.
type Tab = { href: string; label: string; match: RegExp; icon: React.ReactNode };

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function MobileTabBar({ labels }: { labels: { map: string; products: string; review: string; wholesale: string } }) {
  // strip a language prefix so /ja/browse matches the same tab as /browse
  const path = (usePathname() || "/").replace(/^\/(en|ja|ko|zh|es|fr|de)(?=\/|$)/, "") || "/";
  const tabs: Tab[] = [
    {
      href: "/matcha-map", label: labels.map, match: /^\/(matcha-map|cafes|stores)(\/|$)/,
      icon: <svg viewBox="0 0 24 24" className="h-6 w-6" {...S}><path d="M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.500 15.400 12 21 12 21z" /><circle cx="12" cy="10.500" r="2.300" /></svg>,
    },
    {
      href: "/browse", label: labels.products, match: /^\/(browse|products|brands|compare)(\/|$)/,
      icon: <svg viewBox="0 0 24 24" className="h-6 w-6" {...S}><rect x="6" y="8" width="12" height="12.500" rx="1.800" /><path d="M8 8V5.500h8V8M9.500 13h5" /></svg>,
    },
    {
      href: "/review", label: labels.review, match: /^\/review(\/|$)/,
      icon: <svg viewBox="0 0 24 24" className="h-6 w-6" {...S}><path d="M12 3.800l2.500 5.200 5.700.800-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800z" /></svg>,
    },
    {
      href: "/wholesale", label: labels.wholesale, match: /^\/wholesale(\/|$)/,
      icon: <svg viewBox="0 0 24 24" className="h-6 w-6" {...S}><path d="M4 10.500l1.300-5h13.400l1.300 5M5 10.500V20h14v-9.500M4 10.500h16M10 20v-5h4v5" /></svg>,
    },
  ];
  return (
    <nav aria-label="Main" className="mobile-tabbar fixed inset-x-0 bottom-0 z-40 border-t border-line-strong bg-paper-raised/95 backdrop-blur sm:hidden">
      <ul className="mx-auto flex max-w-md items-stretch">
        {tabs.map((t) => {
          const on = t.match.test(path);
          return (
            <li key={t.href} className="min-w-0 flex-1">
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex h-[3.5rem] flex-col items-center justify-center gap-0.5 px-1 text-[0.6875rem] font-medium leading-none ${on ? "text-matcha" : "text-ink-muted"}`}
              >
                <span className={`flex h-7 w-12 items-center justify-center rounded-full ${on ? "bg-matcha-soft" : ""}`}>{t.icon}</span>
                <span className="max-w-full truncate">{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
