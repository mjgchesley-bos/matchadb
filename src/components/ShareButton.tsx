"use client";

import { useState } from "react";
import { useT } from "@/i18n/client";

// Share this page: the phone's own share sheet where there is one (Messages, WhatsApp, AirDrop ...), otherwise the link is copied.
// The icon is the familiar box with an arrow pointing up.
export function ShareButton({ name }: { name: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = window.location.origin + window.location.pathname; // the page's own address, without tracking or preview parameters
    const title = t("c.share.title", { name });
    window.gtag?.("event", "share", { method: typeof navigator.share === "function" ? "sheet" : "copy", content_type: "cafe" });
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return; // the visitor closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const el = document.createElement("textarea"); // older browsers and pages without clipboard permission
      el.value = url;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <button
      type="button"
      onClick={share}
      aria-label={t("c.share.aria", { name })}
      className="inline-flex items-center gap-1.5 self-center rounded-full border border-matcha px-4 py-1.5 font-medium text-matcha transition-colors hover:bg-matcha-soft"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 15V3" />
        <path d="M8 7l4-4 4 4" />
        <path d="M8 11H6.5A1.500 1.500 0 0 0 5 12.500v7A1.500 1.500 0 0 0 6.500 21h11a1.500 1.500 0 0 0 1.500-1.500v-7A1.500 1.500 0 0 0 17.500 11H16" />
      </svg>
      <span aria-live="polite">{copied ? t("c.share.copied") : t("c.share.label")}</span>
    </button>
  );
}
