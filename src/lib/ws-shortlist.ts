"use client";

import { useCallback, useSyncExternalStore } from "react";

// A buyer's shortlist of wholesale suppliers (2026-12-03): saved in this browser, shown in the tray on /wholesale, compared side by side on
// /wholesale/compare, and the list a café owner sends one quote request to. No account needed to save or compare.
export type ShortlistItem = { slug: string; name: string };
export const SHORTLIST_MAX = 20;   // also the most suppliers one quote request can go to (supabase/supplier_requests.sql)
const KEY = "mdb-ws-shortlist";
const EMPTY: ShortlistItem[] = [];

let cache: ShortlistItem[] | null = null;
const listeners = new Set<() => void>();

function read(): ShortlistItem[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    cache = Array.isArray(raw)
      ? (raw as ShortlistItem[]).filter((x) => x && typeof x.slug === "string" && /^[a-z0-9-]{2,80}$/.test(x.slug) && typeof x.name === "string").slice(0, SHORTLIST_MAX)
      : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}
function write(next: ShortlistItem[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // private browsing: the list still works until the tab closes
  }
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    cache = null;
    l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useShortlist() {
  const items = useSyncExternalStore(subscribe, read, () => EMPTY);
  const has = useCallback((slug: string) => items.some((x) => x.slug === slug), [items]);
  const toggle = useCallback((it: ShortlistItem) => {
    const cur = read();
    if (cur.some((x) => x.slug === it.slug)) return write(cur.filter((x) => x.slug !== it.slug));
    if (cur.length < SHORTLIST_MAX) write([...cur, { slug: it.slug, name: it.name }]);
  }, []);
  const remove = useCallback((slug: string) => write(read().filter((x) => x.slug !== slug)), []);
  const clear = useCallback(() => write(EMPTY), []);
  return { items, has, toggle, remove, clear, full: items.length >= SHORTLIST_MAX };
}
