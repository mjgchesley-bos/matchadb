"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { LOCALES, LOCALE_NAMES, localePath, type Locale } from "@/i18n/config";

// A slim bar offering the page in the visitor's own language when their browser asks for one we have and the page is in another.
// Added 2026-12-04: most visitors from Japan arrive from Google on the English version of a café page with a Japanese-language browser.
// The offer is written in the language being offered. Closing it is remembered on this device; nothing is redirected automatically.
const TEXT: Record<Locale, { say: string; go: string; close: string }> = {
  en: { say: "This page is also available in English.", go: "View in English", close: "Close" },
  ja: { say: "このページは日本語でもご覧いただけます。", go: "日本語で見る", close: "閉じる" },
  ko: { say: "이 페이지는 한국어로도 볼 수 있습니다.", go: "한국어로 보기", close: "닫기" },
  zh: { say: "本页面也提供简体中文版。", go: "查看中文版", close: "关闭" },
  es: { say: "Esta página también está disponible en español.", go: "Ver en español", close: "Cerrar" },
  fr: { say: "Cette page est aussi disponible en français.", go: "Voir en français", close: "Fermer" },
  de: { say: "Diese Seite gibt es auch auf Deutsch.", go: "Auf Deutsch ansehen", close: "Schließen" },
};
const KEY = "mdb-lang-suggest";

export function LangSuggest({ lang }: { lang: Locale }) {
  const pathname = usePathname();
  const [want, setWant] = useState<Locale | null>(null);
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY)) return;
    } catch {
      return;
    }
    const first = (navigator.languages?.[0] ?? navigator.language ?? "").toLowerCase().split("-")[0];
    const match = LOCALES.find((l) => l === first);
    if (match && match !== lang) setWant(match);
  }, [lang]);
  if (!want) return null;
  const bare = (pathname || "/").replace(/^\/(en|ja|ko|zh|es|fr|de)(?=\/|$)/, "") || "/";
  const href = localePath(want, bare) + (typeof window !== "undefined" ? window.location.search : "");
  const remember = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
  };
  const x = TEXT[want];
  return (
    <div lang={want} className="border-b border-line bg-matcha-soft">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2 text-sm text-ink sm:px-6">
        <p className="min-w-0 flex-1 leading-snug">{x.say}</p>
        {/* a full page load, so the whole page (and its <html lang>) arrives in the chosen language */}
        <a href={href} onClick={remember} className="shrink-0 rounded-full bg-matcha px-3.5 py-1.5 font-medium text-paper hover:bg-forest" aria-label={`${x.go} (${LOCALE_NAMES[want]})`}>
          {x.go}
        </a>
        <button
          type="button"
          onClick={() => {
            remember();
            setWant(null);
          }}
          aria-label={x.close}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg text-ink-muted hover:bg-paper"
        >
          ×
        </button>
      </div>
    </div>
  );
}
