// Reads an event out of a web page or a PDF's text so the owner does not retype it (café owner dashboard, "Events"). Pure functions, no network:
// the API route fetches the page or file and hands the text here. Nothing is guessed: a field is only suggested when the text says it outright,
// and the owner checks every field before saving.
export type EventSuggestion = {
  title?: string;
  starts_on?: string;      // YYYY-MM-DD
  ends_on?: string;
  time_text?: string;
  place?: string;
  description?: string;
  price_text?: string;
  images?: string[];       // pictures the page names for the event (absolute https addresses)
};

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const monthNo = (s: string) => {
  const k = s.toLowerCase().replace(/\./g, "");
  const i = MONTHS.findIndex((m) => m === k || (k.length >= 3 && m.startsWith(k.slice(0, 3)) && (k === m.slice(0, k.length) || k === "sept")));
  return i < 0 ? 0 : i + 1;
};
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null);

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#0?39;|&apos;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const clean = (s: string) => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

// Dates written out in words ("20 December 2026", "December 20, 2026", "Dec 20"), or as 2026-12-20. A missing year means the next time that day comes round.
export function findDates(text: string, today = new Date()): string[] {
  const out: string[] = [];
  const t = text.replace(/\s+/g, " ");
  const thisYear = today.getFullYear();
  const nextYear = (m: number, d: number) => { const j = iso(thisYear, m, d); return j && j >= today.toISOString().slice(0, 10) ? j : iso(thisYear + 1, m, d); };
  const mon = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
  const res: [RegExp, (m: RegExpExecArray) => string | null][] = [
    [/\b(20\d\d)-(\d\d)-(\d\d)\b/g, (m) => iso(+m[1], +m[2], +m[3])],
    [new RegExp(`\\b${mon}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*[-–]\\s*\\d{1,2}(?:st|nd|rd|th)?)?,?\\s+(20\\d\\d)\\b`, "gi"), (m) => iso(+m[3], monthNo(m[1]), +m[2])],
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*[-–]\\s*\\d{1,2}(?:st|nd|rd|th)?)?\\s+(?:of\\s+)?${mon},?\\s+(20\\d\\d)\\b`, "gi"), (m) => iso(+m[3], monthNo(m[2]), +m[1])],
    [new RegExp(`\\b${mon}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*,?\\s*20\\d\\d)`, "gi"), (m) => nextYear(monthNo(m[1]), +m[2])],
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${mon}\\b(?!,?\\s*20\\d\\d)`, "gi"), (m) => nextYear(monthNo(m[2]), +m[1])],
  ];
  for (const [re, f] of res) for (const m of t.matchAll(re)) { const d = f(m as RegExpExecArray); if (d && !out.includes(d)) out.push(d); }
  return out;
}

export function findTime(text: string): string | undefined {
  const t = text.replace(/\s+/g, " ");
  const range = /\b(\d{1,2}(?::\d{2})?\s?(?:am|pm)?)\s*(?:-|–|to|until)\s*(\d{1,2}(?::\d{2})?\s?(?:am|pm))\b/i.exec(t);
  if (range) return `${range[1].trim()} to ${range[2].trim()}`.replace(/\s+/g, " ");
  const one = /\b(?:at|from|starts?|doors?)\s+(\d{1,2}(?::\d{2})?\s?(?:am|pm))\b/i.exec(t) ?? /\b(\d{1,2}:\d{2}\s?(?:am|pm)|\d{1,2}\s?(?:am|pm))\b/i.exec(t);
  return one ? one[1].trim() : undefined;
}

const abs = (u: string, base: string) => { try { const a = new URL(u, base); return a.protocol === "https:" ? a.href : null; } catch { return null; } };

function jsonLdEvents(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    const ty = ([] as unknown[]).concat(o["@type"] ?? []).map(String);
    if (ty.some((x) => /Event$/.test(x))) out.push(o);
    if (o["@graph"]) walk(o["@graph"]);
  };
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(decode(m[1]).trim())); } catch { /* skip a block that is not valid */ }
  }
  return out;
}

const meta = (html: string, key: string) => {
  const m = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']`, "i").exec(html) ?? new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, "i").exec(html);
  return m ? clean(m[1]) : undefined;
};

export function parseEventHtml(html: string, url: string, today = new Date()): EventSuggestion {
  const out: EventSuggestion = {};
  const ev = jsonLdEvents(html)[0];
  const images: string[] = [];
  const addImg = (u: unknown) => { if (typeof u === "string") { const a = abs(u, url); if (a && !images.includes(a)) images.push(a); } };
  if (ev) {
    if (typeof ev.name === "string") out.title = clean(ev.name).slice(0, 120);
    const s = typeof ev.startDate === "string" ? ev.startDate : "", e = typeof ev.endDate === "string" ? ev.endDate : "";
    if (/^20\d\d-\d\d-\d\d/.test(s)) out.starts_on = s.slice(0, 10);
    if (/^20\d\d-\d\d-\d\d/.test(e) && e.slice(0, 10) > (out.starts_on ?? "")) out.ends_on = e.slice(0, 10);
    const tm = /T(\d\d:\d\d)/.exec(s);
    if (tm) out.time_text = tm[1];
    const loc = ev.location as Record<string, unknown> | undefined;
    if (loc && typeof loc.name === "string") out.place = clean(loc.name).slice(0, 160);
    if (typeof ev.description === "string") out.description = clean(ev.description).slice(0, 1500);
    const off = ([] as Record<string, unknown>[]).concat((ev.offers as Record<string, unknown>) ?? [])[0];
    if (off && off.price !== undefined) out.price_text = Number(off.price) === 0 ? "Free" : `${off.priceCurrency ?? ""} ${off.price}`.trim().slice(0, 80);
    ([] as unknown[]).concat(ev.image ?? []).forEach((i) => addImg(typeof i === "object" && i ? (i as Record<string, unknown>).url : i));
  }
  const body = clean(html.replace(/<(script|style|nav|footer|header)[\s\S]*?<\/\1>/gi, " "));
  out.title ||= meta(html, "og:title") ?? clean(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? "") ?? clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  if (out.title) out.title = out.title.slice(0, 120);
  out.description ||= (meta(html, "og:description") ?? meta(html, "description"))?.slice(0, 1500);
  if (!out.starts_on) {
    const ds = findDates(body.slice(0, 20000), today);
    if (ds[0]) out.starts_on = ds[0];
  }
  out.time_text ||= findTime(body.slice(0, 20000));
  addImg(meta(html, "og:image"));
  if (images.length) out.images = images.slice(0, 3);
  for (const k of Object.keys(out) as (keyof EventSuggestion)[]) if (!out[k] || (Array.isArray(out[k]) && !(out[k] as unknown[]).length)) delete out[k];
  return out;
}

// A flyer or programme saved as a PDF: the first meaningful line is the title, dates and times are found in the text.
export function parseEventText(text: string, today = new Date()): EventSuggestion {
  const out: EventSuggestion = {};
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l.length > 2);
  const t = lines.find((l) => l.length >= 4 && l.length <= 100 && !/^(page|www\.|https?:)/i.test(l));
  if (t) out.title = t;
  const ds = findDates(lines.join(" "), today);
  if (ds[0]) out.starts_on = ds[0];
  const tm = findTime(lines.join(" "));
  if (tm) out.time_text = tm;
  const body = lines.slice(t ? lines.indexOf(t) + 1 : 0).join(" ").slice(0, 900);
  if (body.length > 30) out.description = body;
  return out;
}
