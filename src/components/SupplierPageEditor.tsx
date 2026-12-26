"use client";

import Link from "@/i18n/Link";
import { BusyNotice } from "@/components/BusyNotice";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ProductsPanel } from "@/components/ProductsPanel";
import { AutoFillWithClaude } from "@/components/AutoFillWithClaude";
import { SortableCards, type Card } from "@/components/SortableCards";
import { SUPPLIER_SECTIONS, sectionOrder, type SupplierSection } from "@/lib/section-order";
import { OK_IMAGE, shrinkImage, shrinkLogo } from "@/lib/image-upload";
import { isVideoSrc, VIDEO_TYPE, videoExt, MB } from "@/lib/media-kind";
import { DemoCtx, useSb } from "@/lib/demo";
import { DEMO_SUPPLIER } from "@/lib/demo-supplier-data";
import { cafeMediaUrl } from "@/lib/cafe-owner-page";
import { toCents } from "@/lib/pay-money";
import { MAX_CERTIFICATES, SUPPLIER_NETWORKS, SUPPLIER_TERMS, sampleLine, type SupplierCertificate, type SupplierFile, type SupplierPage, type SupplierPhoto } from "@/lib/supplier-owner-page";

// The wholesaler's editor: the business profile a supplier customises (logo, cover photo, about, ordering terms, contact and links, photos, catalog files, products).
// It is the wholesale twin of the café page editor. Everything saved appears on the supplier's /wholesale/<slug> page (supabase/supplier_pages.sql).
type Owned = { slug: string; name: string; catalog?: boolean; details?: boolean };
const box = "rounded-sm border-2 border-line bg-paper-raised p-5";
const h2 = "font-mono text-xs uppercase tracking-[0.2em] text-forest";
const input = "mt-1 w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink focus:border-matcha focus:outline-none";
const lbl = "block text-sm text-ink-muted";
const pill = "inline-block cursor-pointer rounded-full border border-line-strong bg-paper px-4 py-2 text-sm text-ink hover:bg-matcha-soft";
const BLANK = (slug: string): SupplierPage => ({ slug, tagline: null, bio: null, logo_path: null, cover_path: null, minimum_order: null, samples: null, shipping: null, certifications: null, private_label: null, pricing: null, customers: null, phone: null, public_email: null, website_url: null, order_url: null, links: {} });

export function SupplierPageEditor() {
  const supabase = useSb();
  const demo = useContext(DemoCtx);
  const { user, ready, signIn } = useAuth();
  const uid = user?.id ?? null;
  const [stamp, setStamp] = useState(() => Date.now());   // a fresh address for "view my page", so the owner never lands on an older cached copy
  const [owned, setOwned] = useState<Owned[] | null>(null);
  const [sup, setSup] = useState<Owned | null>(null);
  const [page, setPage] = useState<SupplierPage | null>(null);
  const [priceTxt, setPriceTxt] = useState("");
  const priceFor = useRef<string | null>(null);
  useEffect(() => {   // show the saved sample price once when the page loads
    if (page && priceFor.current !== page.slug) { priceFor.current = page.slug; setPriceTxt(page.sample_price_cents ? (page.sample_price_cents / 100).toFixed(2) : ""); }
  }, [page]);
  const [photos, setPhotos] = useState<SupplierPhoto[]>([]);
  const [files, setFiles] = useState<SupplierFile[]>([]);
  const [fileLabel, setFileLabel] = useState("Catalog");
  const [certName, setCertName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [prodKey, setProdKey] = useState(0);   // remounts the products list after the catalogue reader adds some
  const orderQueue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!uid) return;
    let live = true;
    (async () => {
      const { data } = await supabase().from("supplier_owners").select("slug");
      const slugs = ((data ?? []) as { slug: string }[]).map((r) => r.slug);
      if (!slugs.length) return live && setOwned([]);
      const info = demo ? [{ slug: DEMO_SUPPLIER.slug, name: DEMO_SUPPLIER.name }] : (await fetch(`/api/suppliers/lookup?slugs=${slugs.join(",")}`).then((r) => r.json()).catch(() => [])) as Owned[];
      const list: Owned[] = slugs.map((slug) => info.find((x) => x.slug === slug) ?? { slug, name: "Your business" });
      if (live) { setOwned(list); setSup(list[0]); }
    })();
    return () => { live = false; };
  }, [uid, demo, supabase]);

  const load = useCallback(async (slug: string) => {
    const sb = supabase();
    const [p, ph, f] = await Promise.all([
      sb.from("supplier_pages").select("*").eq("slug", slug).maybeSingle(),
      sb.from("supplier_photos").select("id, path, caption, sort").eq("slug", slug).order("sort").order("created_at"),
      sb.from("supplier_files").select("id, path, label, kind, sort").eq("slug", slug).order("sort").order("created_at"),
    ]);
    setPage((p.data as SupplierPage | null) ?? BLANK(slug));
    setPhotos((ph.data ?? []) as SupplierPhoto[]);
    setFiles((f.data ?? []) as SupplierFile[]);
    setDirty(false);
  }, [supabase]);
  useEffect(() => { if (sup) void load(sup.slug); }, [sup, load]);

  if (!ready) return null;
  if (!user) return <button type="button" onClick={() => signIn("Sign in to edit your business page.")} className="rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper hover:bg-forest">Sign in</button>;
  if (owned === null) return <p className="text-sm text-ink-faint">Loading…</p>;
  if (owned.length === 0) {
    return (
      <p className="rounded-sm border-2 border-line bg-paper-raised p-5 text-ink-muted">
        Your wholesale account is approved, but it isn&apos;t linked to a listing in our wholesale directory yet. We&apos;ll link it shortly; if it has been a while, email us and we&apos;ll finish it.
        Until then you can add products below.
        <span className="mt-4 block"><ProductsPanel title="Products you sell" /></span>
      </p>
    );
  }
  if (!sup || !page) return <p className="text-sm text-ink-faint">Loading…</p>;
  const set = <K extends keyof SupplierPage>(k: K, v: SupplierPage[K]) => { setPage((p) => (p ? { ...p, [k]: v } : p)); setDirty(true); setMsg(null); };
  const clean = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

  const revalidate = async () => {
    setStamp(Date.now());
    const { data } = await supabase().auth.getSession();
    const token = data.session?.access_token;
    if (token) await fetch("/api/revalidate-supplier", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ slug: sup.slug }) }).catch(() => {});
  };

  // A new card order saves by itself; writes queue up so the last move is the one that sticks.
  const saveOrder = (next: SupplierSection[]) => {
    setPage((p) => (p ? { ...p, section_order: next } : p));
    orderQueue.current = orderQueue.current.then(async () => {
      const { error } = await supabase().from("supplier_pages").upsert({ slug: sup.slug, section_order: next }, { onConflict: "slug" });
      if (error) return setMsg("The new order didn't save. Please try again.");
      await revalidate();
      setMsg(dirty ? "Order saved. You still have unsaved changes." : "Order saved. Your public page updates within about 5 minutes.");
    });
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const https = /^https:\/\/\S+$/;
    for (const [k, v] of [["Website", page.website_url], ["Apply or order link", page.order_url], ...Object.entries(page.links)] as [string, string | null][]) {
      if (v && v.trim() && !https.test(v.trim())) { setBusy(false); return setMsg(`${k}: the link must start with https://`); }
    }
    if (page.sample_policy === 'paid' && !page.sample_price_cents) { setBusy(false); return setMsg('Paid samples: enter the price of one sample, between $0.50 and $100.'); }
    const links: Record<string, string> = {};
    for (const [k, v] of Object.entries(page.links)) if (v && v.trim()) links[k] = v.trim();
    const row = {
      slug: sup.slug, tagline: clean(page.tagline), bio: clean(page.bio), minimum_order: clean(page.minimum_order), samples: page.sample_policy ? sampleLine(page) : clean(page.samples), sample_policy: page.sample_policy ?? null, sample_size: page.sample_policy && page.sample_policy !== 'none' ? clean(page.sample_size ?? null) : null, sample_price_cents: page.sample_policy === 'paid' ? (page.sample_price_cents ?? null) : null, sample_note: clean(page.sample_note ?? null), shipping: clean(page.shipping),
      certifications: clean(page.certifications), private_label: clean(page.private_label), pricing: clean(page.pricing), customers: clean(page.customers), lead_time: clean(page.lead_time ?? null), availability: clean(page.availability ?? null),
      phone: clean(page.phone), public_email: clean(page.public_email), website_url: clean(page.website_url), order_url: clean(page.order_url), links,
    };
    const { error } = await supabase().from("supplier_pages").upsert(row, { onConflict: "slug" });
    if (error) { setBusy(false); return setMsg("Something in the form isn't valid (check the email, phone and links), or it didn't save. Please try again."); }
    await revalidate();
    setBusy(false);
    setDirty(false);
    setMsg("Saved. Your public page updates within about 5 minutes.");
  };

  const put = async (body: Blob, ext: string, type: string): Promise<string | null> => {
    const path = `${sup.slug}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase().storage.from("cafe-media").upload(path, body, { contentType: type, upsert: false });
    if (error) { setMsg("The upload didn't go through. Try a smaller file."); return null; }
    return path;
  };
  const rm = (path: string | null | undefined) => (path ? supabase().storage.from("cafe-media").remove([path]).catch(() => {}) : undefined);

  const setImage = async (kind: "logo" | "cover", file: File | undefined) => {
    if (!file) return;
    if (!OK_IMAGE.test(file.type)) return setMsg("Use a JPEG, PNG or WebP picture.");
    setBusy(true);
    setMsg(null);
    try {
      const body = kind === "logo" ? await shrinkLogo(file) : await shrinkImage(file, 1800);
      const path = await put(body, kind === "logo" ? "png" : "jpg", kind === "logo" ? "image/png" : "image/jpeg");
      if (path) {
        const col = kind === "logo" ? "logo_path" : "cover_path";
        const old = page[col];
        const { error } = await supabase().from("supplier_pages").upsert({ slug: sup.slug, [col]: path }, { onConflict: "slug" });
        if (error) { await rm(path); setMsg("That didn't save. Please try again."); }
        else { setPage({ ...page, [col]: path }); await rm(old); await revalidate(); setMsg(kind === "logo" ? "Logo saved." : "Cover photo saved."); }
      }
    } catch { setMsg("That picture couldn't be read. Try a JPEG or PNG."); }
    setBusy(false);
  };
  const clearImage = async (kind: "logo" | "cover") => {
    const col = kind === "logo" ? "logo_path" : "cover_path";
    const old = page[col];
    if (!old) return;
    setBusy(true);
    const { error } = await supabase().from("supplier_pages").upsert({ slug: sup.slug, [col]: null }, { onConflict: "slug" });
    if (!error) { setPage({ ...page, [col]: null }); await rm(old); await revalidate(); }
    setBusy(false);
  };

  const addPhotos = async (list: FileList | null) => {
    if (!list || !list.length) return;
    setBusy(true);
    setMsg(null);
    for (const file of [...list].slice(0, 16 - photos.length)) {
      const vid = VIDEO_TYPE.test(file.type);
      if (!vid && !OK_IMAGE.test(file.type)) { setMsg("Use JPEG, PNG or WebP pictures, or MP4 or WebM videos."); break; }
      if (vid && file.size > 50 * MB) { setMsg("That video is over 50 MB. Trim it or export it smaller."); break; }
      const path = vid ? await put(file, videoExt(file.type), file.type) : await put(await shrinkImage(file, 1800), "jpg", "image/jpeg");
      if (!path) break;
      const { data, error } = await supabase().from("supplier_photos").insert({ slug: sup.slug, path, sort: photos.length }).select("id, path, caption, sort").single();
      if (error || !data) { await rm(path); setMsg("You can add up to 16 photos."); break; }
      setPhotos((p) => [...p, data as SupplierPhoto]);
    }
    await revalidate();
    setBusy(false);
  };
  const delPhoto = async (p: SupplierPhoto) => {
    setBusy(true);
    const { error } = await supabase().from("supplier_photos").delete().eq("id", p.id);
    if (!error) { setPhotos((l) => l.filter((x) => x.id !== p.id)); await rm(p.path); await revalidate(); }
    setBusy(false);
  };

  const certs = page.certificates ?? [];
  const saveCerts = async (next: SupplierCertificate[]) => {
    const { error } = await supabase().from("supplier_pages").upsert({ slug: sup.slug, certificates: next }, { onConflict: "slug" });
    if (error) return false;
    setPage((p) => (p ? { ...p, certificates: next } : p));
    await revalidate();
    return true;
  };
  const addCerts = async (list: FileList | null) => {
    if (!list || !list.length) return;
    setBusy(true);
    setMsg(null);
    let next = certs, note = "Certificate saved. It shows at the top of your page within about 5 minutes.";
    for (const file of [...list]) {
      if (next.length >= MAX_CERTIFICATES) { note = `You can add up to ${MAX_CERTIFICATES} certificates.`; break; }
      const isPdf = file.type === "application/pdf";
      if (!isPdf && !OK_IMAGE.test(file.type)) { note = "Certificates must be a JPEG, PNG or WebP picture, or a PDF."; break; }
      if (isPdf && file.size > 8 * 1024 * 1024) { note = "That PDF is over 8 MB. Try a smaller one."; break; }
      let path: string | null;
      try { path = isPdf ? await put(file, "pdf", "application/pdf") : await put(await shrinkImage(file, 2000), "jpg", "image/jpeg"); }
      catch { note = "That picture couldn't be read. Try a JPEG or PNG."; break; }
      if (!path) { note = "The upload didn't go through. Try a smaller file."; break; }
      const name = (list.length === 1 && certName.trim()) || file.name.replace(/\.[^.]+$/, "").trim() || "Certificate";
      const grown = [...next, { path, name: name.slice(0, 60) }];
      if (!(await saveCerts(grown))) { await rm(path); note = "That didn't save. Please try again."; break; }
      next = grown;
    }
    setCertName("");
    setMsg(note);
    setBusy(false);
  };
  const delCert = async (c: SupplierCertificate) => {
    setBusy(true);
    if (await saveCerts(certs.filter((x) => x.path !== c.path))) await rm(c.path);
    else setMsg("That didn't save. Please try again.");
    setBusy(false);
  };

  const addFile = async (file: File | undefined) => {
    if (!file) return;
    const isPdf = file.type === "application/pdf";
    if (!isPdf && !OK_IMAGE.test(file.type)) return setMsg("Catalog files must be a PDF or a picture.");
    if (isPdf && file.size > 8 * 1024 * 1024) return setMsg("That PDF is over 8 MB. Try a smaller one.");
    setBusy(true);
    setMsg(null);
    const path = isPdf ? await put(file, "pdf", "application/pdf") : await put(await shrinkImage(file, 1800), "jpg", "image/jpeg");
    if (path) {
      const { data, error } = await supabase().from("supplier_files").insert({ slug: sup.slug, path, label: fileLabel.trim().slice(0, 60) || "Catalog", kind: isPdf ? "pdf" : "image", sort: files.length }).select("id, path, label, kind, sort").single();
      if (error || !data) { await rm(path); setMsg("You can add up to 8 files."); }
      else { setFiles((l) => [...l, data as SupplierFile]); await revalidate(); }
    }
    setBusy(false);
  };
  const delFile = async (f: SupplierFile) => {
    setBusy(true);
    const { error } = await supabase().from("supplier_files").delete().eq("id", f.id);
    if (!error) { setFiles((l) => l.filter((x) => x.id !== f.id)); await rm(f.path); await revalidate(); }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-6">
      <BusyNotice show={busy} />
      <div className={`${box} flex flex-wrap items-center gap-3`}>
        <div>
          <p className={h2}>Your listing</p>
          <p className="mt-1 font-display text-xl font-semibold text-ink">{sup.name}</p>
        </div>
        <Link href={`/wholesale/${sup.slug}?v=${stamp}`} className="ml-auto w-full rounded-full bg-matcha px-6 py-3 text-center text-base font-medium text-paper shadow-sm hover:bg-forest sm:w-auto">View my public page</Link>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <section className={box} aria-labelledby="sl-h">
        <h2 id="sl-h" className={h2}>Logo</h2>
        <p className="mt-1 text-sm text-ink-muted">Shown next to your name. A square or round logo with a transparent background (PNG) looks best. We shrink it to 512 px.</p>
        {page.logo_path && (
          // eslint-disable-next-line @next/next/no-img-element -- supplier logo
          <img src={cafeMediaUrl(page.logo_path)} alt="Your logo" className="mt-3 h-24 w-24 rounded-md border border-line bg-paper object-contain p-1" />
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className={`${pill} ${busy ? "pointer-events-none opacity-60" : ""}`}>
            {page.logo_path ? "Change logo" : "Upload your logo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { void setImage("logo", e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          {page.logo_path && <button type="button" disabled={busy} onClick={() => void clearImage("logo")} className="text-sm text-ink-muted underline hover:text-ink disabled:opacity-50">Remove logo</button>}
        </div>
      </section>

      <section className={box} aria-labelledby="sce-h">
        <h2 id="sce-h" className={h2}>Certificates</h2>
        <p className="mt-1 text-sm text-ink-muted">Organic, JAS, food safety, lab results. Pictures or PDFs, up to {MAX_CERTIFICATES}. They show at the top of your page as soon as you add them. Cover any private details first, because anyone can open them.</p>
        {certs.length > 0 && (
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {certs.map((c) => (
              <li key={c.path} className="flex flex-col gap-2">
                <a href={cafeMediaUrl(c.path)} target="_blank" rel="noopener noreferrer" className="block">
                  {c.path.endsWith(".pdf") ? (
                    <span className="flex h-32 items-center justify-center rounded-sm border border-line bg-paper font-mono text-sm text-forest">PDF</span>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- certificate picture
                    <img src={cafeMediaUrl(c.path)} alt={c.name} className="h-32 w-full rounded-sm border border-line bg-paper object-contain p-1" />
                  )}
                </a>
                <p className="break-words text-sm text-ink">{c.name}</p>
                <button type="button" disabled={busy} onClick={() => void delCert(c)} className="self-start text-sm text-ink-muted underline hover:text-ink disabled:opacity-50">Remove</button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className={lbl}>Name it<input maxLength={60} value={certName} onChange={(e) => setCertName(e.target.value)} placeholder="e.g. JAS Organic 2026" className={`${input} !mt-0 w-56`} /></label>
          <label className={`${pill} ${busy || certs.length >= MAX_CERTIFICATES ? "pointer-events-none opacity-60" : ""}`}>
            Upload certificates
            <input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { void addCerts(e.target.files); e.target.value = ""; }} />
          </label>
        </div>
      </section>

      </div>

      <AutoFillWithClaude
        kind="supplier"
        id={sup.slug}
        current={page as unknown as Record<string, unknown>}
        productsLabel="Products you sell"
        photoRoom={Math.max(0, 16 - photos.length)}
        onMediaAdded={async () => { const { data } = await supabase().from("supplier_photos").select("id, path, caption, sort").eq("slug", sup.slug).order("sort").order("created_at"); setPhotos((data ?? []) as SupplierPhoto[]); }}
        onApply={(f) => { setPage((p) => (p ? ({ ...p, ...f } as SupplierPage) : p)); setDirty(true); }}
        onProductsAdded={() => setProdKey((k) => k + 1)}
      />

      <section className={box} aria-labelledby="sc-h">
        <h2 id="sc-h" className={h2}>Cover photo</h2>
        <p className="mt-1 text-sm text-ink-muted">The big picture at the top of your page. Wide photos (about 3:1) look best.</p>
        {page.cover_path && (
          // eslint-disable-next-line @next/next/no-img-element -- supplier cover photo
          <img src={cafeMediaUrl(page.cover_path)} alt="Your cover" className="mt-3 h-40 w-full rounded-sm border border-line object-cover sm:h-56" />
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className={`${pill} ${busy ? "pointer-events-none opacity-60" : ""}`}>
            {page.cover_path ? "Change cover photo" : "Upload a cover photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { void setImage("cover", e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          {page.cover_path && <button type="button" disabled={busy} onClick={() => void clearImage("cover")} className="text-sm text-ink-muted underline hover:text-ink disabled:opacity-50">Remove cover photo</button>}
        </div>
      </section>

      <p className="rounded-md border-2 border-matcha bg-matcha-soft px-4 py-3 text-sm text-forest">To change the order of the cards on your public page, drag a card by its dotted bar, or use <strong>Up</strong> and <strong>Down</strong>. The new order saves by itself.</p>

      <SortableCards gap="gap-6" order={sectionOrder(page.section_order, SUPPLIER_SECTIONS)} onOrder={saveOrder} cards={{
          about: { label: "About your business", node: (
<section className={box} aria-labelledby="sa-h">
        <h2 id="sa-h" className={h2}>About your business</h2>
        <label className={lbl}>Tagline (one line under your name)<input maxLength={140} value={page.tagline ?? ""} onChange={(e) => set("tagline", e.target.value)} placeholder="Single-origin Japanese matcha for cafés and brands" className={input} /></label>
        <label className={`${lbl} mt-3`}>Your story (up to 2,500 characters)<textarea rows={6} maxLength={2500} value={page.bio ?? ""} onChange={(e) => set("bio", e.target.value)} className={input} /></label>
      </section>
          ) },
          terms: { label: "Ordering terms", node: (
<section className={box} aria-labelledby="st-h">
        <h2 id="st-h" className={h2}>Ordering terms</h2>
        <p className="mt-1 text-sm text-ink-muted">What a buyer wants to know before they write to you. Leave blank anything you don&apos;t want to state.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {SUPPLIER_TERMS.filter((t) => t.key !== "samples").map((t) => (
            <label key={t.key} className={lbl}>{t.label}<input maxLength={300} value={(page[t.key] as string | null) ?? ""} onChange={(e) => set(t.key, e.target.value as never)} placeholder={t.hint} className={input} /></label>
          ))}
        </div>
        <div className="mt-5 rounded-sm border border-line bg-paper p-4">
          <p className={h2}>Samples</p>
          <p className="mt-1 text-sm text-ink-muted">Cafés see this on your page and before they ask. Prices are in US dollars.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className={lbl}>Do you send samples?
              <select value={page.sample_policy ?? ""} onChange={(e) => set("sample_policy", (e.target.value || null) as SupplierPage["sample_policy"])} className={input}>
                <option value="">Not stated</option>
                <option value="free">Yes, free</option>
                <option value="paid">Yes, for a price</option>
                <option value="none">Not at the moment</option>
              </select>
            </label>
            {(page.sample_policy === "free" || page.sample_policy === "paid") && (
              <label className={lbl}>What is in a sample
                <input maxLength={60} value={page.sample_size ?? ""} onChange={(e) => set("sample_size", e.target.value)} placeholder="e.g. 30 g of each grade" className={input} />
              </label>
            )}
            {page.sample_policy === "paid" && (
              <label className={lbl}>Price of one sample (USD)
                <input inputMode="decimal" value={priceTxt} onChange={(e) => { setPriceTxt(e.target.value); const c = toCents(e.target.value.replace(/^\$/, "")); set("sample_price_cents", c && c >= 50 && c <= 10000 ? c : null); }} placeholder="12.00" className={input} />
              </label>
            )}
          </div>
          <label className={`${lbl} mt-3`}>Anything else about samples (optional)
            <input maxLength={200} value={page.sample_note ?? ""} onChange={(e) => set("sample_note", e.target.value)} placeholder="e.g. shipping included; cafés only; refunded on a first order" className={input} />
          </label>
          {page.sample_policy === "paid" && (
            <div className="mt-4 rounded-sm border border-line bg-paper-raised p-3 text-sm leading-relaxed text-ink-muted">
              <p className="font-medium text-ink">How you get paid for a sample</p>
              <p className="mt-1">When a café asks for a sample, use &ldquo;Send a quote&rdquo; in the conversation: the sample box is ticked for you and your price is filled in. There are two ways to be paid.</p>
              <ul className="mt-2 list-disc pl-5">
                <li><strong className="text-ink">Through MatchaDB:</strong> connect Stripe under Payments on your <Link href="/business" className="underline">business page</Link>. The café pays by card and the money goes to your Stripe account.</li>
                <li><strong className="text-ink">Another way:</strong> type your own payment instructions (an invoice, PayPal, a bank transfer) on the quote. The café sees them only on that quote, never on your public page.</li>
              </ul>
              <p className="mt-2">There is no MatchaDB fee on samples (up to $100 of goods, three per café).</p>
            </div>
          )}
        </div>
      </section>
          ) },
          products: { label: "Products you sell", node: <ProductsPanel key={prodKey} title="Products you sell" /> },
          photos: { label: "Photos", node: (
<section className={box} aria-labelledby="sp-h">
        <h2 id="sp-h" className={h2}>Photos</h2>
        <p className="mt-1 text-sm text-ink-muted">Your farm, your mill, your packaging, your team. Up to 16 photos or short videos (videos up to 50 MB). They save as soon as you add them.</p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-3">
          {photos.map((p) => (
            <li key={p.id} className="flex flex-col gap-2">
              {isVideoSrc(p.path)
                ? <video src={`${cafeMediaUrl(p.path)}#t=0.1`} preload="metadata" muted controls playsInline className="h-40 w-full rounded-sm border border-line bg-black object-cover" />
                // eslint-disable-next-line @next/next/no-img-element -- supplier photo
                : <img src={cafeMediaUrl(p.path)} alt={p.caption ?? "Photo"} className="h-40 w-full rounded-sm border border-line object-cover" />}
              <button type="button" disabled={busy} onClick={() => void delPhoto(p)} className="self-start text-sm text-ink-muted underline hover:text-ink disabled:opacity-50">Remove</button>
            </li>
          ))}
        </ul>
        <label className={`${pill} mt-3 ${busy || photos.length >= 16 ? "pointer-events-none opacity-60" : ""}`}>
          Add photos or videos
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" className="sr-only" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
        </label>
      </section>
          ) },
          files: { label: "Catalogs and price lists", node: (
<section className={box} aria-labelledby="sf-h">
        <h2 id="sf-h" className={h2}>Catalogs and price lists</h2>
        <p className="mt-1 text-sm text-ink-muted">PDFs or pictures buyers can open from your page: a catalog, a price list, a spec sheet. Up to 8, PDFs up to 8 MB.</p>
        <ul className="mt-3 flex flex-col gap-2">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-sm border border-line bg-paper px-3 py-2 text-sm">
              <a href={cafeMediaUrl(f.path)} target="_blank" rel="noopener noreferrer" className="text-matcha underline hover:text-forest">{f.label}</a>
              <span className="text-ink-faint">{f.kind === "pdf" ? "PDF" : "Picture"}</span>
              <button type="button" disabled={busy} onClick={() => void delFile(f)} className="ml-auto text-ink-muted underline hover:text-ink disabled:opacity-50">Remove</button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className={lbl}>Name it<input maxLength={60} value={fileLabel} onChange={(e) => setFileLabel(e.target.value)} className={`${input} !mt-0 w-48`} /></label>
          <label className={`${pill} ${busy || files.length >= 8 ? "pointer-events-none opacity-60" : ""}`}>
            Add a file
            <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { void addFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
      </section>
          ) },
          contact: { label: "Contact and links", node: (
<section className={box} aria-labelledby="sk-h">
        <h2 id="sk-h" className={h2}>Contact and links</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className={lbl}>Public email for buyers<input type="email" maxLength={120} value={page.public_email ?? ""} onChange={(e) => set("public_email", e.target.value)} className={input} /></label>
          <label className={lbl}>Phone<input maxLength={40} value={page.phone ?? ""} onChange={(e) => set("phone", e.target.value)} className={input} /></label>
          <label className={lbl}>Website<input maxLength={200} value={page.website_url ?? ""} onChange={(e) => set("website_url", e.target.value)} placeholder="https://" className={input} /></label>
          <label className={lbl}>Apply, wholesale or order link<input maxLength={200} value={page.order_url ?? ""} onChange={(e) => set("order_url", e.target.value)} placeholder="https://" className={input} /></label>
          {SUPPLIER_NETWORKS.map((n) => (
            <label key={n.key} className={lbl}>{n.label}<input maxLength={200} value={page.links[n.key] ?? ""} onChange={(e) => set("links", { ...page.links, [n.key]: e.target.value })} placeholder="https://" className={input} /></label>
          ))}
        </div>
      </section>
          ) },
          offer: { label: "Wholesale offer", node: <div className="rounded-md border-2 border-dashed border-line-strong bg-paper/60 px-4 py-6 text-center text-sm text-ink-faint">MatchaDB&apos;s summary of your wholesale offer shows here, written from your own website. Email us if something in it is out of date.</div> },
          ...(sup.catalog ? { catalog: { label: "Product catalog", node: <div className="rounded-md border-2 border-dashed border-line-strong bg-paper/60 px-4 py-6 text-center text-sm text-ink-faint">The products MatchaDB lists for your company show here.</div> } } : {}),
          ...(sup.details ? { details: { label: "Details and certifications", node: <div className="rounded-md border-2 border-dashed border-line-strong bg-paper/60 px-4 py-6 text-center text-sm text-ink-faint">The sourcing, order and certification details MatchaDB collected from your website show here.</div> } } : {}),
        } satisfies Partial<Record<SupplierSection, Card>>} />

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-4 rounded-full border-2 border-line-strong bg-paper-raised px-5 py-3 shadow-md">
        <button type="button" disabled={busy || !dirty} onClick={() => void save()} className="rounded-full bg-matcha px-8 py-2.5 text-base font-medium text-paper shadow-sm hover:bg-forest disabled:opacity-50">{busy ? "Saving…" : "Save changes"}</button>
        <p className="text-sm text-ink" role="status">{msg ?? (dirty ? "You have unsaved changes." : "Everything is saved.")}</p>
      </div>
    </div>
  );
}
