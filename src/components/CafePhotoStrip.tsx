"use client";

import { useEffect, useState } from "react";
import { commentPhotoUrl } from "@/components/Comments";
import { Photo } from "@/components/PhotoViewer";
import { supabase } from "@/lib/supabase";

// The café's page leads with members' photos, like a good venue guide. The café's own shops count too. Nothing is shown when there are none.
export function CafePhotoStrip({ ids, name }: { ids: string[]; name: string }) {
  const [paths, setPaths] = useState<string[]>([]);
  const key = ids.join(",");
  useEffect(() => {
    let live = true;
    supabase().from("approved_comments").select("photos").eq("target_type", "cafe").in("target_key", key.split(",")).order("created_at", { ascending: false }).limit(20)
      .then(({ data }) => live && setPaths(((data as { photos: string[] }[] | null) ?? []).flatMap((r) => r.photos ?? [])));
    return () => { live = false; };
  }, [key]);
  if (!paths.length) return null;
  const shots = paths.map((p) => ({ src: commentPhotoUrl(p), alt: `Member photo of ${name}` }));
  const n = Math.min(paths.length, 5);
  return (
    <div className={`mt-6 grid gap-2 ${n >= 5 ? "sm:grid-cols-4 sm:grid-rows-2" : n >= 3 ? "sm:grid-cols-3" : n === 2 ? "sm:grid-cols-2" : ""}`}>
      {paths.slice(0, n).map((p, i) => (
        <div key={p} className={`${i === 0 && n >= 5 ? "sm:col-span-2 sm:row-span-2" : ""} ${i > 0 ? "hidden sm:block" : ""}`}>
          <Photo photos={shots} index={i} className="block w-full" imgClass={`w-full object-cover ${i === 0 && n >= 5 ? "h-64 sm:h-[26rem]" : n >= 5 ? "h-[12.75rem]" : "h-64 sm:h-80"}`} />
        </div>
      ))}
    </div>
  );
}
