"use client";

import { useEffect, useRef, useState } from "react";

/** Homepage photo loop. One photo every 6 seconds, each fading in slowly over the one before.
 *  Files come from scripts/hero_photos.py (public/images/hero-loop/<name>-1200.webp and -700.webp, all 4:3).
 *  The wide powder-on-slate photo is the banner under the numbers bar, so it is not in this loop.
 *  The order is hand-set so that two alike photos never follow each other (also across the wrap from last to first):
 *  dark still life, tea field, café pour, powder close-up, and so on. Keep that when adding or removing a photo.
 *  Each page load starts on a different photo (owner, 2026-12-04): the start is picked in the browser, never the one the
 *  last load started on (remembered in localStorage). The homepage HTML is cached and shared, so the server cannot pick; the
 *  photo is therefore not in the server HTML. The next photo is fetched while the
 *  current one shows, so a visitor who leaves quickly downloads one or two photos, not all of them.
 *  People who ask their device for less motion see the starting photo only. */
const HERO_LOOP = [
  "bowl-whisk",
  "farmhouse-terraces",
  "pour-iced-latte",
  "picking-basket",
  "sifting-powder",
  "fuji-tea-rows",
  "pour-whisks-counter",
  "open-tin",
  "scooping-gloves",
] as const;

const EVERY_MS = 6000;
const START_KEY = "mdb-hero-start";

export function HeroLoop({ alts }: { alts: string[] }) {
  const n = HERO_LOOP.length;
  const [cur, setCur] = useState<number | null>(null);
  const [prev, setPrev] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const ready = useRef<Set<number>>(new Set());

  useEffect(() => {
    let last = -1;
    try { last = Number(window.localStorage.getItem(START_KEY) ?? -1); } catch {}
    let start = Math.floor(Math.random() * n);
    if (start === last) start = (start + 1 + Math.floor(Math.random() * (n - 1))) % n;
    try { window.localStorage.setItem(START_KEY, String(start)); } catch {}
    setCur(start);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setMoving(true);
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setCur((c) => {
        if (c === null) return c;
        const next = (c + 1) % n;
        if (!ready.current.has(next)) return c; // slow connection: wait for the next photo rather than fade to nothing
        setPrev(c);
        return next;
      });
    }, EVERY_MS);
    return () => window.clearInterval(id);
  }, [n]);

  const next = cur === null ? null : (cur + 1) % n;
  const shown = cur === null ? [] : moving ? HERO_LOOP.map((_, i) => i).filter((i) => i === cur || i === prev || i === next) : [cur];

  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-paper-raised">
      {shown.map((i) => {
        const name = HERO_LOOP[i];
        const on = i === cur || i === prev;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={name}
            src={`/images/hero-loop/${name}-1200.webp`}
            srcSet={`/images/hero-loop/${name}-700.webp 700w, /images/hero-loop/${name}-1200.webp 1200w`}
            sizes="(min-width: 1024px) 45vw, 100vw"
            alt={i === cur ? alts[i] ?? "" : ""}
            aria-hidden={i === cur ? undefined : true}
            width={1200}
            height={900}
            decoding="async"
            fetchPriority={i === cur && prev === null ? "high" : "low"}
            onLoad={() => ready.current.add(i)}
            className="absolute inset-0 h-full w-full object-cover transition-opacity ease-in-out"
            style={{ opacity: on ? 1 : 0, zIndex: i === cur ? 2 : i === prev ? 1 : 0, transitionDuration: i === cur && prev !== null ? "2200ms" : "0ms" }}
          />
        );
      })}
    </div>
  );
}
