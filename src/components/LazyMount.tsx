"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// Mounts its children only when they are about to scroll into view (a screen and a half early, so a visitor never sees a gap).
// Comments and ratings read the database from the visitor's browser; mounting them for every page view, including the search-engine and
// AI crawlers that render tens of thousands of pages without ever scrolling, used up the free plan's data allowance.
// A link to a part of the section (#comments-cafe ...) mounts it at once so the browser can jump there.
export function LazyMount({ children, minHeight = 360, className }: { children: ReactNode; minHeight?: number; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (on) return;
    if (/^#(comment|comments|rate|photos|review|reviews)/i.test(window.location.hash) || typeof IntersectionObserver === "undefined") {
      setOn(true);
      return;
    }
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setOn(true); io.disconnect(); }
    }, { rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [on]);
  return <div ref={box} className={className} style={on ? undefined : { minHeight }}>{on ? children : null}</div>;
}
