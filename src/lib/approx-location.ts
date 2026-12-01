// Roughly where a visitor is, without asking for anything: the place they last let the café map locate them (kept in this browser only),
// otherwise the main city of their device's time zone. Used to put nearby cafés first in the search box. Nothing is sent to the server.

export type LatLng = [number, number];

const KEY = "mdb-last-loc";

// Main city of the common time zones. A zone not listed falls back to the middle of its continent's name, or to nothing.
const ZONES: Record<string, LatLng> = {
  "America/New_York": [40.71, -74.0], "America/Detroit": [42.33, -83.05], "America/Toronto": [43.65, -79.38], "America/Chicago": [41.88, -87.63],
  "America/Indiana/Indianapolis": [39.77, -86.16], "America/Kentucky/Louisville": [38.25, -85.76], "America/Denver": [39.74, -104.99], "America/Phoenix": [33.45, -112.07],
  "America/Boise": [43.62, -116.2], "America/Los_Angeles": [34.05, -118.24], "America/Vancouver": [49.28, -123.12], "America/Edmonton": [53.55, -113.49],
  "America/Winnipeg": [49.9, -97.14], "America/Halifax": [44.65, -63.58], "America/Anchorage": [61.22, -149.9], "Pacific/Honolulu": [21.31, -157.86],
  "America/Mexico_City": [19.43, -99.13], "America/Sao_Paulo": [-23.55, -46.63], "America/Bogota": [4.71, -74.07], "America/Argentina/Buenos_Aires": [-34.6, -58.38],
  "Europe/London": [51.51, -0.13], "Europe/Dublin": [53.35, -6.26], "Europe/Lisbon": [38.72, -9.14], "Europe/Madrid": [40.42, -3.7], "Europe/Paris": [48.86, 2.35],
  "Europe/Brussels": [50.85, 4.35], "Europe/Amsterdam": [52.37, 4.9], "Europe/Luxembourg": [49.61, 6.13], "Europe/Berlin": [52.52, 13.4], "Europe/Zurich": [47.37, 8.54],
  "Europe/Vienna": [48.21, 16.37], "Europe/Rome": [41.9, 12.5], "Europe/Malta": [35.9, 14.51], "Europe/Copenhagen": [55.68, 12.57], "Europe/Oslo": [59.91, 10.75],
  "Europe/Stockholm": [59.33, 18.07], "Europe/Helsinki": [60.17, 24.94], "Europe/Tallinn": [59.44, 24.75], "Europe/Riga": [56.95, 24.11], "Europe/Vilnius": [54.69, 25.28],
  "Europe/Warsaw": [52.23, 21.01], "Europe/Prague": [50.08, 14.44], "Europe/Bratislava": [48.15, 17.11], "Europe/Budapest": [47.5, 19.04], "Europe/Ljubljana": [46.05, 14.51],
  "Europe/Zagreb": [45.81, 15.98], "Europe/Bucharest": [44.43, 26.1], "Europe/Sofia": [42.7, 23.32], "Europe/Athens": [37.98, 23.73], "Asia/Nicosia": [35.17, 33.36],
  "Atlantic/Reykjavik": [64.15, -21.94], "Europe/Istanbul": [41.01, 28.98], "Asia/Dubai": [25.2, 55.27], "Asia/Kolkata": [19.08, 72.88],
  "Asia/Tokyo": [35.68, 139.76], "Asia/Seoul": [37.57, 126.98], "Asia/Hong_Kong": [22.32, 114.17], "Asia/Taipei": [25.03, 121.57], "Asia/Shanghai": [31.23, 121.47],
  "Asia/Bangkok": [13.76, 100.5], "Asia/Singapore": [1.35, 103.82], "Asia/Kuala_Lumpur": [3.14, 101.69], "Asia/Jakarta": [-6.21, 106.85], "Asia/Makassar": [-8.65, 115.22],
  "Asia/Ho_Chi_Minh": [10.82, 106.63], "Asia/Saigon": [10.82, 106.63], "Asia/Manila": [14.6, 120.98], "Asia/Phnom_Penh": [11.56, 104.92], "Asia/Vientiane": [17.97, 102.63],
  "Australia/Sydney": [-33.87, 151.21], "Australia/Melbourne": [-37.81, 144.96], "Australia/Brisbane": [-27.47, 153.03], "Australia/Adelaide": [-34.93, 138.6],
  "Australia/Perth": [-31.95, 115.86], "Australia/Hobart": [-42.88, 147.33], "Australia/Darwin": [-12.46, 130.84], "Pacific/Auckland": [-36.85, 174.76],
};

/** Remember where the visitor let the map locate them (this browser only), rounded to about 1 km. */
export function rememberLocation(lat: number, lng: number) {
  try {
    localStorage.setItem(KEY, JSON.stringify([Math.round(lat * 100) / 100, Math.round(lng * 100) / 100]));
  } catch {
    /* storage unavailable: the time zone is used instead */
  }
}

export function approxLocation(): LatLng | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as LatLng | null;
    if (Array.isArray(v) && typeof v[0] === "number" && typeof v[1] === "number") return v;
  } catch {
    /* fall through */
  }
  try {
    return ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone] ?? null;
  } catch {
    return null;
  }
}

export function km(a: LatLng, b: LatLng): number {
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Matching cafés, nearest first: distance can cost at most 0.3 of a match score of about 1, so a clearly better name match still wins. */
export function nearestFirst<T extends { ll?: LatLng; s?: number }>(hits: T[], keep = 8): T[] {
  const me = approxLocation();
  if (!me) return hits.slice(0, keep);
  const v = (h: T) => (h.s ?? 0) - (h.ll ? Math.min(1, km(me, h.ll) / 1500) * 0.3 : 0.3);
  return [...hits].sort((a, b) => v(b) - v(a)).slice(0, keep);
}
