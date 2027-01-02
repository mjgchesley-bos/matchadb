"use client";

import { isBot } from "@/lib/isBot";
import { useEffect, useRef, useState } from "react";
import "mapbox-gl/dist/mapbox-gl.css";
import type { PersonPlace } from "@/lib/matcha-people";

// The places in one Hall of Fame person's story: numbered bronze pins on a map, with the same numbers in a list beside it.
// Buttons above the map jump between the parts of the world the story touches. Loaded only when the page is opened.
type MapLike = {
  fitBounds: (b: [[number, number], [number, number]], o: object) => void;
  flyTo: (o: object) => void;
  remove: () => void;
};

function boundsOf(list: PersonPlace[]): [[number, number], [number, number]] {
  const lng = list.map((p) => p.lng);
  const lat = list.map((p) => p.lat);
  return [[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]];
}

export function PersonMap({ places, allLabel, label }: { places: PersonPlace[]; allLabel: string; label: string }) {
  const box = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLike | null>(null);
  const views = [...new Set(places.map((p) => p.view))];
  const [view, setView] = useState<string>(views[0]);
  const [picked, setPicked] = useState<number | null>(null);

  const show = (v: string) => {
    setView(v);
    setPicked(null);
    const list = v === "*" ? places : places.filter((p) => p.view === v);
    const map = mapRef.current;
    if (!map || list.length === 0) return;
    if (list.length === 1) map.flyTo({ center: [list[0].lng, list[0].lat], zoom: 6, duration: 900 });
    else map.fitBounds(boundsOf(list), { padding: 56, maxZoom: 8, duration: 900 });
  };
  const pick = (i: number) => {
    setPicked(i);
    mapRef.current?.flyTo({ center: [places[i].lng, places[i].lat], zoom: 8.5, duration: 900 });
  };

  useEffect(() => {
    const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
    const el = box.current;
    if (!el || !token || places.length === 0) return;
    let cancelled = false;
    let cleanup = () => {};
    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      if (cancelled || !box.current) return;
      if (isBot()) return;
    mapboxgl.accessToken = token;
      const first = places.filter((p) => p.view === places[0].view);
      const map = new mapboxgl.Map({ container: el, style: "mapbox://styles/mapbox/light-v11", center: [first[0].lng, first[0].lat], zoom: 5, minZoom: 1, attributionControl: true, cooperativeGestures: true });
      map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
      places.forEach((p, i) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.setAttribute("aria-label", `${i + 1}. ${p.name}`);
        dot.style.cssText = "width:30px;height:30px;border-radius:9999px;background:linear-gradient(160deg,#c9a56a,#7a5a2c);color:#fff8e6;border:2px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.4);font:700 13px system-ui,sans-serif;cursor:pointer;";
        dot.textContent = String(i + 1);
        dot.addEventListener("click", () => setPicked(i));
        const html = document.createElement("div");
        html.style.cssText = "font:14px system-ui,sans-serif;color:#222818;";
        const b = document.createElement("strong");
        b.textContent = p.name;
        const s = document.createElement("div");
        s.style.cssText = "color:#5a5f49;font-size:12px;margin-top:2px;";
        s.textContent = p.tag;
        html.append(b, s);
        const popup = new mapboxgl.Popup({ offset: 20, closeButton: false, maxWidth: "220px" }).setDOMContent(html);
        new mapboxgl.Marker({ element: dot }).setLngLat([p.lng, p.lat]).setPopup(popup).addTo(map);
      });
      if (first.length > 1) map.fitBounds(boundsOf(first), { padding: 56, maxZoom: 8, duration: 0 });
      mapRef.current = map as unknown as MapLike;
      cleanup = () => {
        mapRef.current = null;
        map.remove();
      };
    })();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [places]);

  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1 text-sm font-medium transition-colors ${on ? "border-matcha bg-matcha text-paper" : "border-line-strong bg-paper text-ink-muted hover:border-matcha hover:text-forest"}`;
  return (
    <div>
      {views.length > 1 && (
        <div className="mb-2.5 flex flex-wrap gap-2" role="group" aria-label={label}>
          {views.map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => show(v)} className={chip(view === v)}>
              {v}
            </button>
          ))}
          <button type="button" aria-pressed={view === "*"} onClick={() => show("*")} className={chip(view === "*")}>
            {allLabel}
          </button>
        </div>
      )}
      <div className="flex flex-col gap-3">
        <div ref={box} role="region" aria-label={label} className="h-64 w-full overflow-hidden rounded-sm border border-line bg-matcha-soft sm:h-80" />
        <ol className="grid gap-2 sm:grid-cols-2">
          {places.map((p, i) => (
            <li key={p.name}>
              <button
                type="button"
                onClick={() => pick(i)}
                aria-pressed={picked === i}
                className={`flex h-full w-full items-start gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors ${picked === i ? "border-matcha bg-matcha-soft" : "border-line bg-paper hover:border-matcha"}`}
              >
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(160deg,#c9a56a,#7a5a2c)] text-xs font-bold text-[#fff8e6]" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">
                    {p.name} <span className="font-mono text-[0.65rem] font-normal uppercase tracking-[0.1em] text-forest">· {p.tag}</span>
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-ink-muted">{p.text}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
