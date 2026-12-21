"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BusyNotice } from "@/components/BusyNotice";
import { CafeEventsCard } from "@/components/CafeEventsCard";
import { useSb } from "@/lib/demo";
import { OK_IMAGE, shrinkImage } from "@/lib/image-upload";
import { EVENT_COLS, isOver, type CafeEvent, type EventMedia } from "@/lib/cafe-events";

// The owner's "Events" tool in the café dashboard (supabase/cafe_events.sql). An event is only on the café's page because the owner made it here.
// It can be filled in from a link or a PDF (read by /api/cafes/event-read; the owner checks every field) and carries pictures, short videos and flyers.
const input = "mt-1 w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-ink";
const lbl = "block text-sm text-ink-muted";
const MB = 1024 * 1024;
type Draft = { id?: string; title: string; starts_on: string; ends_on: string; time_text: string; place: string; price_text: string; description: string; url: string; source_url: string | null; media: EventMedia[] };
const BLANK: Draft = { title: "", starts_on: "", ends_on: "", time_text: "", place: "", price_text: "", description: "", url: "", source_url: null, media: [] };
const toDraft = (e: CafeEvent): Draft => ({ id: e.id, title: e.title, starts_on: e.starts_on, ends_on: e.ends_on ?? "", time_text: e.time_text ?? "", place: e.place ?? "", price_text: e.price_text ?? "", description: e.description ?? "", url: e.url ?? "", source_url: e.source_url, media: e.media });
const orNull = (s: string) => (s.trim() ? s.trim() : null);

export function CafeEventsManager({ cafeId }: { cafeId: string }) {
  const supabase = useSb();
  const [events, setEvents] = useState<CafeEvent[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data } = await supabase().from("cafe_events").select(EVENT_COLS).eq("cafe_id", cafeId).order("starts_on");
    setEvents((data as CafeEvent[]) ?? []);
  }, [cafeId, supabase]);
  useEffect(() => { void load(); }, [load]);

  const token = async () => (await supabase().auth.getSession()).data.session?.access_token ?? null;
  const revalidate = async () => {
    const t = await token();
    if (t) await fetch("/api/revalidate-cafe", { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: JSON.stringify({ cafeId }) }).catch(() => {});
  };
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  // Read a link or an uploaded PDF and fill the form with what it says. Fields the owner already typed are kept.
  const read = async (what: { url: string } | { path: string }) => {
    setBusy(true); setMsg(null);
    try {
      const t = await token();
      const r = await fetch("/api/cafes/event-read", { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: JSON.stringify({ cafeId, ...what }) });
      const j = (await r.json()) as { ok: boolean; error?: string; source?: string; found?: Record<string, unknown> };
      if (!j.ok || !j.found) { setMsg(j.error ?? "We couldn't read that."); return; }
      const f = j.found as Partial<Draft> & { images?: string[] };
      setDraft((d) => {
        const cur = d ?? BLANK;
        const pick = (a: string, b?: string) => (a.trim() ? a : b ?? "");
        return { ...cur, title: pick(cur.title, f.title), starts_on: pick(cur.starts_on, f.starts_on), ends_on: pick(cur.ends_on, f.ends_on), time_text: pick(cur.time_text, f.time_text), place: pick(cur.place, f.place), price_text: pick(cur.price_text, f.price_text), description: pick(cur.description, f.description),
          url: "url" in what ? pick(cur.url, what.url) : cur.url, source_url: "url" in what ? what.url : cur.source_url };
      });
      setMsg(`Filled in from ${j.source}. Please check every field, especially the date, before you save.`);
    } catch { setMsg("We couldn't read that. You can type the details instead."); }
    finally { setBusy(false); }
  };

  const putFile = async (file: File): Promise<EventMedia | null> => {
    const isImg = OK_IMAGE.test(file.type), isVid = /^video\/(mp4|webm|quicktime)$/.test(file.type), isPdf = file.type === "application/pdf";
    if (!isImg && !isVid && !isPdf) { setMsg("Use a JPEG, PNG or WebP picture, an MP4 or WebM video, or a PDF."); return null; }
    if ((isVid && file.size > 50 * MB) || (isPdf && file.size > 8 * MB)) { setMsg(isVid ? "That video is over 50 MB. Trim it or export it smaller." : "That PDF is over 8 MB."); return null; }
    const body: Blob = isImg ? await shrinkImage(file, 1800) : file;
    const ext = isImg ? "jpg" : isPdf ? "pdf" : file.type === "video/webm" ? "webm" : file.type === "video/quicktime" ? "mov" : "mp4";
    const path = `${cafeId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase().storage.from("cafe-event-media").upload(path, body, { contentType: isImg ? "image/jpeg" : file.type, upsert: false });
    if (error) { setMsg("The upload didn't go through. Try a smaller file."); return null; }
    return { path, kind: isImg ? "image" : isPdf ? "pdf" : "video" };
  };
  const addFiles = async (list: FileList | null) => {
    if (!list || !draft) return;
    setBusy(true); setMsg(null);
    let media = draft.media;
    for (const f of [...list].slice(0, 8 - media.length)) { const m = await putFile(f); if (m) media = [...media, m]; }
    set("media", media);
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
  };
  // A PDF flyer: attach it and read it in one step.
  const readPdf = async (list: FileList | null) => {
    const f = list?.[0];
    if (!f || !draft) return;
    setBusy(true); setMsg(null);
    const m = await putFile(f);
    if (m && m.kind === "pdf") { setDraft((d) => (d ? { ...d, media: [...d.media, m] } : d)); await read({ path: m.path }); } else setBusy(false);
    if (pdfRef.current) pdfRef.current.value = "";
  };
  const dropMedia = async (m: EventMedia) => {
    set("media", (draft?.media ?? []).filter((x) => x.path !== m.path));
    if (!draft?.id) await supabase().storage.from("cafe-event-media").remove([m.path]).catch(() => {});   // saved events keep the file until they are saved without it
  };

  const save = async () => {
    if (!draft) return;
    if (draft.title.trim().length < 3) { setMsg("Give the event a name."); return; }
    if (!/^20\d\d-\d\d-\d\d$/.test(draft.starts_on)) { setMsg("Choose the date it starts."); return; }
    if (draft.ends_on && draft.ends_on < draft.starts_on) { setMsg("The last day can't be before the first day."); return; }
    for (const u of [draft.url, draft.source_url ?? ""]) if (u.trim() && !/^https:\/\/\S+$/.test(u.trim())) { setMsg("Links must start with https://"); return; }
    setBusy(true); setMsg(null);
    const row = { cafe_id: cafeId, title: draft.title.trim(), starts_on: draft.starts_on, ends_on: orNull(draft.ends_on), time_text: orNull(draft.time_text), place: orNull(draft.place), price_text: orNull(draft.price_text),
      description: orNull(draft.description), url: orNull(draft.url), source_url: draft.source_url, media: draft.media };
    const { error } = draft.id ? await supabase().from("cafe_events").update(row).eq("id", draft.id) : await supabase().from("cafe_events").insert(row);
    setBusy(false);
    if (error) { setMsg(/limit/.test(error.message) ? "You can have up to 20 events. Remove an old one first." : "That didn't save. Check the fields and try again."); return; }
    setDraft(null); setLink("");
    await load(); await revalidate();
    setMsg("Saved. Your page shows it within about 5 minutes.");
  };
  const remove = async (e: CafeEvent) => {
    if (!window.confirm(`Remove "${e.title}" from your page?`)) return;
    await supabase().from("cafe_events").delete().eq("id", e.id);
    if (e.media.length) await supabase().storage.from("cafe-event-media").remove(e.media.map((m) => m.path)).catch(() => {});
    await load(); await revalidate();
  };

  const upcoming = events.filter((e) => !isOver(e));
  const past = events.filter((e) => isOver(e));
  return (
    <section aria-labelledby="ev-h" className="rounded-md border-2 border-line bg-paper-raised p-4">
      <BusyNotice show={busy} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ev-h" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Events</h2>
        {!draft && <button type="button" onClick={() => { setDraft({ ...BLANK }); setMsg(null); }} className="rounded-full bg-matcha px-4 py-1.5 text-sm font-medium text-paper hover:bg-forest">Add an event</button>}
      </div>
      <p className="mt-1 text-sm text-ink-muted">An event shows as a card at the top of your page, above &ldquo;The matcha&rdquo;, until its last day has passed. Nothing shows unless you add it here.</p>
      {msg && <p role="status" className="mt-2 rounded-sm border border-line bg-matcha-soft px-3 py-2 text-sm text-forest">{msg}</p>}

      {draft && (
        <div className="mt-4 flex flex-col gap-4 rounded-md border-2 border-matcha bg-paper p-4">
          <div className="grid gap-3 rounded-sm border border-dashed border-line-strong p-3 sm:grid-cols-2">
            <div>
              <label className={lbl}>Fill it in from a link (your event page, Eventbrite, Instagram post)
                <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" className={input} />
              </label>
              <button type="button" disabled={busy || !/^https:\/\//.test(link.trim())} onClick={() => void read({ url: link.trim() })} className="mt-2 rounded-full border border-matcha px-4 py-1.5 text-sm font-medium text-matcha hover:bg-matcha-soft disabled:opacity-50">Read this link</button>
            </div>
            <div>
              <p className={lbl}>Or a PDF flyer or programme</p>
              <input ref={pdfRef} type="file" accept="application/pdf" disabled={busy} onChange={(e) => void readPdf(e.target.files)} className="mt-2 block w-full text-sm" />
              <p className="mt-1 text-xs text-ink-faint">We read the text in a PDF. Pictures of a flyer are shown as they are, not read, so type those details in.</p>
            </div>
          </div>

          <label className={lbl}>Name of the event<input maxLength={120} value={draft.title} onChange={(e) => set("title", e.target.value)} className={input} /></label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={lbl}>First day<input type="date" value={draft.starts_on} onChange={(e) => set("starts_on", e.target.value)} className={input} /></label>
            <label className={lbl}>Last day (if more than one)<input type="date" value={draft.ends_on} min={draft.starts_on} onChange={(e) => set("ends_on", e.target.value)} className={input} /></label>
            <label className={lbl}>Time (as you would write it)<input maxLength={80} value={draft.time_text} onChange={(e) => set("time_text", e.target.value)} placeholder="6 to 9 pm" className={input} /></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={lbl}>Place, if not at the café<input maxLength={160} value={draft.place} onChange={(e) => set("place", e.target.value)} className={input} /></label>
            <label className={lbl}>Price<input maxLength={80} value={draft.price_text} onChange={(e) => set("price_text", e.target.value)} placeholder="Free, or $25" className={input} /></label>
          </div>
          <label className={lbl}>About the event<textarea rows={5} maxLength={1500} value={draft.description} onChange={(e) => set("description", e.target.value)} className={input} /></label>
          <label className={lbl}>Link for tickets or more details<input maxLength={300} value={draft.url} onChange={(e) => set("url", e.target.value)} placeholder="https://" className={input} /></label>

          <div>
            <p className={lbl}>Pictures, short videos and flyers (up to 8; videos up to 50 MB)</p>
            <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,application/pdf" disabled={busy || draft.media.length >= 8} onChange={(e) => void addFiles(e.target.files)} className="mt-2 block w-full text-sm" />
            {draft.media.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                {draft.media.map((m) => (
                  <li key={m.path} className="flex items-center gap-2 rounded-full border border-line bg-paper-raised px-3 py-1">
                    <span>{m.kind === "image" ? "Picture" : m.kind === "video" ? "Video" : "PDF"}</span>
                    <button type="button" onClick={() => void dropMedia(m)} aria-label={`Remove this ${m.kind}`} className="text-ink-faint hover:text-ink">✕</button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {draft.title.trim() && /^20\d\d-\d\d-\d\d$/.test(draft.starts_on) && (
            <div>
              <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-ink-faint">How it will look</p>
              <CafeEventsCard preview lang="en" events={[{ id: "preview", cafe_id: cafeId, title: draft.title, starts_on: draft.starts_on, ends_on: orNull(draft.ends_on), time_text: orNull(draft.time_text), place: orNull(draft.place), price_text: orNull(draft.price_text), description: orNull(draft.description), url: orNull(draft.url), source_url: draft.source_url, media: draft.media }]} />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void save()} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">{busy ? "Working…" : draft.id ? "Save changes" : "Add to my page"}</button>
            <button type="button" disabled={busy} onClick={() => { setDraft(null); setMsg(null); }} className="rounded-full border border-line-strong px-5 py-2 text-sm text-ink hover:bg-paper-raised">Cancel</button>
          </div>
        </div>
      )}

      {!draft && upcoming.length === 0 && <p className="mt-3 text-sm text-ink-faint">No upcoming events. Add one and it appears on your page right away.</p>}
      {!draft && [...upcoming, ...past].map((e) => (
        <div key={e.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-line px-3 py-2 text-sm">
          <span className="min-w-0"><strong className="text-ink">{e.title}</strong> <span className="text-ink-muted">{e.starts_on}{e.ends_on && e.ends_on !== e.starts_on ? ` to ${e.ends_on}` : ""}</span>{isOver(e) && <span className="ml-2 rounded-full bg-paper px-2 py-0.5 text-xs text-ink-faint">Over, not shown</span>}</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => { setDraft(toDraft(e)); setMsg(null); }} className="rounded-full border border-matcha px-3 py-1 text-matcha hover:bg-matcha-soft">Edit</button>
            <button type="button" onClick={() => void remove(e)} className="rounded-full border border-line-strong px-3 py-1 text-ink-muted hover:bg-paper">Remove</button>
          </span>
        </div>
      ))}
    </section>
  );
}
