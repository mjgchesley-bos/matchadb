"use client";

import { isBot } from "@/lib/isBot";
import { useEffect, useRef, useState, type ReactNode } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { commentPhotoUrl } from "@/components/Comments";
import { Photo } from "@/components/PhotoViewer";
import { supabase } from "@/lib/supabase";

// The picture that leads a city page and a product page (café pages: CafePhotoStrip).

// Members' photos for a set of pages, newest first; null while they load. Asked for in chunks so a big city's address stays short.
function useMemberPhotos(type: "cafe" | "product", ids: string[]): { path: string; key: string }[] | null {
  const joined = ids.join(",");
  const [shots, setShots] = useState<{ path: string; key: string }[] | null>(null);
  useEffect(() => {
    let live = true;
    const all = joined.split(",");
    const chunks = Array.from({ length: Math.ceil(all.length / 200) }, (_, i) => all.slice(i * 200, i * 200 + 200));
    Promise.all(chunks.map((c) => supabase().from("approved_comments").select("target_key, photos, created_at").eq("target_type", type).in("target_key", c).order("created_at", { ascending: false }).limit(20)))
      .then((res) => {
        if (!live) return;
        const rows = res.flatMap((r) => (r.data as { target_key: string; photos: string[]; created_at: string }[] | null) ?? []);
        rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
        setShots(rows.flatMap((r) => (r.photos ?? []).map((path) => ({ path, key: r.target_key }))));
      });
    return () => { live = false; };
  }, [type, joined]);
  return shots;
}

const writeBox = (type: "cafe" | "product") => {
  const box = document.getElementById(`comment-${type}`);
  box?.scrollIntoView({ behavior: "smooth", block: "center" });
  box?.focus({ preventScroll: true });
};

type Spot = { id: string; name: string; lat: number; lng: number };

// Every café of a town on one full-colour map. The view fits the middle nine tenths, so one far suburb does not shrink the rest.
function TownMap({ spots, label }: { spots: Spot[]; label: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  useEffect(() => {
    if (!ref.current || !token || !spots.length) return;
    if (isBot()) return;
    mapboxgl.accessToken = token;
    const pick = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.round((xs.length - 1) * q)];
    const lats = spots.map((s) => s.lat), lngs = spots.map((s) => s.lng);
    const map = new mapboxgl.Map({
      container: ref.current, style: "mapbox://styles/mapbox/streets-v12", attributionControl: false, cooperativeGestures: true,
      bounds: [[pick(lngs, 0.05), pick(lats, 0.05)], [pick(lngs, 0.95), pick(lats, 0.95)]], fitBoundsOptions: { padding: 48, maxZoom: 14 },
    });
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-right");
    for (const s of spots) {
      const dot = document.createElement("div");
      dot.style.cssText = "width:14px;height:14px;border-radius:9999px;background:#3c7a2a;border:3px solid #fff6df;box-shadow:0 0 0 1.5px #2b5a20,0 1px 4px rgba(0,0,0,.35);cursor:pointer;";
      new mapboxgl.Marker({ element: dot }).setLngLat([s.lng, s.lat]).setPopup(new mapboxgl.Popup({ offset: 12, closeButton: false }).setText(s.name)).addTo(map);
    }
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(ref.current);
    return () => { ro.disconnect(); map.remove(); };
  }, [spots, token]);
  if (!token) return null;
  return <div ref={ref} role="img" aria-label={label} className="h-64 w-full sm:h-[26rem]" />;
}

// A town: its members' photos when there are enough to fill the row, else the map.
export function CityLead({ spots, label }: { spots: Spot[]; label: string }) {
  const shots = useMemberPhotos("cafe", spots.map((s) => s.id));
  if (shots === null) return <div className="h-64 w-full bg-matcha-soft sm:h-[26rem]" />;
  if (shots.length < 5) return <TownMap spots={spots} label={label} />;
  const names = new Map(spots.map((s) => [s.id, s.name]));
  const view = shots.map((x) => ({ src: commentPhotoUrl(x.path), alt: `Member photo at ${names.get(x.key) ?? label}` }));
  return (
    <div className="grid gap-2 sm:grid-cols-4 sm:grid-rows-2">
      {shots.slice(0, 5).map((x, i) => (
        <div key={x.path} className={i === 0 ? "sm:col-span-2 sm:row-span-2" : "hidden sm:block"}>
          <Photo photos={view} index={i} className="block w-full" imgClass={`w-full object-cover ${i === 0 ? "h-64 sm:h-[26rem]" : "h-[12.75rem]"}`} />
        </div>
      ))}
    </div>
  );
}

// A product's header. With a photo (the seller's, else a member's) the picture leads in its own column; without one the brand's
// logo sits straight on the page above the name, with no empty box around it. Never a made-up or borrowed picture.
export function ProductHeader({ id, name, ownerPhoto, logo, art, children }: { id: string; name: string; ownerPhoto?: string | null; logo?: ReactNode; art?: ReactNode; children: ReactNode }) {
  const shots = useMemberPhotos("product", [id]);
  const view = [...(ownerPhoto ? [{ src: ownerPhoto, alt: name }] : []), ...(shots ?? []).map((x) => ({ src: commentPhotoUrl(x.path), alt: `Member photo of ${name}` }))];
  const addFirst = !ownerPhoto && shots?.length === 0;
  const addButton = addFirst && (
    <button type="button" onClick={() => writeBox("product")} className="border border-line-strong bg-paper-raised px-4 py-2 text-sm font-medium text-forest hover:bg-matcha-soft">
      + Add the first photo
    </button>
  );
  // No photo, but a drawn package: the words on the left, the drawing on the right (under them on a phone).
  if (!view.length && art) {
    return (
      <header className="mt-6 grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_28rem] lg:gap-12">
        <div className="min-w-0">
          <div className="mb-6 flex min-h-16 flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
            {logo ?? <span />}
            {addButton}
          </div>
          {children}
        </div>
        <div className="mx-auto w-full max-w-md lg:max-w-none">{art}</div>
      </header>
    );
  }
  return (
    <header className={`mt-6 ${view.length ? "grid grid-cols-1 items-start gap-8 sm:grid-cols-[16rem_minmax(0,1fr)] lg:grid-cols-[24rem_minmax(0,1fr)] lg:gap-12" : ""}`}>
      {view.length ? (
        <div>
          <Photo photos={view} index={0} className="block w-full" imgClass="aspect-square w-full border border-line object-cover" />
          {view.length > 1 && (
            <div className="mt-2 grid grid-cols-4 gap-2">
              {view.slice(1, 5).map((v, i) => <Photo key={v.src} photos={view} index={i + 1} className="block w-full" imgClass="aspect-square w-full object-cover" />)}
            </div>
          )}
        </div>
      ) : (
        <div className="mb-6 flex min-h-16 flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
          {logo ?? <span />}
          {addFirst && (
            <button type="button" onClick={() => writeBox("product")} className="border border-line-strong bg-paper-raised px-4 py-2 text-sm font-medium text-forest hover:bg-matcha-soft">
              + Add the first photo
            </button>
          )}
        </div>
      )}
      <div className="min-w-0">{children}</div>
    </header>
  );
}
