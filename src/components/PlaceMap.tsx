"use client";

import { isBot } from "@/lib/isBot";
import { useEffect, useRef, useState } from "react";
import "mapbox-gl/dist/mapbox-gl.css";

// A map with the places a wholesaler lists drawn as green outlines: its base ("Where we are") or where its matcha is grown ("Where our matcha is from").
// The outlines are built by scripts/build-supplier-places.py from OpenStreetMap; a place with no outline of its own is drawn as a small circle and marked
// approximate. The map loads only when it scrolls into view, so a page that is not read to the bottom costs no map load.
export type PlaceInfo = { key: string; label: string; level: "city" | "province" | "country"; lat: number; lng: number; bbox: [number, number, number, number]; approx: boolean };

export function PlaceMap({ places, label }: { places: PlaceInfo[]; label: string }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [seen, setSeen] = useState(false);
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

  useEffect(() => {
    const el = box.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  useEffect(() => {
    const el = box.current;
    if (!seen || !el || !token || places.length === 0) return;
    let cancelled = false;
    let cleanup = () => {};
    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      if (cancelled || !box.current) return;
      if (isBot()) return;
    mapboxgl.accessToken = token;
      const map = new mapboxgl.Map({ container: el, style: "mapbox://styles/mapbox/light-v11", center: [places[0].lng, places[0].lat], zoom: 4, attributionControl: false, cooperativeGestures: true });
      map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new mapboxgl.AttributionControl({ compact: true, customAttribution: "Outlines © OpenStreetMap contributors" }), "bottom-right");
      const b = new mapboxgl.LngLatBounds();
      for (const p of places) { b.extend([p.bbox[0], p.bbox[1]]); b.extend([p.bbox[2], p.bbox[3]]); }
      // a city alone would fill the map with unlabelled streets: keep at least ~2 degrees in view so the region around it shows
      const MIN = 2;
      const sw = b.getSouthWest(), ne = b.getNorthEast();
      const midLng = (sw.lng + ne.lng) / 2, midLat = (sw.lat + ne.lat) / 2;
      if (ne.lng - sw.lng < MIN) { b.extend([midLng - MIN / 2, midLat]); b.extend([midLng + MIN / 2, midLat]); }
      if (ne.lat - sw.lat < MIN) { b.extend([midLng, midLat - MIN / 2]); b.extend([midLng, midLat + MIN / 2]); }
      map.fitBounds(b, { padding: 36, maxZoom: 8, duration: 0 });
      let drawn = false;
      const draw = async () => {
        if (drawn || cancelled) return;
        drawn = true;
        for (const p of places) {
          try {
            const gj = await (await fetch(`/region-boundaries/places/${p.key}.geojson`)).json();
            if (cancelled) return;
            map.addSource(`pl-${p.key}`, { type: "geojson", data: gj });
            map.addLayer({ id: `pl-${p.key}-fill`, type: "fill", source: `pl-${p.key}`, paint: { "fill-color": "#3f7d3a", "fill-opacity": p.approx ? 0.22 : 0.34 } });
            map.addLayer({ id: `pl-${p.key}-line`, type: "line", source: `pl-${p.key}`, paint: { "line-color": "#2b5a20", "line-width": 1.6, "line-dasharray": p.approx ? [2, 2] : [1, 0] } });
          } catch { /* a missing outline leaves just the pin */ }
        }
      };
      // never gate on isStyleLoaded(): wait for the style.load event, with a timer as a backstop
      map.on("style.load", draw);
      const timer = window.setTimeout(draw, 2500);
      // a pin on each place, so small ones stay visible when several far-apart places are shown together
      for (const p of places) {
        const dot = document.createElement("div");
        dot.setAttribute("aria-label", p.label);
        dot.style.cssText = "width:12px;height:12px;border-radius:9999px;background:#2b5a20;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);";
        const pop = new mapboxgl.Popup({ offset: 10, closeButton: false }).setText(p.label);
        new mapboxgl.Marker({ element: dot }).setLngLat([p.lng, p.lat]).setPopup(pop).addTo(map);
      }
      cleanup = () => { window.clearTimeout(timer); map.remove(); };
    })();
    return () => { cancelled = true; cleanup(); };
  }, [seen, places, token]);

  if (!token) return null;
  return <div ref={box} role="img" aria-label={label} className="h-64 w-full overflow-hidden bg-paper-raised sm:h-72" />;
}
