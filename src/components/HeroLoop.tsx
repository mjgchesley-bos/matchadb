"use client";

import { useEffect, useRef, useState } from "react";

/** Homepage photo loop. One photo every 6 seconds, each fading in slowly over the one before.
 *  Files come from scripts/hero_photos.py (public/images/hero-loop/<name>-1200.webp and -700.webp, all 4:3).
 *  The wide powder-on-slate photo is the banner under the numbers bar, so it is not in this loop.
 *  The order is hand-set so that two alike photos never follow each other (also across the wrap from last to first):
 *  dark still life, tea field, café pour, powder close-up, and so on. Keep that when adding or removing a photo.
 *  Only the first photo is in the server HTML; the next one is fetched while the current one shows, so a visitor
 *  who leaves quickly downloads one or two photos, not ten. People who ask their device for less motion see the first photo only. */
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

export function HeroLoop({ alts }: { alts: string[] }) {
  const n = HERO_LOOP.length;
  const [cur, setCur] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const ready = useRef<Set<number>>(new Set([0]));

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setMoving(true);
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setCur((c) => {
        const next = (c + 1) % n;
        if (!ready.current.has(next)) return c; // slow connection: wait for the next photo rather than fade to nothing
        setPrev(c);
        return next;
      });
    }, EVERY_MS);
    return () => window.clearInterval(id);
  }, [n]);

  const next = (cur + 1) % n;
  const shown = moving ? HERO_LOOP.map((_, i) => i).filter((i) => i === cur || i === prev || i === next) : [0];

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
            fetchPriority={i === 0 ? "high" : "low"}
            onLoad={() => ready.current.add(i)}
            className="absolute inset-0 h-full w-full object-cover transition-opacity ease-in-out"
            style={{ opacity: on ? 1 : 0, zIndex: i === cur ? 2 : i === prev ? 1 : 0, transitionDuration: i === cur && prev !== null ? "2200ms" : "0ms" }}
          />
        );
      })}
    </div>
  );
}
