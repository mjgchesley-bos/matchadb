"use client";

import { useEffect, useState } from "react";
import { commentPhotoUrl } from "@/components/Comments";
import { MiniMap } from "@/components/MiniMap";
import { Photo } from "@/components/PhotoViewer";
import { supabase } from "@/lib/supabase";

// Members' photos of a café and of its other shops; null while they load. One request however many parts of the page ask.
const cache = new Map<string, Promise<string[]>>();
function useCafePhotos(ids: string[]): string[] | null {
  const key = ids.join(",");
  const [paths, setPaths] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    if (!cache.has(key)) {
      cache.set(key, Promise.resolve(
        supabase().from("approved_comments").select("photos").eq("target_type", "cafe").in("target_key", key.split(",")).order("created_at", { ascending: false }).limit(20)
          .then(({ data }) => ((data as { photos: string[] }[] | null) ?? []).flatMap((r) => r.photos ?? []))
      ));
    }
    cache.get(key)!.then((p) => live && setPaths(p));
    return () => { live = false; };
  }, [key]);
  return paths;
}

type Place = { ids: string[]; name: string; lat: number; lng: number };

// The strip never runs taller than about 26rem whatever the photo count (4 photos used to wrap into two tall rows and push the café name off screen).
// The picture at the top of a café page: members' photos, or, until there are any, a full-width map of the street.
export function CafeHero({ ids, name, lat, lng }: Place) {
  const paths = useCafePhotos(ids);
  if (paths === null) return <div className="h-64 w-full bg-matcha-soft sm:h-[26rem]" />;
  if (!paths.length) {
    return (
      <div className="relative">
        <MiniMap lat={lat} lng={lng} label={`Map of ${name}`} hero />
      </div>
    );
  }
  const shots = paths.map((p) => ({ src: commentPhotoUrl(p), alt: `Member photo of ${name}` }));
  const n = Math.min(paths.length, 5);
  return (
    <div className={`grid gap-2 ${n >= 5 ? "sm:grid-cols-4 sm:grid-rows-2" : n === 4 ? "sm:grid-cols-4" : n === 3 ? "sm:grid-cols-3" : n === 2 ? "sm:grid-cols-2" : ""}`}>
      {paths.slice(0, n).map((p, i) => (
        <div key={p} className={`${i === 0 && n >= 5 ? "sm:col-span-2 sm:row-span-2" : ""} ${i > 0 ? "hidden sm:block" : ""}`}>
          <Photo photos={shots} index={i} className="block w-full" imgClass={`w-full object-cover ${i === 0 && n >= 5 ? "h-64 sm:h-[26rem]" : n >= 5 ? "h-[12.75rem]" : n === 1 ? "h-64 sm:h-[26rem]" : n === 4 ? "h-64 sm:h-72" : "h-64 sm:h-80"}`} />
        </div>
      ))}
    </div>
  );
}

// The small map beside the page is only needed when photos took the top; otherwise the map is already up there.
export function CafeSideMap({ ids, name, lat, lng }: Place) {
  const paths = useCafePhotos(ids);
  return paths?.length ? <MiniMap lat={lat} lng={lng} label={`Map of ${name}`} /> : null;
}
