"use client";

import Link from "@/i18n/Link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useSb } from "@/lib/demo";

const ICONS = {
  source: <path d="M12 3l8 4.500v9L12 21l-8-4.500v-9L12 3zm-8 4.500l8 4.500 8-4.500M12 12v9" />,
  find: <path d="M12 21s-7-6.200-7-11.500a7 7 0 0114 0C19 14.800 12 21 12 21zm0-9a2.500 2.500 0 100-5 2.500 2.500 0 000 5z" />,
  chat: <path d="M4 5h16v12H9l-5 4V5z" />,
};

// The shortcuts at the top of a business's page editor: where cafés and wholesalers find and talk to each other.
export function BusinessQuickLinks({ kind }: { kind: "cafe" | "wholesale" }) {
  const supabase = useSb();
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!uid) return;
    let live = true;
    void supabase().rpc("unread_messages").then(({ data, error }) => live && !error && setUnread(Number(data) || 0));
    return () => { live = false; };
  }, [uid, supabase]);
  if (!user) return null;
  const main = kind === "cafe"
    ? { href: "/wholesale", icon: ICONS.source, title: "Source matcha from wholesalers", text: "Browse suppliers and what they offer. Message the ones that have claimed their page." }
    : { href: "/matcha-map", icon: ICONS.find, title: "Find cafés to supply", text: "Search matcha cafés in your markets. Message the ones that have claimed their page." };
  const tiles = [
    { ...main, primary: true, badge: 0 },
    { href: "/messages", icon: ICONS.chat, title: "Messages", text: kind === "cafe" ? "Your conversations with wholesalers and other businesses." : "Your conversations with cafés and other businesses.", primary: false, badge: unread },
  ];

  return (
    <nav aria-label="Business shortcuts" className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      {tiles.map((x) => (
        <Link key={x.href} href={x.href} className={`group flex items-center gap-4 rounded-md border-2 border-matcha p-4 shadow-sm transition-colors sm:p-5 ${x.primary ? "bg-matcha text-paper hover:bg-forest" : "bg-paper-raised text-ink hover:bg-matcha-soft"}`}>
          <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${x.primary ? "bg-paper text-forest" : "bg-matcha-soft text-forest"}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{x.icon}</svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 font-display text-lg font-semibold leading-snug">
              {x.title}
              {x.badge > 0 && <span className="rounded-full bg-matcha px-2.5 py-0.5 font-sans text-xs text-paper">{x.badge} new</span>}
            </span>
            <span className={`mt-0.5 block text-sm ${x.primary ? "text-paper/85" : "text-ink-muted"}`}>{x.text}</span>
          </span>
          <span aria-hidden="true" className="shrink-0 text-xl transition-transform group-hover:translate-x-1">→</span>
        </Link>
      ))}
    </nav>
  );
}
