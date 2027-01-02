"use client";

import { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";

// A small, zoomed-in map of the neighbourhood with a green dot on the place (same style as the café finder). Pan and zoom work; scroll-zoom is off so the page still scrolls.
// `wide`: the banner at the top of a café page that has no cover photo (shorter and zoomed out a little, so the streets around it show).
export function MiniMap({ lat, lng, label, wide = false, hero = false }: { lat: number; lng: number; label: string; wide?: boolean; hero?: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  // Mapbox bills every map that starts ("map load"). Crawlers that run JavaScript and maps far below the fold were most of the bill,
  // so the map only starts once a real visitor has it on (or almost on) screen.
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current || !token) return;
    if (/bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit/i.test(navigator.userAgent) || navigator.webdriver) return;
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: "200px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [token]);
  useEffect(() => {
    if (!ref.current || !token || !near) return;
    mapboxgl.accessToken = token;
    const map = new mapboxgl.Map({ container: ref.current, style: hero ? "mapbox://styles/mapbox/streets-v12" : "mapbox://styles/mapbox/light-v11", center: [lng, lat], zoom: hero ? 15.5 : wide ? 15 : 14.2, attributionControl: false, cooperativeGestures: true });
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-right");
    // The banner map wears the site's own colours (cream land, soft green parks and water, white streets) instead of the stock grey.
    // Applied on "style.load" with a timeout backstop; never gated on isStyleLoaded() (see the Mapbox lesson).
    let tinted = false;
    const tint = () => {
      if (tinted || !wide) return;
      const layers = map.getStyle()?.layers ?? [];
      if (!layers.length) return;
      tinted = true;
      for (const l of layers) {
        try {
          if (l.type === "background") map.setPaintProperty(l.id, "background-color", "#f3eedf");
          else if (l.type === "fill" && /water/.test(l.id)) map.setPaintProperty(l.id, "fill-color", "#cfe2d2");
          else if (l.type === "fill" && /park|landuse|pitch|landcover/.test(l.id)) map.setPaintProperty(l.id, "fill-color", "#dcebd0");
          else if (l.type === "fill" && /building/.test(l.id)) map.setPaintProperty(l.id, "fill-color", "#ebe4d0");
          else if (l.type === "fill" && /land|national/.test(l.id)) map.setPaintProperty(l.id, "fill-color", "#f3eedf");
          else if (l.type === "line" && /road|street|bridge|tunnel/.test(l.id) && !/case|outline/.test(l.id)) map.setPaintProperty(l.id, "line-color", "#ffffff");
          else if (l.type === "symbol" && /label/.test(l.id)) map.setPaintProperty(l.id, "text-color", "#5f6b55");
        } catch { /* a layer that does not take the property keeps its stock colour */ }
      }
    };
    map.on("style.load", tint);
    const tintTimer = window.setTimeout(tint, 2500);
    const dot = document.createElement("div");
    dot.style.cssText = wide || hero
      ? "width:26px;height:26px;border-radius:9999px;background:#3c7a2a;border:4px solid #fff6df;box-shadow:0 0 0 2px #2b5a20,0 0 0 10px rgba(60,122,42,.18),0 3px 8px rgba(0,0,0,.3);"
      : "width:18px;height:18px;border-radius:9999px;background:#6aa84f;border:3px solid #fff6df;box-shadow:0 0 0 2px #2b5a20,0 2px 6px rgba(0,0,0,.3);";
    new mapboxgl.Marker({ element: dot }).setLngLat([lng, lat]).addTo(map);
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      window.clearTimeout(tintTimer);
      map.remove();
    };
  }, [lat, lng, token, wide, hero, near]);
  if (!token) return null;
  return <div ref={ref} role="img" aria-label={label} className={hero ? "h-64 w-full sm:h-[26rem]" : wide ? "h-44 w-full sm:h-60" : "h-56 w-full sm:h-64"} />;
}
