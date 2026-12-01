"use client";

import { useEffect } from "react";
import { useSb } from "@/lib/demo";

// A page that was cached before its business claimed it stays "unclaimed" at the CDN for up to a day, and nothing we send can clear that copy
// (LESSONS 2026-11-30, Pineapple Sol). So an unclaimed page asks once, in the visitor's browser, whether an owner exists by now; if one does,
// it reloads itself under a fresh address (?v=...), which the CDN has to render anew, owner content included.
export function OwnerFreshness({ kind, id }: { kind: "cafe" | "supplier"; id: string }) {
  const supabase = useSb();
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("v")) return;   // already the fresh copy: never loop
    let live = true;
    const q = kind === "cafe" ? supabase().rpc("cafe_has_owner", { p_cafe_id: id }) : supabase().rpc("supplier_has_owner", { p_slug: id });
    q.then(({ data, error }) => {
      if (!live || error || data !== true) return;
      url.searchParams.set("v", String(Math.floor(Date.now() / 60000)));
      window.location.replace(url.toString());
    });
    return () => { live = false; };
  }, [kind, id, supabase]);
  return null;
}
