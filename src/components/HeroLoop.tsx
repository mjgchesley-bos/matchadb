"use client";

import { useEffect, useRef, useState } from "react";
import { HOME_PHOTOS, photoFocus, photoSet, photoSrc } from "@/lib/photos";

/** Homepage photo loop: the ten strongest pictures (HOME_PHOTOS), one every 6 seconds, each fading in over the one before.
 *  Every visit gets a fresh random order, never starting on the photo the last visit started on (remembered in localStorage).
 *  The order is picked in the browser because the homepage HTML is cached and shared; the photo is therefore not in the server
 *  HTML. The next photo is fetched while the current one shows, so a visitor who leaves quickly downloads one or two.
 *  People who ask their device for less motion see the starting photo only. */
const EVERY_MS = 6000;
const START_KEY = "mdb-hero-start";

export function HeroLoop({ alts }: { alts: string[] }) {
  const n = HOME_PHOTOS.length;
  const [order, setOrder] = useState<number[]>([]);
  const [cur, setCur] = useState<number | null>(null);
  const [prev, setPrev] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const ready = useRef<Set<number>>(new Set());

  useEffect(() => {
    let last = -1;
    try { last = Number(window.localStorage.getItem(START_KEY) ?? -1); } catch {}
    const mixed = HOME_PHOTOS.map((_, i) => i);
    for (let i = mixed.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [mixed[i], mixed[j]] = [mixed[j], mixed[i]]; }
    if (mixed[0] === last) mixed.push(mixed.shift()!);
    try { window.localStorage.setItem(START_KEY, String(mixed[0])); } catch {}
    setOrder(mixed);
    setCur(0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setMoving(true);
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setCur((c) => {
        if (c === null) return c;
        const next = (c + 1) % n;
        if (!ready.current.has(mixed[next])) return c; // slow connection: wait for the next photo rather than fade to nothing
        setPrev(c);
        return next;
      });
    }, EVERY_MS);
    return () => window.clearInterval(id);
  }, [n]);

  const next = cur === null ? null : (cur + 1) % n;
  const shown = cur === null ? [] : moving ? HOME_PHOTOS.map((_, i) => i).filter((i) => i === cur || i === prev || i === next) : [cur];

  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-paper-raised">
      {shown.map((i) => {
        const photo = order[i];
        const name = HOME_PHOTOS[photo];
        const on = i === cur || i === prev;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={name}
            src={photoSrc(name)}
            srcSet={photoSet(name)}
            sizes="(min-width: 1024px) 45vw, 100vw"
            alt={i === cur ? alts[photo] ?? "" : ""}
            aria-hidden={i === cur ? undefined : true}
            width={1200}
            height={900}
            decoding="async"
            fetchPriority={i === cur && prev === null ? "high" : "low"}
            onLoad={() => ready.current.add(photo)}
            className="absolute inset-0 h-full w-full object-cover transition-opacity ease-in-out"
            style={{ objectPosition: photoFocus(name), opacity: on ? 1 : 0, zIndex: i === cur ? 2 : i === prev ? 1 : 0, transitionDuration: i === cur && prev !== null ? "2200ms" : "0ms" }}
          />
        );
      })}
    </div>
  );
}
