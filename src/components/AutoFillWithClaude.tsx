"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { DEMO_SUGGESTIONS, useDemo, useSb } from "@/lib/demo";
import { priceText } from "@/lib/business-products";
import { AMENITIES, DAYS, NETWORKS } from "@/lib/cafe-owner-page";
import { SUPPLIER_NETWORKS, SUPPLIER_TERMS } from "@/lib/supplier-owner-page";
import { FIELD_LIMITS, type Found, type Kind } from "@/lib/ai-fill";
import type { SiteMedia } from "@/lib/site-media";

// "Auto fill with Claude" at the top of the wholesaler's and the café owner's dashboard. The owner gives a website, files (PDF, picture, Word, Excel, CSV,
// text) and social profile links; /api/autofill reads them and we show what was found, line by line. Nothing is saved until the owner ticks it and
// confirms: text, hours, tags and links land in the form (still needing the usual Save), and products are added straight to the products list.
const LABELS: Record<string, string> = {
  tagline: "Tagline", bio: "Your story", matcha_info: "Our matcha", phone: "Phone", public_email: "Public email", website_url: "Website", order_url: "Order link", reservation_url: "Reservation link",
  ...Object.fromEntries(SUPPLIER_TERMS.map((t) => [t.key, t.label])),
};
const ORDER: Record<Kind, string[]> = {
  supplier: ["tagline", "bio", ...SUPPLIER_TERMS.map((t) => t.key as string), "phone", "public_email", "website_url", "order_url", "links"],
  cafe: ["tagline", "bio", "matcha_info", "hours", "amenities", "phone", "public_email", "website_url", "order_url", "reservation_url", "links"],
};
const MB = 1024 * 1024;
const input = "min-w-0 rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink focus:border-matcha focus:outline-none";
const netLabel = (kind: Kind, k: string) => (kind === "cafe" ? NETWORKS : SUPPLIER_NETWORKS).find((n) => n.key === k)?.label ?? k;
const hoursLine = (h: Record<string, string>) => DAYS.filter(([d]) => h[d]).map(([d, name]) => `${name.slice(0, 3)} ${h[d]}`).join(" · ");

export type FillPatch = Record<string, unknown>;

export function AutoFillWithClaude({ kind, id, current, productsLabel, photoRoom, onApply, onProductsAdded, onMediaAdded }: {
  kind: Kind;
  id: string;
  current: Record<string, unknown>;
  productsLabel: string;
  photoRoom: number;   // how many more gallery photos or videos fit (16 in all)
  onApply: (patch: FillPatch) => void;
  onProductsAdded: () => void;
  onMediaAdded: () => void;
}) {
  const supabase = useSb();
  const demo = useDemo();
  const { user } = useAuth();
  const [website, setWebsite] = useState("");
  const [social, setSocial] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [found, setFound] = useState<Found | null>(null);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const [pickP, setPickP] = useState<boolean[]>([]);
  const [media, setMedia] = useState<SiteMedia[]>([]);
  const [pickM, setPickM] = useState<Record<string, boolean>>({});
  const [roleM, setRoleM] = useState<Record<string, "gallery" | "cover" | "logo">>({});
  const [mine, setMine] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const hasNow = (k: string): boolean => {
    const v = current[k];
    if (Array.isArray(v)) return v.length > 0;
    if (v && typeof v === "object") return Object.keys(v).length > 0;
    return typeof v === "string" && v.trim().length > 0;
  };

  const read = async () => {
    setMsg(null);
    setNotes([]);
    const size = files.reduce((n, f) => n + f.size, 0);
    if (size > 4 * MB) return setMsg("Those files are over 4 MB together. Please choose fewer or smaller ones.");
    if (!website.trim() && !social.trim() && !files.length) return setMsg("Add a website, a file or a social link first.");
    setBusy(true);
    try {
      if (demo) {   // the demo tour shows a sample result instead of calling the reader
        setNotes(["This is a sample. A real account reads your own website, files and links."]);
        const f = (kind === "cafe" ? DEMO_SUGGESTIONS : { tagline: "Single-origin Japanese matcha for cafés and brands", minimum_order: "1 kg per grade; 5 kg per order", samples: "Paid 30 g tasting kits", links: { instagram: "https://instagram.com/demomatchamill" } }) as Found;
        setFound(f);
        setPick(Object.fromEntries(ORDER[kind].filter((k) => f[k as keyof Found]).map((k) => [k, k === "links" || k === "amenities" ? true : !hasNow(k)])));
        setPickP([]);
        setMedia([]);
        return;
      }
      const { data } = await supabase().auth.getSession();
      const fd = new FormData();
      fd.set("kind", kind);
      fd.set("id", id);
      fd.set("website", website.trim());
      fd.set("social", social);
      for (const f of files) fd.append("file", f);
      const r = await fetch("/api/autofill", { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token}` }, body: fd });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; found?: Found; error?: string; notes?: string[]; media?: SiteMedia[] };
      setNotes(j.notes ?? []);
      if (!j.ok || !j.found) { setFound(null); setMedia([]); return setMsg(j.error ?? "We couldn't read that. You can type the details in below."); }
      const f = j.found;
      const m = j.media ?? [];
      setMedia(m);
      setPickM({});
      setMine(false);
      const firstLogo = m.find((x) => x.hint === "logo" && x.kind === "image")?.url;
      setRoleM(Object.fromEntries(m.map((x) => [x.url, x.url === firstLogo && !hasNow("logo_path") ? "logo" : "gallery"])));
      setFound(f);
      // ticked by default when yours is empty; when you already have something there it starts unticked so nothing is replaced by accident
      // (links and tags only add to what you have, so they are always ticked)
      setPick(Object.fromEntries(ORDER[kind].filter((k) => f[k as keyof Found]).map((k) => [k, k === "links" || k === "amenities" ? true : !hasNow(k)])));
      setPickP((f.products ?? []).map(() => true));
    } catch { setMsg("Something went wrong reading that. Please try again."); }
    finally { setBusy(false); }
  };

  const apply = async () => {
    if (!found || (!user && !demo)) return;
    setBusy(true);
    setMsg(null);
    const patch: FillPatch = {};
    for (const k of ORDER[kind]) {
      if (!pick[k] || !found[k as keyof Found]) continue;
      if (k === "links") patch.links = { ...(found.links ?? {}), ...((current.links as Record<string, string>) ?? {}) };   // yours win on a clash
      else if (k === "hours") patch.hours = { ...((current.hours as Record<string, string>) ?? {}), ...(found.hours ?? {}) };
      else if (k === "amenities") patch.amenities = [...new Set([...((current.amenities as string[]) ?? []), ...(found.amenities ?? [])])].slice(0, 16);
      else patch[k] = found[k as keyof Found];
    }
    const chosen = (found.products ?? []).filter((_, i) => pickP[i]);
    let added = 0;
    for (const p of chosen) {
      const { error } = await supabase().from("business_products").insert({
        user_id: user!.id, name: p.name, description: p.description ?? "", url: null, price_amount: p.amount ?? null, currency: p.amount ? p.currency ?? "USD" : null,
        size_grams: p.grams ?? null, price: p.amount ? priceText(p.amount, p.currency ?? "USD", p.grams ?? null) : "", photo_path: null, b2c: false, brand: null, link_name: null,
        grade: p.grade ?? null, cultivar: p.cultivar ?? null, region: p.region ?? null,
      });
      if (error) break;
      added++;
    }
    let savedMedia = 0;
    let failedMedia = 0;
    const chosenM = media.filter((m) => pickM[m.url]);
    if (chosenM.length && mine) {
      const { data } = await supabase().auth.getSession();
      for (let i = 0; i < chosenM.length; i += 3) {
        try {
          const r = await fetch("/api/autofill/media", {
            method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ kind, id, confirm: true, items: chosenM.slice(i, i + 3).map((m) => ({ url: m.url, kind: m.kind, role: m.kind === "image" ? roleM[m.url] ?? "gallery" : "gallery" })) }),
          });
          const j = (await r.json()) as { saved?: { role: string; path: string }[]; failed?: string[] };
          for (const sv of j.saved ?? []) { savedMedia++; if (sv.role === "cover") patch.cover_path = sv.path; if (sv.role === "logo") patch.logo_path = sv.path; }
          failedMedia += (j.failed ?? []).length;
        } catch { failedMedia += Math.min(3, chosenM.length - i); }
      }
      if (savedMedia) onMediaAdded();
    }
    const n = Object.keys(patch).filter((k) => k !== "cover_path" && k !== "logo_path").length;
    if (added) onProductsAdded();
    setBusy(false);
    setFound(null);
    setMedia([]);
    setMsg(`${n ? `${n} item${n === 1 ? "" : "s"} filled in below (press Save to publish them). ` : ""}${chosenM.length && mine ? `${savedMedia} photo${savedMedia === 1 ? "" : "s"} and videos saved${failedMedia ? `, ${failedMedia} couldn't be copied (the site may not allow it, or your gallery is full)` : ""}. ` : ""}${chosen.length ? `${added} of ${chosen.length} product${chosen.length === 1 ? "" : "s"} added to ${productsLabel}.` : ""}`.trim() || "Nothing was selected.");
  };

  const keys = found ? ORDER[kind].filter((k) => found[k as keyof Found]) : [];
  const prods = found?.products ?? [];
  const nMedia = media.filter((m) => pickM[m.url]).length;
  const nothing = !Object.values(pick).some(Boolean) && !pickP.some(Boolean) && !nMedia;
  const show = (k: string): string => {
    if (!found) return "";
    if (k === "links") return Object.entries(found.links ?? {}).map(([n, u]) => `${netLabel(kind, n)}: ${u}`).join("\n");
    if (k === "hours") return hoursLine(found.hours ?? {});
    if (k === "amenities") return (found.amenities ?? []).filter((a) => (AMENITIES as readonly string[]).includes(a)).join(", ");
    const v = String(found[k as keyof Found] ?? "");
    return v.length > 400 ? `${v.slice(0, 400)}…` : v;
  };
  return (
    <section className="rounded-[10px] border border-line-strong bg-white p-5" aria-labelledby={`af-h-${kind}`}>
      <h2 id={`af-h-${kind}`} className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Auto fill with Claude</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-ink-muted">Your website
          <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://yourbusiness.com" className={`${input} mt-1 w-full`} />
          <span className="mt-1 block text-xs text-ink-faint">We read its home page and a few pages like About, Menu, Wholesale and Contact.</span>
        </label>
        <label className="block text-sm text-ink-muted">Your social profiles (one per line)
          <textarea rows={3} value={social} onChange={(e) => setSocial(e.target.value)} placeholder={"https://instagram.com/yourbusiness\nhttps://facebook.com/yourbusiness"} className={`${input} mt-1 w-full`} />
          <span className="mt-1 block text-xs text-ink-faint">Added to your links. Social sites don&apos;t let us read their pages, so these are filled in, not read.</span>
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="inline-block cursor-pointer rounded-full border border-line-strong bg-paper px-4 py-2 text-sm text-ink hover:bg-paper-raised">
          {files.length ? `${files.length} file${files.length === 1 ? "" : "s"} chosen` : "Upload"}
          <input ref={fileRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.docx,.xlsx,.csv,.txt,.md,.html,.htm,application/pdf,image/*" className="sr-only" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))} />
        </label>
        {files.length > 0 && <button type="button" onClick={() => { setFiles([]); if (fileRef.current) fileRef.current.value = ""; }} className="text-sm text-ink-muted underline hover:text-ink">Clear files</button>}
        <span className="text-xs text-ink-faint">{kind === "cafe" ? "Menu, price list, flyers, certifications, press kit, a photo of your menu" : "Catalogue, price list, spec sheets, certifications, brochure, product sheets"} (up to 5 files, 4 MB together)</span>
        <button type="button" disabled={busy} onClick={() => void read()} className="ml-auto rounded-full bg-matcha px-6 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-60">{busy ? "Reading…" : "Auto fill"}</button>
      </div>
      {files.length > 0 && <p className="mt-2 text-xs text-ink-faint">{files.map((f) => f.name).join(", ")}</p>}
      {msg && <p role="status" className="mt-3 text-sm text-forest">{msg}</p>}
      {notes.length > 0 && <ul className="mt-2 space-y-0.5 text-xs text-ink-muted">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      {found && (
        <div className="mt-4 rounded-sm border border-line bg-paper p-4">
          <p className="text-sm font-medium text-ink">Here&apos;s what we found. Tick what you want to use.</p>
          {keys.length > 0 && (
            <ul className="mt-3 space-y-3">
              {keys.map((k) => {
                const v = show(k);
                if (!v) return null;
                const has = hasNow(k) && k !== "links" && k !== "amenities";
                return (
                  <li key={k} className="text-sm">
                    <label className="flex items-start gap-3">
                      <input type="checkbox" checked={!!pick[k]} onChange={(e) => setPick({ ...pick, [k]: e.target.checked })} className="mt-1 h-4 w-4 accent-matcha" />
                      <span className="min-w-0">
                        <span className="font-medium text-ink">{k === "links" ? "Links" : k === "hours" ? "Opening hours" : k === "amenities" ? "What you offer" : LABELS[k] ?? k}</span>
                        {has && <span className="ml-2 text-xs text-ink-faint">(replaces what you have now)</span>}
                        {(k === "links" || k === "amenities") && <span className="ml-2 text-xs text-ink-faint">(added to what you have)</span>}
                        <span className="block whitespace-pre-line break-words text-ink-muted">{v}</span>
                        {FIELD_LIMITS[k] && String(found[k as keyof Found]).length >= FIELD_LIMITS[k] - 1 && <span className="block text-xs text-ink-faint">Shortened to fit the limit.</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {prods.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-medium text-ink">{kind === "cafe" ? "Things you sell to take home" : "Products"} ({prods.length})</p>
              <ul className="mt-2 divide-y divide-line">
                {prods.map((p, i) => (
                  <li key={i} className="py-2 text-sm">
                    <label className="flex items-start gap-3">
                      <input type="checkbox" checked={!!pickP[i]} onChange={(e) => setPickP(pickP.map((x, j) => (j === i ? e.target.checked : x)))} className="mt-1 h-4 w-4 accent-matcha" />
                      <span className="min-w-0">
                        <span className="font-medium text-ink">{p.name}</span>
                        {p.amount ? <span className="ml-2 text-ink-muted">{priceText(p.amount, p.currency ?? "USD", p.grams ?? null)}</span> : p.grams ? <span className="ml-2 text-ink-muted">{p.grams} g</span> : null}
                        {(p.grade || p.region || p.cultivar) && <span className="block text-xs text-ink-faint">{[p.grade, p.cultivar, p.region].filter(Boolean).join(" · ")}</span>}
                        {p.description && <span className="block text-ink-muted">{p.description}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-ink-faint">Products already in your list stay; these are added alongside them. Check for doubles afterwards.</p>
            </div>
          )}
          {media.length > 0 && (
            <div className="mt-4">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm font-medium text-ink">Photos and videos from your website ({media.length})</p>
                <button type="button" onClick={() => setPickM(Object.fromEntries(media.map((m) => [m.url, true])))} className="rounded-full border border-line-strong bg-paper px-3 py-1 text-xs text-ink hover:bg-matcha-soft">Select all</button>
                <button type="button" onClick={() => setPickM({})} className="text-xs text-ink-muted underline hover:text-ink">Select none</button>
                <span className="text-xs text-ink-faint">{nMedia} selected. Your gallery has room for {photoRoom} more.</span>
              </div>
              <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {media.map((m) => (
                  <li key={m.url} className={`overflow-hidden rounded-sm border-2 ${pickM[m.url] ? "border-matcha" : "border-line"}`}>
                    <label className="relative block cursor-pointer">
                      {m.kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element -- suggestion preview from the owner's own site
                        <img src={m.url} alt={m.alt ?? ""} loading="lazy" referrerPolicy="no-referrer" className="h-28 w-full bg-paper-raised object-cover" />
                      ) : (
                        <span className="relative block">
                          <video src={m.url} preload="metadata" muted playsInline className="h-28 w-full bg-ink object-cover" />
                          <span className="absolute inset-0 flex items-center justify-center text-2xl text-paper drop-shadow">&#9654;</span>
                        </span>
                      )}
                      <input type="checkbox" checked={!!pickM[m.url]} onChange={(e) => setPickM({ ...pickM, [m.url]: e.target.checked })} aria-label={m.kind === "video" ? "Use this video" : "Use this photo"} className="absolute left-2 top-2 h-5 w-5 accent-matcha" />
                    </label>
                    {m.kind === "image" ? (
                      <select value={roleM[m.url] ?? "gallery"} onChange={(e) => setRoleM({ ...roleM, [m.url]: e.target.value as "gallery" | "cover" | "logo" })} aria-label="Use as" className="w-full border-t border-line bg-paper px-2 py-1 text-xs text-ink">
                        <option value="gallery">In my gallery</option>
                        <option value="cover">As my cover photo</option>
                        <option value="logo">As my logo</option>
                      </select>
                    ) : <p className="border-t border-line px-2 py-1 text-xs text-ink-muted">Video, in my gallery</p>}
                  </li>
                ))}
              </ul>
              <label className="mt-3 flex items-start gap-3 text-sm text-ink">
                <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="mt-1 h-4 w-4 accent-matcha" />
                <span>These are my own photos and videos, or I have the right to use them.</span>
              </label>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy || nothing || (nMedia > 0 && !mine)} onClick={() => void apply()} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">Use the ticked items</button>
            <button type="button" onClick={() => setFound(null)} className="text-sm text-ink-muted underline hover:text-ink">Discard</button>
          </div>
        </div>
      )}
    </section>
  );
}
