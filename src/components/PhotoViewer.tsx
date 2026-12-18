"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/i18n/client";
import { isVideoSrc } from "@/lib/media-kind";

// A member or owner photo opens over the page (never in a new tab): an X button, Escape or a click on the dark background closes it,
// and the arrows (or arrow keys) move through the other photos of the same set.
export type ViewerPhoto = { src: string; alt: string; caption?: string | null };

export function Photo({ photos, index = 0, imgClass, className = "block max-w-full" }: { photos: ViewerPhoto[]; index?: number; imgClass: string; className?: string }) {
  const t = useT();
  const [at, setAt] = useState<number | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const open = at !== null;
  const many = photos.length > 1;
  const close = useCallback(() => {
    setAt(null);
    opener.current?.focus();
  }, []);
  const step = useCallback((d: number) => setAt((i) => (i === null ? i : (i + d + photos.length) % photos.length)), [photos.length]);

  useEffect(() => {
    if (!open) return;
    closer.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = was;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, step]);

  const photo = photos[index];
  const shown = at === null ? null : photos[at];
  const round = "absolute flex h-11 w-11 items-center justify-center rounded-full bg-paper text-ink shadow-lg hover:bg-matcha-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper";
  return (
    <>
      <button ref={opener} type="button" onClick={() => setAt(index)} className={`${className} cursor-zoom-in`}>
        {isVideoSrc(photo.src) ? (
          <span className="relative inline-block max-w-full">
            <video src={`${photo.src}#t=0.1`} preload="metadata" muted playsInline aria-label={photo.alt} className={imgClass} />
            <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white">▶</span></span>
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- photo from storage, already shrunk
          <img src={photo.src} alt={photo.alt} loading="lazy" className={imgClass} />
        )}
      </button>
      {shown &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label={shown.alt} className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-black/85 p-4" onClick={(e) => e.target === e.currentTarget && close()}>
            {isVideoSrc(shown.src) ? (
              <video key={shown.src} src={shown.src} controls autoPlay playsInline aria-label={shown.alt} className="max-h-[85vh] max-w-full rounded-sm bg-black" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- photo from storage
              <img src={shown.src} alt={shown.alt} className="max-h-[85vh] max-w-full rounded-sm object-contain" />
            )}
            {shown.caption && <p className="mt-3 max-w-prose text-center text-sm text-white">{shown.caption}</p>}
            <button ref={closer} type="button" onClick={close} aria-label={t("c.ph.close")} className={`${round} right-3 top-3`}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            {many && (
              <>
                <button type="button" onClick={() => step(-1)} aria-label={t("c.ph.prev")} className={`${round} bottom-3 left-3 sm:bottom-auto sm:top-1/2`}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
                </button>
                <button type="button" onClick={() => step(1)} aria-label={t("c.ph.next")} className={`${round} bottom-3 right-3 sm:bottom-auto sm:top-1/2`}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
