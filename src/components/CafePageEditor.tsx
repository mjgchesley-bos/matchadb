"use client";

import { AboutCard } from "@/components/AboutCard";
import { OurMatcha } from "@/components/OurMatcha";
import { HoursList } from "@/components/HoursList";
import { MatchaPicker } from "@/components/MatchaPicker";
import { CafeSuppliersEditor } from "@/components/CafeSuppliers";
import Link from "@/i18n/Link";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { CafeMenuManager } from "@/components/CafeMenuManager";
import { AutoFillWithClaude } from "@/components/AutoFillWithClaude";
import { CafeEventsManager } from "@/components/CafeEventsManager";
import { ProductsPanel, type Product } from "@/components/ProductsPanel";
import { ProductFacts } from "@/components/ProductFacts";
import { productPhotoUrl } from "@/lib/business-products";
import { SocialIcons } from "@/components/SocialIcons";
import { SortableCards } from "@/components/SortableCards";
import { CAFE_SECTIONS, sectionOrder, type CafeSection } from "@/lib/section-order";
import { OK_IMAGE, shrinkImage, shrinkLogo } from "@/lib/image-upload";
import { isVideoSrc, VIDEO_TYPE, videoExt, MB } from "@/lib/media-kind";
import { DEMO_CAFE, DemoCtx, useSb } from "@/lib/demo";
import { mergeIntoPage, type Suggestions } from "@/lib/autofill";
import { DEMO_SUGGESTIONS } from "@/lib/demo";
import { ACCENTS, AMENITIES, DAYS, NETWORKS, accentStyle, cafeMediaUrl, type AccentKey, type OwnerMenuFile, type OwnerPage, type OwnerPhoto } from "@/lib/cafe-owner-page";

// The café owner's editor: a verified owner customises their café's page like a small landing page. Everything saved here appears on the café's public
// page (supabase/cafe_pages.sql); pictures and menu files go to the public cafe-media bucket in the café's own folder.
type Owned = { id: string; name: string; city: string; slug: string };
const box = "rounded-sm border-2 border-line bg-paper-raised p-5";
const h2 = "font-mono text-xs uppercase tracking-[0.2em] text-forest";
const input = "mt-1 w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink focus:border-matcha focus:outline-none";
const lbl = "block text-sm text-ink-muted";
const BLANK = (id: string): OwnerPage => ({ cafe_id: id, tagline: null, bio: null, matcha_info: null, announcement: null, cover_path: null, logo_path: null, accent: "green", hours: {}, phone: null, public_email: null, website_url: null, order_url: null, reservation_url: null, links: {}, amenities: [] });

export function CafePageEditor({ onState }: { onState?: (s: { name: string; page: OwnerPage; photos: OwnerPhoto[]; files: OwnerMenuFile[]; products: Product[] }) => void } = {}) {
  const supabase = useSb();
  const demo = useContext(DemoCtx);
  const { user, ready, signIn } = useAuth();
  const [stamp, setStamp] = useState(() => Date.now());   // a fresh address for "view live page", so the owner never lands on an older cached copy
  const [owned, setOwned] = useState<Owned[] | null>(null);
  const [cafe, setCafe] = useState<Owned | null>(null);
  const [page, setPage] = useState<OwnerPage | null>(null);
  const [photos, setPhotos] = useState<OwnerPhoto[]>([]);
  const [files, setFiles] = useState<OwnerMenuFile[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [prodKey, setProdKey] = useState(0);   // remounts the products list after Auto fill adds some
  const [menuLabel, setMenuLabel] = useState("Menu");
  const [editing, setEditing] = useState<string | null>(null);
  const orderQueue = useRef<Promise<unknown>>(Promise.resolve());
  const uid = user?.id ?? null;

  useEffect(() => {
    if (!uid) return;
    let live = true;
    (async () => {
      const { data } = await supabase().from("cafe_owners").select("cafe_id");
      const ids = ((data ?? []) as { cafe_id: string }[]).map((r) => r.cafe_id);
      if (!ids.length) return live && setOwned([]);
      const info = demo ? [DEMO_CAFE] : (await fetch(`/api/cafes/lookup?ids=${ids.join(",")}`).then((r) => r.json()).catch(() => [])) as { id: string; name: string; city: string; slug: string }[];
      const list = ids.map((id) => info.find((x) => x.id === id) ?? { id, name: "Your café", city: "", slug: "" });
      if (live) {
        setOwned(list);
        setCafe(list[0]);
      }
    })();
    return () => { live = false; };
  }, [uid, demo, supabase]);

  // Fills EMPTY fields from what the café has already published (its own website, listing phone). Never overwrites anything the owner typed.
  const autofill = useCallback(async (base: OwnerPage, id: string, auto: boolean) => {
    try {
      let found: Suggestions = {};
      let source: string | null = null;
      if (demo) { found = DEMO_SUGGESTIONS; source = "demomatchahouse.example"; }
      else {
        const { data } = await supabase().auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const r = await fetch("/api/cafes/autofill", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ cafeId: id }) });
        if (!r.ok) throw new Error("autofill");
        const j = (await r.json()) as { found?: Suggestions; source?: string | null };
        found = j.found ?? {};
        source = j.source ?? null;
      }
      const { page: np, filled } = mergeIntoPage(base, found);
      if (filled.length) {
        setPage(np);
        setDirty(true);
        setMsg(`Filled in from ${source ?? "your listing"}: ${filled.join(", ")}. Check it over, then press Save.`);
      } else if (!auto) setMsg("Nothing new found. Everything we could find is already filled in.");
    } catch {
      if (!auto) setMsg("We couldn't read your website just now. You can still fill everything in by hand.");
    }
  }, [demo, supabase]);

  const load = useCallback(async (id: string) => {
    const sb = supabase();
    const [p, ph, mf] = await Promise.all([
      sb.from("cafe_pages").select("*").eq("cafe_id", id).maybeSingle(),
      sb.from("cafe_photos").select("id, path, caption, sort").eq("cafe_id", id).order("sort").order("created_at"),
      sb.from("cafe_menu_files").select("id, path, label, kind, sort").eq("cafe_id", id).order("sort").order("created_at"),
    ]);
    const loaded = (p.data as OwnerPage | null) ?? BLANK(id);
    setPage(loaded);
    const empty = !loaded.tagline && !loaded.bio && !loaded.phone && !loaded.public_email && !Object.keys(loaded.hours ?? {}).length && !Object.keys(loaded.links ?? {}).length && !(loaded.amenities ?? []).length;
    if (empty) void autofill(loaded, id, true);
    setPhotos((ph.data ?? []) as OwnerPhoto[]);
    setFiles((mf.data ?? []) as OwnerMenuFile[]);
    setDirty(false);
  }, [supabase, autofill]);
  useEffect(() => { if (cafe) void load(cafe.id); }, [cafe, load]);
  useEffect(() => { if (cafe && page) onState?.({ name: cafe.name, page, photos, files, products }); }, [cafe, page, photos, files, products, onState]);

  if (!ready) return null;
  if (!user) return <button type="button" onClick={() => signIn("Sign in to edit your café page.")} className="rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper hover:bg-forest">Sign in</button>;
  if (owned === null) return <p className="text-sm text-ink-faint">Loading…</p>;
  if (owned.length === 0) {
    return (
      <p className="rounded-sm border-2 border-line bg-paper-raised p-5 text-ink-muted">
        This page is for approved café owners. If you own a café, ask for owner access from <Link href="/account" className="text-matcha underline">your account page</Link> (choose &ldquo;I own a café&rdquo;).
      </p>
    );
  }
  if (!cafe || !page) return <p className="text-sm text-ink-faint">Loading…</p>;
  const set = <K extends keyof OwnerPage>(k: K, v: OwnerPage[K]) => { setPage((p) => (p ? { ...p, [k]: v } : p)); setDirty(true); setMsg(null); };
  const clean = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

  const revalidate = async () => {
    setStamp(Date.now());
    const { data } = await supabase().auth.getSession();
    const token = data.session?.access_token;
    if (token) await fetch("/api/revalidate-cafe", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ cafeId: cafe.id }) }).catch(() => {});
  };

  // A new card order saves by itself; writes queue up so the last move is the one that sticks.
  const saveOrder = (next: CafeSection[]) => {
    setPage((p) => (p ? { ...p, section_order: next } : p));
    orderQueue.current = orderQueue.current.then(async () => {
      const { error } = await supabase().from("cafe_pages").upsert({ cafe_id: cafe.id, section_order: next }, { onConflict: "cafe_id" });
      if (error) return setMsg("The new order didn't save. Please try again.");
      await revalidate();
      setMsg(dirty ? "Order saved. You still have unsaved changes." : "Order saved. Your public page updates within about 5 minutes.");
    });
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const https = /^https:\/\/\S+$/;
    for (const [k, v] of [["Website", page.website_url], ["Order link", page.order_url], ["Reservation link", page.reservation_url], ...Object.entries(page.links)] as [string, string | null][]) {
      if (v && v.trim() && !https.test(v.trim())) { setBusy(false); return setMsg(`${k}: the link must start with https://`); }
    }
    const links: Record<string, string> = {};
    for (const [k, v] of Object.entries(page.links)) if (v && v.trim()) links[k] = v.trim();
    const hours: Record<string, string> = {};
    for (const [k, v] of Object.entries(page.hours)) if (v && v.trim()) hours[k] = v.trim().slice(0, 40);
    const row = {
      cafe_id: cafe.id, tagline: clean(page.tagline), bio: clean(page.bio), matcha_info: clean(page.matcha_info), announcement: clean(page.announcement), cover_path: page.cover_path,
      accent: page.accent, hours, phone: clean(page.phone), public_email: clean(page.public_email), website_url: clean(page.website_url), order_url: clean(page.order_url),
      reservation_url: clean(page.reservation_url), links, amenities: page.amenities,
    };
    const { error } = await supabase().from("cafe_pages").upsert(row, { onConflict: "cafe_id" });
    if (error) {
      setBusy(false);
      return setMsg(error.message.includes("check") || error.message.includes("links") ? "Something in the form isn't valid (check emails and links)." : "That didn't save. Please try again.");
    }
    await revalidate();
    setBusy(false);
    setDirty(false);
    setMsg("Saved. Your public page updates within about 5 minutes.");
  };

  const upload = async (file: File, kind: "image" | "pdf" | "video"): Promise<string | null> => {
    if (kind === "video") {
      if (file.size > 50 * MB) { setMsg("That video is over 50 MB. Trim it or export it smaller."); return null; }
      const vpath = `${cafe.id}/${crypto.randomUUID()}.${videoExt(file.type)}`;
      const { error: verr } = await supabase().storage.from("cafe-media").upload(vpath, file, { contentType: file.type, upsert: false });
      if (verr) { setMsg("The upload didn't go through. Try a smaller file."); return null; }
      return vpath;
    }
    if (kind === "pdf") {
      if (file.type !== "application/pdf") { setMsg("Menu files must be a PDF or a picture."); return null; }
      if (file.size > 8 * 1024 * 1024) { setMsg("That PDF is over 8 MB. Try a smaller one."); return null; }
    } else if (!OK_IMAGE.test(file.type)) { setMsg("Use a JPEG, PNG or WebP picture."); return null; }
    const body = kind === "pdf" ? file : await shrinkImage(file, 1800);
    const path = `${cafe.id}/${crypto.randomUUID()}.${kind === "pdf" ? "pdf" : "jpg"}`;
    const { error } = await supabase().storage.from("cafe-media").upload(path, body, { contentType: kind === "pdf" ? "application/pdf" : "image/jpeg", upsert: false });
    if (error) { setMsg("The upload didn't go through. Try a smaller file."); return null; }
    return path;
  };

  const setCover = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const path = await upload(file, "image");
    if (path) {
      const old = page.cover_path;
      const { error } = await supabase().from("cafe_pages").upsert({ cafe_id: cafe.id, cover_path: path }, { onConflict: "cafe_id" });
      if (!error) {
        setPage({ ...page, cover_path: path });
        if (old) await supabase().storage.from("cafe-media").remove([old]).catch(() => {});
        await revalidate();
      }
    }
    setBusy(false);
  };

  const setLogo = async (file: File | undefined) => {
    if (!file) return;
    if (!OK_IMAGE.test(file.type)) return setMsg("Use a JPEG, PNG or WebP picture.");
    setBusy(true);
    setMsg(null);
    try {
      const body = await shrinkLogo(file);
      const path = `${cafe.id}/logo-${crypto.randomUUID()}.png`;
      const up = await supabase().storage.from("cafe-media").upload(path, body, { contentType: "image/png", upsert: false });
      if (up.error) throw up.error;
      const old = page.logo_path;
      const { error } = await supabase().from("cafe_pages").upsert({ cafe_id: cafe.id, logo_path: path }, { onConflict: "cafe_id" });
      if (error) {
        await supabase().storage.from("cafe-media").remove([path]).catch(() => {});
        throw error;
      }
      setPage({ ...page, logo_path: path });
      if (old) await supabase().storage.from("cafe-media").remove([old]).catch(() => {});
      await revalidate();
      setMsg("Logo saved. It shows next to your name on your public page within about 5 minutes.");
    } catch {
      setMsg("The logo didn't save. Try a smaller picture, or a JPEG or PNG.");
    }
    setBusy(false);
  };

  const removeLogo = async () => {
    if (!page.logo_path) return;
    setBusy(true);
    const old = page.logo_path;
    const { error } = await supabase().from("cafe_pages").upsert({ cafe_id: cafe.id, logo_path: null }, { onConflict: "cafe_id" });
    if (!error) {
      setPage({ ...page, logo_path: null });
      await supabase().storage.from("cafe-media").remove([old]).catch(() => {});
      await revalidate();
    }
    setBusy(false);
  };

  const addPhotos = async (list: FileList | null) => {
    if (!list || !list.length) return;
    setBusy(true);
    setMsg(null);
    for (const file of [...list].slice(0, 16 - photos.length)) {
      const path = await upload(file, VIDEO_TYPE.test(file.type) ? "video" : "image");
      if (!path) break;
      const { data, error } = await supabase().from("cafe_photos").insert({ cafe_id: cafe.id, path, sort: photos.length }).select("id, path, caption, sort").single();
      if (error || !data) { await supabase().storage.from("cafe-media").remove([path]).catch(() => {}); setMsg("You can add up to 16 photos."); break; }
      setPhotos((cur) => [...cur, data as OwnerPhoto]);
    }
    await revalidate();
    setBusy(false);
  };
  const delPhoto = async (p: OwnerPhoto) => {
    await supabase().from("cafe_photos").delete().eq("id", p.id);
    await supabase().storage.from("cafe-media").remove([p.path]).catch(() => {});
    setPhotos((cur) => cur.filter((x) => x.id !== p.id));
    await revalidate();
  };
  const captionPhoto = async (p: OwnerPhoto, caption: string) => {
    setPhotos((cur) => cur.map((x) => (x.id === p.id ? { ...x, caption } : x)));
  };
  const saveCaption = async (p: OwnerPhoto) => {
    await supabase().from("cafe_photos").update({ caption: clean(p.caption) }).eq("id", p.id);
    await revalidate();
  };

  const addMenuFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    const kind = file.type === "application/pdf" ? "pdf" : "image";
    const path = await upload(file, kind);
    if (path) {
      const { data, error } = await supabase().from("cafe_menu_files").insert({ cafe_id: cafe.id, path, label: menuLabel.trim() || "Menu", kind, sort: files.length }).select("id, path, label, kind, sort").single();
      if (error || !data) { await supabase().storage.from("cafe-media").remove([path]).catch(() => {}); setMsg("You can add up to 6 menu files."); }
      else { setFiles((cur) => [...cur, data as OwnerMenuFile]); setMenuLabel("Menu"); await revalidate(); }
    }
    setBusy(false);
  };
  const delFile = async (f: OwnerMenuFile) => {
    await supabase().from("cafe_menu_files").delete().eq("id", f.id);
    await supabase().storage.from("cafe-media").remove([f.path]).catch(() => {});
    setFiles((cur) => cur.filter((x) => x.id !== f.id));
    await revalidate();
  };

  const hole = (text: string, cls = "") => <div className={`flex items-center justify-center rounded-md border-2 border-dashed border-line-strong bg-paper/60 px-4 text-center text-sm text-ink-faint ${/\bw-(16|20|24)\b/.test(cls) ? "py-6" : "pb-5 pt-12"} ${cls}`}>{text}</div>;
  // A block of the page as visitors see it, with an Edit button on it. Clicking opens that block's form right there.
  const zone = (id: string, label: string, view: React.ReactNode, form: React.ReactNode, cls = "") => {
    const small = id === "logo";   // the logo box is tiny: its button sits on the corner and its form opens as a popover under it
    return (
    <div className={`relative ${cls}`}>
      {small && editing === id && <div>{view}</div>}
      {editing === id ? (
        <div className={`rounded-md border-2 border-matcha bg-paper-raised p-4 shadow-md ring-4 ring-matcha/15 ${small ? "absolute left-0 top-full z-30 mt-2 w-[min(24rem,88vw)]" : ""}`}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Editing: {label}</p>
            <button type="button" onClick={() => setEditing(null)} className="rounded-full bg-matcha px-4 py-1.5 text-sm font-medium text-paper hover:bg-forest">Done</button>
          </div>
          <div className="flex flex-col gap-4">{form}</div>
        </div>
      ) : (
        <>
          <div className="rounded-md outline-2 outline-dashed outline-transparent transition hover:outline-matcha/60">{view}</div>
          <button type="button" onClick={() => setEditing(id)} aria-label={id === "photos" ? "Upload photos" : `Edit ${label}`} className={`absolute z-10 inline-flex items-center gap-1 rounded-full bg-matcha text-xs font-medium text-paper shadow-md hover:bg-forest ${small ? "-bottom-2 -right-2 h-7 w-7 justify-center" : "right-2 top-2 px-3.5 py-1.5"}`}>{small ? "✎" : id === "photos" ? <>+ Upload photos</> : <>&#9998; Edit {label}</>}</button>
        </>
      )}
    </div>
    );
  };
  const hoursList = DAYS.filter(([k]) => page.hours[k]?.trim()).map(([k, name]) => `${name}: ${page.hours[k]}`);
  const socials = { ...page.links, ...(page.website_url ? { website: page.website_url } : {}) };

  return (
    <div style={accentStyle(page.accent)} className="flex flex-col gap-5">
      <div className="rounded-md border-2 border-matcha bg-matcha-soft px-4 py-3 text-sm text-forest">
        <p className="font-medium">This is your page, exactly as visitors see it.</p>
        <p className="mt-0.5">Click the green <strong>Edit</strong> button on any part (logo, cover photo, tagline, links, hours, our matcha, shop, about, photos, menu) to change it right where it sits. Dashed boxes are empty spots waiting for you.</p>
        <p className="mt-1">To change the order of your cards, drag a card by its dotted bar, or use <strong>Up</strong> and <strong>Down</strong>. The new order saves by itself.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {(cafe.slug || demo) && (
            <Link href={`/cafes/${cafe.slug}?v=${stamp}`} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper shadow-sm hover:bg-forest">View {cafe.name}&rsquo;s live page</Link>
          )}
          <button type="button" disabled={busy} onClick={async () => { setBusy(true); setMsg(null); await autofill(page, cafe.id, false); setBusy(false); }} className="rounded-full border border-matcha px-5 py-2 text-sm font-medium text-matcha hover:bg-matcha-soft disabled:opacity-50">Fill in from public info</button>
          {owned.length > 1 && (
            <select value={cafe.id} onChange={(e) => setCafe(owned.find((o) => o.id === e.target.value) ?? cafe)} className="rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm">
              {owned.map((o) => <option key={o.id} value={o.id}>{o.name}{o.city ? `, ${o.city}` : ""}</option>)}
            </select>
          )}
        </div>
      </div>

      {!demo && (
        <AutoFillWithClaude
          kind="cafe"
          id={cafe.id}
          current={page as unknown as Record<string, unknown>}
          productsLabel="your shop"
          onApply={(f) => { setPage((p) => (p ? ({ ...p, ...f } as OwnerPage) : p)); setDirty(true); }}
          onProductsAdded={() => setProdKey((k) => k + 1)}
        />
      )}
      {!demo && <CafeEventsManager cafeId={cafe.id} />}
      {zone("announce", "announcement", page.announcement ? <p className="rounded-sm border-2 border-matcha bg-matcha-soft px-4 py-3 pr-40 text-sm font-medium text-forest">{page.announcement}</p> : hole("Announcement banner (optional): a special, new hours or an event shows here, above everything else."),
        <label className={lbl}>Announcement (a special, new hours, an event; leave empty for none)<input maxLength={240} value={page.announcement ?? ""} onChange={(e) => set("announcement", e.target.value)} className={input} /></label>)}

      {zone("cover", "cover photo", page.cover_path
        // eslint-disable-next-line @next/next/no-img-element -- owner cover photo
        ? <img src={cafeMediaUrl(page.cover_path)} alt="Your cover" className="h-40 w-full rounded-sm border-2 border-line-strong object-cover sm:h-64" />
        : hole("Cover photo: the big picture across the top of your page (wide, about 3:1).", "h-40 sm:h-64"),
        <section className="" aria-labelledby="cv-h">
        <h2 id="cv-h" className={h2}>Cover photo</h2>
        <p className="mt-1 text-sm text-ink-muted">The big picture at the top of your page. Wide photos (about 3:1) look best.</p>
        {page.cover_path && (
          // eslint-disable-next-line @next/next/no-img-element -- owner cover photo
          <img src={cafeMediaUrl(page.cover_path)} alt="Your cover" className="mt-3 h-40 w-full rounded-sm border border-line object-cover sm:h-56" />
        )}
        <label className={`mt-3 inline-block cursor-pointer rounded-full border border-line-strong bg-paper px-4 py-2 text-sm text-ink hover:bg-matcha-soft ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {page.cover_path ? "Change cover photo" : "Upload a cover photo"}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void setCover(e.target.files?.[0])} />
        </label>
      </section>)}

      <header className="rounded-md border-2 border-matcha bg-gradient-to-br from-matcha-soft via-paper-raised to-paper-raised p-5 shadow-sm sm:p-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center gap-4">
              {zone("logo", "logo", page.logo_path
                // eslint-disable-next-line @next/next/no-img-element -- owner logo
                ? <img src={cafeMediaUrl(page.logo_path)} alt="Your logo" width={96} height={96} className="h-20 w-20 shrink-0 object-contain sm:h-24 sm:w-24" />
                : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border-2 border-dashed border-line-strong bg-paper/60 text-center text-[0.65rem] leading-tight text-ink-faint sm:h-24 sm:w-24">Your logo</div>,
                <section className="" aria-labelledby="lg-h">
        <h2 id="lg-h" className={h2}>Logo</h2>
        <p className="mt-1 text-sm text-ink-muted">Shown next to your café&apos;s name. A square or round logo with a transparent background looks best (PNG). We shrink it to 512 px.</p>
        {page.logo_path && (
          // eslint-disable-next-line @next/next/no-img-element -- owner logo
          <img src={cafeMediaUrl(page.logo_path)} alt="Your logo" className="mt-3 h-24 w-24 object-contain" />
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className={`inline-block cursor-pointer rounded-full border border-line-strong bg-paper px-4 py-2 text-sm text-ink hover:bg-matcha-soft ${busy ? "pointer-events-none opacity-60" : ""}`}>
            {page.logo_path ? "Change logo" : "Upload your logo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { void setLogo(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          {page.logo_path && <button type="button" disabled={busy} onClick={() => void removeLogo()} className="text-sm text-ink-muted underline hover:text-ink disabled:opacity-50">Remove logo</button>}
        </div>
      </section>, "shrink-0")}
              <div className="min-w-0">
                <h1 className="font-display text-3xl font-semibold leading-tight text-ink text-balance sm:text-4xl">{cafe.name}</h1>
                <p className="mt-1 text-sm text-ink-muted">{cafe.city || "Your café"} <span className="text-ink-faint">· name and address come from the map listing.</span> <a href={`mailto:hello@matchadb.com?subject=${encodeURIComponent(`MatchaDB café correction: ${cafe.name}`)}`} className="text-matcha underline hover:text-forest">Something wrong? Tell us and we&rsquo;ll fix it.</a></p>
              </div>
            </div>

            {zone("tagline", "tagline", page.tagline ? <p className="pr-28 font-display text-lg text-forest">{page.tagline}</p> : hole("Your tagline: one line under your name."),
              <label className={lbl}>Tagline (one line under your name)<input maxLength={140} value={page.tagline ?? ""} onChange={(e) => set("tagline", e.target.value)} placeholder="Ceremonial matcha, made to order" className={input} /></label>)}

            <p><span className="inline-flex items-center gap-1.5 rounded-full border border-matcha bg-matcha-soft px-3 py-0.5 text-xs font-medium text-forest">&#10003; Verified owner</span></p>
            {hole("Member star ratings show here (from your visitors).", "py-3")}

            {zone("links", "links and contact", (
              <div className="flex flex-col gap-3 py-1">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pr-44 text-sm">
                  <span className="rounded-full bg-matcha px-5 py-2 font-medium text-paper">Directions</span>
                  {page.website_url && <span className="rounded-full border border-matcha px-4 py-1.5 font-medium text-matcha">Website</span>}
                  {page.order_url && <span className="rounded-full border border-matcha px-4 py-1.5 font-medium text-matcha">Order online</span>}
                  {page.reservation_url && <span className="rounded-full border border-matcha px-4 py-1.5 font-medium text-matcha">Reserve a table</span>}
                  {page.public_email && <span className="text-matcha underline">{page.public_email}</span>}
                  {page.phone && <span className="text-matcha underline">{page.phone}</span>}
                </div>
                {Object.keys(socials).length > 0 ? <SocialIcons links={socials} /> : hole("Website, order link, phone, email and social icons show here.", "py-3")}
              </div>
            ), (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={lbl}>Phone<input maxLength={40} value={page.phone ?? ""} onChange={(e) => set("phone", e.target.value)} className={input} /></label>
                  <label className={lbl}>Public email (shown on your page)<input type="email" maxLength={120} value={page.public_email ?? ""} onChange={(e) => set("public_email", e.target.value)} className={input} /></label>
                </div>
                <section className="" aria-labelledby="ln-h">
        <h2 id="ln-h" className={h2}>Links and socials</h2>
        <p className="mt-1 text-sm text-ink-muted">Each link you add shows as its icon on your page. Links must start with https://</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className={lbl}>Your website<input maxLength={200} value={page.website_url ?? ""} onChange={(e) => set("website_url", e.target.value)} placeholder="https://" className={input} /></label>
          <label className={lbl}>Order online<input maxLength={200} value={page.order_url ?? ""} onChange={(e) => set("order_url", e.target.value)} placeholder="https://" className={input} /></label>
          <label className={lbl}>Reservations<input maxLength={200} value={page.reservation_url ?? ""} onChange={(e) => set("reservation_url", e.target.value)} placeholder="https://" className={input} /></label>
          {NETWORKS.map((n) => (
            <label key={n.key} className={lbl}>{n.label}<input maxLength={200} value={page.links[n.key] ?? ""} onChange={(e) => set("links", { ...page.links, [n.key]: e.target.value })} placeholder={n.ph} className={input} /></label>
          ))}
        </div>
        <div className="mt-4"><SocialIcons links={{ ...page.links, ...(page.website_url ? { website: page.website_url } : {}) }} /></div>
      </section>
              </>
            ))}

            {zone("hours", "hours", hoursList.length ? (
              <div className="max-w-md rounded-sm border border-line bg-paper-raised p-4">
                <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Hours</h2>
                <HoursList rows={DAYS.filter(([k]) => page.hours[k]?.trim()).map(([k, name]) => ({ label: name, value: page.hours[k] }))} more="Show more" less="Show less" />
                <p className="mt-2 text-xs text-ink-faint">Set by the owner.</p>
              </div>
            ) : hole("Your opening hours show here."), <section className="" aria-labelledby="hr-h">
        <h2 id="hr-h" className={h2}>Hours and contact</h2>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {DAYS.map(([k, name]) => (
            <label key={k} className={lbl}>{name}<input maxLength={40} value={page.hours[k] ?? ""} onChange={(e) => set("hours", { ...page.hours, [k]: e.target.value })} placeholder="8am to 4pm, or Closed" className={input} /></label>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className={lbl}>Phone<input maxLength={40} value={page.phone ?? ""} onChange={(e) => set("phone", e.target.value)} className={input} /></label>
          <label className={lbl}>Public email (shown on your page)<input type="email" maxLength={120} value={page.public_email ?? ""} onChange={(e) => set("public_email", e.target.value)} className={input} /></label>
        </div>
      </section>)}
          </div>

          <div className="flex flex-col gap-4">
            {hole("The map of your café shows here.", "h-40")}
            {zone("matcha", "our matcha", page.matcha_picks?.length || page.matcha_info
              ? <OurMatcha picks={page.matcha_picks ?? []} text={page.matcha_info} />
              : hole("Our matcha: choose the brand or product you serve from our database."), (
              <>
                <MatchaPicker cafeId={cafe.id} picks={page.matcha_picks ?? []} onChange={(next) => setPage((p) => (p ? { ...p, matcha_picks: next } : p))} />
                <label className={lbl}>Anything else about it (farm, region, grade; optional)<textarea rows={3} maxLength={800} value={page.matcha_info ?? ""} onChange={(e) => set("matcha_info", e.target.value)} placeholder="Ceremonial grade from Uji, Kyoto, whisked to order" className={input} /></label>
              </>
            ))}
          </div>
        </div>
      </header>

      <div className="hidden"><ProductsPanel key={prodKey} onChange={setProducts} /></div>
      <SortableCards order={sectionOrder(page.section_order, CAFE_SECTIONS)} onOrder={saveOrder} cards={{
        photos: { label: "Photos", node: zone("photos", "photos", photos.length ? (
        <section className="rounded-sm border-2 border-line bg-paper-raised p-5 pr-40 sm:p-6">
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Photos</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((p) => (
              <li key={p.id} className="overflow-hidden rounded-sm border border-line">
                {isVideoSrc(p.path)
                  ? <video src={`${cafeMediaUrl(p.path)}#t=0.1`} preload="metadata" muted playsInline className="aspect-[4/3] w-full bg-black object-cover" />
                  // eslint-disable-next-line @next/next/no-img-element -- owner photo
                  : <img src={cafeMediaUrl(p.path)} alt={p.caption ?? "Café photo"} className="aspect-[4/3] w-full object-cover" />}
              </li>
            ))}
          </ul>
        </section>
      ) : hole("Photos: show off your café, your drinks and your team.", "py-8"), <section className="" aria-labelledby="ph-h">
        <h2 id="ph-h" className={h2}>Photos of your café ({photos.length}/16)</h2>
        <p className="mt-1 text-sm text-ink-muted">Photos and short videos (up to 50 MB) upload and appear on your page straight away.</p>
        {photos.length > 0 && (
          <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {photos.map((p) => (
              <li key={p.id} className="flex flex-col gap-1.5 text-sm">
                {isVideoSrc(p.path)
                  ? <video src={`${cafeMediaUrl(p.path)}#t=0.1`} preload="metadata" muted controls playsInline className="h-40 w-full rounded-sm border border-line bg-black object-cover" />
                  // eslint-disable-next-line @next/next/no-img-element -- owner photo
                  : <img src={cafeMediaUrl(p.path)} alt={p.caption ?? "Café photo"} className="h-40 w-full rounded-sm border border-line object-cover" />}
                <input value={p.caption ?? ""} maxLength={120} onChange={(e) => void captionPhoto(p, e.target.value)} onBlur={() => void saveCaption(p)} placeholder="Caption (optional)" className={input} />
                <button type="button" onClick={() => void delPhoto(p)} className="w-fit text-xs text-red-700 underline">Remove</button>
              </li>
            ))}
          </ul>
        )}
        {photos.length < 16 && (
          <label className={`mt-3 inline-block cursor-pointer rounded-full border border-line-strong bg-paper px-4 py-2 text-sm text-ink hover:bg-matcha-soft ${busy ? "pointer-events-none opacity-60" : ""}`}>
            Add photos or videos
            <input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" className="sr-only" onChange={(e) => void addPhotos(e.target.files)} />
          </label>
        )}
      </section>) },
        menu: { label: "Menu", node: zone("menu", "menu", (
        <section className="rounded-sm border-2 border-line bg-paper-raised p-5 pr-40 sm:p-6">
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Menu</h2>
          {files.length ? (
            <ul className="mt-3 flex flex-col gap-2 text-sm">{files.map((f) => <li key={f.id} className="text-matcha underline">{f.label} ({f.kind === "pdf" ? "PDF" : "picture"})</li>)}</ul>
          ) : <p className="mt-3 text-sm text-ink-faint">Your menu (a PDF or a photo) and your matcha drinks with prices show here.</p>}
        </section>
      ), <section className="" aria-labelledby="mn-h">
        <h2 id="mn-h" className={h2}>Menu</h2>
        <p className="mt-1 text-sm text-ink-muted">Upload your menu as a PDF or a picture (a page of the menu, or a photo of the board), and list your matcha drinks below so people can find them in search.</p>
        {files.length > 0 && (
          <ul className="mt-3 divide-y divide-line rounded-sm border border-line">
            {files.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <a href={cafeMediaUrl(f.path)} target="_blank" rel="noopener noreferrer" className="text-matcha underline">{f.label} ({f.kind === "pdf" ? "PDF" : "picture"})</a>
                <button type="button" onClick={() => void delFile(f)} className="text-xs text-red-700 underline">Remove</button>
              </li>
            ))}
          </ul>
        )}
        {files.length < 6 && (
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className={lbl}>Name of this file<input value={menuLabel} maxLength={60} onChange={(e) => setMenuLabel(e.target.value)} className={`${input} w-48`} /></label>
            <label className={`cursor-pointer rounded-full border border-line-strong bg-paper px-4 py-2 text-sm text-ink hover:bg-matcha-soft ${busy ? "pointer-events-none opacity-60" : ""}`}>
              Upload menu (PDF or picture)
              <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void addMenuFile(e.target.files?.[0])} />
            </label>
          </div>
        )}
        <div className="mt-5 border-t border-line pt-4">
          <p className="text-sm font-medium text-ink">Your matcha drinks and prices</p>
          <CafeMenuManager cafeId={cafe.id} />
        </div>
      </section>) },
        shop: { label: "Shop", node: zone("shop", "shop", products.length ? (
        <section className="overflow-hidden rounded-md border-2 border-gold bg-gradient-to-br from-gold-soft to-paper-raised shadow-sm">
          <div className="border-b-2 border-gold/40 px-5 py-4 pr-40 sm:px-7"><h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Shop</h2><p className="mt-1 text-sm text-ink-muted">Things {cafe.name} sells.</p></div>
          <ul className="grid gap-3 p-5 sm:grid-cols-2 sm:p-7 lg:grid-cols-3">
            {products.map((p) => (
              <li key={p.id} className="rounded-md border-2 border-line bg-paper-raised px-4 py-3 shadow-sm">
                {p.photo_path && (
                  // eslint-disable-next-line @next/next/no-img-element -- the owner's own product photo from storage
                  <img src={productPhotoUrl(p.photo_path)} alt="" className="mb-3 aspect-[4/3] w-full rounded-sm object-cover" />
                )}
                <p className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-display text-lg font-semibold text-ink">{p.name}</span>{p.price && <span className="tabular-nums text-ink-muted">{p.price}</span>}</p>
                <ProductFacts p={p} />
                {p.description && <p className="mt-1 text-sm text-ink-muted">{p.description}</p>}
              </li>
            ))}
          </ul>
        </section>
      ) : hole("Shop: sell tins, whisks or gift boxes from your page (optional).", "py-8"), <ProductsPanel key={prodKey} onChange={setProducts} />) },
        reviews: { label: "Reviews, comments & photos", node: hole("Reviews and photos from members show here. MatchaDB manages these; you can reply to them from your page.", "py-6") },
        about: { label: "About", node: zone("about", "about", (page.bio || page.amenities.length) ? (
        <AboutCard id="ed-about" className="" split="story" name={cafe.name} story={page.bio} offers={page.amenities} logo={page.logo_path ? cafeMediaUrl(page.logo_path) : null} />
      ) : hole("About: your story and what you offer.", "py-8"), (
        <>
          <section className="" aria-labelledby="ab-h">
        <h2 id="ab-h" className={h2}>About your café</h2>
        <label className={lbl}>Tagline (one line under your name)<input maxLength={140} value={page.tagline ?? ""} onChange={(e) => set("tagline", e.target.value)} placeholder="Ceremonial matcha, made to order" className={input} /></label>
        <label className={`${lbl} mt-3`}>Your story (up to 2,500 characters)<textarea rows={6} maxLength={2500} value={page.bio ?? ""} onChange={(e) => set("bio", e.target.value)} className={input} /></label>
        <CafeSuppliersEditor cafeId={cafe.id} />
        <p className={`${lbl} mt-4`}>Colour theme</p>
        <div className="mt-1 flex flex-wrap gap-2" role="radiogroup" aria-label="Colour theme">
          {(Object.keys(ACCENTS) as AccentKey[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={page.accent === k} onClick={() => set("accent", k)} className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${page.accent === k ? "border-ink bg-paper font-medium text-ink" : "border-line-strong bg-paper text-ink-muted hover:bg-matcha-soft"}`}>
              <span aria-hidden="true" className="h-4 w-4 rounded-full border border-black/10" style={{ background: ACCENTS[k].matcha }} />
              {ACCENTS[k].label}
            </button>
          ))}
        </div>
      </section>
          <section className="" aria-labelledby="am-h">
        <h2 id="am-h" className={h2}>What you offer</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {AMENITIES.map((a) => {
            const on = page.amenities.includes(a);
            return (
              <button key={a} type="button" aria-pressed={on} onClick={() => set("amenities", on ? page.amenities.filter((x) => x !== a) : [...page.amenities, a].slice(0, 16))} className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-matcha bg-matcha-soft font-medium text-forest" : "border-line-strong bg-paper text-ink-muted hover:bg-matcha-soft"}`}>{a}</button>
            );
          })}
        </div>
      </section>
        </>
      )) },
      }} />

      {hole("More matcha cafés near you show here, so people can find you and your neighbours.", "py-6")}

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-full border-2 border-line-strong bg-paper-raised px-5 py-3 shadow-md">
        <button type="button" disabled={busy || !dirty} onClick={() => void save()} className="rounded-full bg-matcha px-6 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">{busy ? "Saving…" : "Save changes"}</button>
        <span className="text-sm text-ink-muted" role="status" aria-live="polite">{msg ?? (dirty ? "You have unsaved changes." : "Everything is saved.")}</span>
      </div>
    </div>
  );
}
