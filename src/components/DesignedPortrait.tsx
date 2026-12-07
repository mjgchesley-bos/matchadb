"use client";

import { useEffect, useState, type ReactNode } from "react";

// Shows the flat drawing at once, then swaps in the 3D portrait when it has been taken. Browsers without WebGL keep the drawing.
export function DesignedPortrait({ code, size, children }: { code: string; size: number; children: ReactNode }) {
  const [shot, setShot] = useState<{ code: string; url: string } | null>(null);
  useEffect(() => {
    let live = true;
    import("@/lib/avatar3d-portrait")
      .then((m) => m.portrait(code))
      .then((url) => { if (live) setShot({ code, url }); })
      .catch(() => {});
    return () => { live = false; };
  }, [code]);
  if (shot?.code !== code) return <>{children}</>;
  // eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser
  return <img src={shot.url} alt="Avatar" width={size} height={size} className="shrink-0 rounded-full" style={{ width: size, height: size }} />;
}
