"use client";

import Link from "@/i18n/Link";
import { BusyNotice } from "@/components/BusyNotice";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useDemo, useSb } from "@/lib/demo";
import { shrinkImage, OK_IMAGE } from "@/lib/image-upload";
import { CULTIVARS, CURRENCIES, GRADES, ORIGINS, PRODUCT_COLUMNS, priceText, productPhotoUrl, type BusinessProduct } from "@/lib/business-products";

export type Product = BusinessProduct;
// A researched entry already in the product database for one of the owner's brands.
type Listed = { id: number; brand: string; name: string; price: number | null; currency: string | null; size: number | null; grade: string | null; cultivar: string | null; region: string | null; url: string | null };
type Form = { name: string; description: string; amount: string; currency: string; grams: string; url: string; photo_path: string | null; b2c: boolean; brand: string; grade: string; cultivar: string; region: string; link_name: string | null; oldPrice: string };
const BLANK: Form = { name: "", description: "", amount: "", currency: "USD", grams: "", url: "", photo_path: null, b2c: false, brand: "", grade: "", cultivar: "", region: "", link_name: null, oldPrice: "" };

// The owner's products, added once: each shows on the business page as soon as it is saved, and with "Add to B2C product inventory" on it is in
// the public product database at the same moment. Used inside the café page editor and on the wholesaler / brand business page.
export function ProductsPanel({ onChange, title = "Products you sell" }: { onChange?: (p: Product[]) => void; title?: string }) {
  const supabase = useSb();
  const demo = useDemo();
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [products, setProducts] = useState<Product[] | null>(null);
  const [form, setForm] = useState<Form>(BLANK);
  const [editing, setEditing] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);   // the café editor mounts a second, hidden copy, so no look-up by id
  const [mine, setMine] = useState<{ brands: string[]; listed: Listed[]; business: string }>({ brands: [], listed: [], business: "" });

  const load = useCallback(async () => {
    const { data, error } = await supabase().from("business_products").select(PRODUCT_COLUMNS).order("created_at");
    return error ? null : ((data as Product[]) ?? []);
  }, [supabase]);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    void load().then((list) => {
      if (!live || !list) return;
      setProducts(list);
      onChange?.(list);
    });
    return () => { live = false; };
    // onChange is a state setter from the parent; it is intentionally not a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, load]);

  // The brands this account's wholesale listing sells, and what the database already holds for them.
  useEffect(() => {
    if (!uid) return;
    let live = true;
    void (async () => {
      const [own, prof] = await Promise.all([supabase().from("supplier_owners").select("slug"), supabase().from("profiles").select("business_name").eq("id", uid).maybeSingle()]);
      const slugs = ((own.data ?? []) as { slug: string }[]).map((r) => r.slug);
      const business = (prof.data as { business_name?: string | null } | null)?.business_name ?? "";
      const found = slugs.length && !demo ? await fetch(`/api/products/brand?slugs=${slugs.join(",")}`).then((r) => r.json()).catch(() => null) : null;
      if (live) setMine({ brands: found?.brands ?? [], listed: found?.products ?? [], business });
    })();
    return () => { live = false; };
  }, [uid, supabase, demo]);

  if (!user || products === null) return null;
  const set = (list: Product[]) => { setProducts(list); onChange?.(list); };
  const input = "mt-1 w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink focus:border-matcha focus:outline-none";
  const lbl = "block text-sm text-ink-muted";
  const f = (patch: Partial<Form>) => setForm((x) => ({ ...x, ...patch }));
  const defaultBrand = mine.brands[0] ?? mine.business;
  // researched entries nobody has taken over yet
  const unlinked = mine.listed.filter((l) => !products.some((p) => p.link_name === l.name && p.brand === l.brand));

  // Tell the site to rebuild the pages this change shows on.
  async function refresh(brand: string | null, no?: number) {
    if (demo) return;
    const token = (await supabase().auth.getSession()).data.session?.access_token;
    if (token) await fetch("/api/revalidate-products", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ brand, no }) }).catch(() => {});
  }
  const reset = () => { setForm(BLANK); setEditing(null); };

  async function pickPhoto(file: File | undefined) {
    if (!file || !user) return;
    if (!OK_IMAGE.test(file.type)) return setMsg("Choose a JPG, PNG or WebP picture.");
    setBusy(true);
    setMsg(null);
    try {
      const blob = await shrinkImage(file, 1400);
      if (demo) f({ photo_path: URL.createObjectURL(blob) });
      else {
        const path = `${user.id}/product-${crypto.randomUUID()}.jpg`;
        const up = await supabase().storage.from("business-banners").upload(path, blob, { contentType: "image/jpeg", upsert: false });
        if (up.error) throw up.error;
        f({ photo_path: path });
      }
    } catch {
      setMsg("That picture could not be uploaded. Try a smaller one.");
    }
    setBusy(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const url = form.url.trim();
    if (url && !/^https:\/\/\S+$/.test(url)) return setMsg("The link must start with https://");
    const amount = form.amount.trim() ? Number(form.amount.trim().replace(",", ".")) : null;
    const grams = form.grams.trim() ? Number(form.grams.trim().replace(",", ".")) : null;
    if ((amount !== null && !(amount > 0)) || (grams !== null && !(grams > 0))) return setMsg("Price and size must be numbers above zero.");
    const brand = form.brand.trim() || defaultBrand.trim();
    if (form.b2c && brand.length < 2) return setMsg("Add the brand name this product is sold under.");
    setBusy(true);
    setMsg(null);
    const row = {
      name: form.name.trim(), description: form.description.trim(), url: url || null,
      price_amount: amount, currency: amount === null ? null : form.currency, size_grams: grams,
      price: amount === null ? form.oldPrice : priceText(amount, form.currency, grams),
      photo_path: form.photo_path, b2c: form.b2c, brand: brand || null, link_name: form.link_name,
      grade: form.grade || null, cultivar: form.cultivar.trim() || null, region: form.region || null,
    };
    const res = editing
      ? await supabase().from("business_products").update(row).eq("id", editing)
      : await supabase().from("business_products").insert({ user_id: user.id, ...row });
    if (res.error) setMsg(editing ? "Could not save that product." : "Could not add that product (60 is the limit).");
    else {
      // read back: the database says whether it is in the product database
      const list = await load();
      if (list) set(list);
      const before = products!.find((p) => p.id === editing);
      const now = list?.find((p) => (editing ? p.id === editing : !products!.some((o) => o.id === p.id)));
      reset();
      setMsg(now?.b2c_status === "approved" ? "Saved. It shows on your page and in the product database within about 5 minutes." : "Saved. It shows on your page within about 5 minutes.");
      if (before?.brand && before.brand !== row.brand) void refresh(before.brand, before.b2c_no);
      void refresh(row.brand, now?.b2c_no);
    }
    setBusy(false);
  }
  async function remove(p: Product) {
    if (!window.confirm(`Remove "${p.name}" from your page${p.b2c_live ? " and from the product database" : ""}?`)) return;
    const { error } = await supabase().from("business_products").delete().eq("id", p.id);
    if (error) return setMsg("Could not remove that product.");
    set(products!.filter((x) => x.id !== p.id));
    if (editing === p.id) reset();
    void refresh(p.brand, p.b2c_no);
  }
  const toForm = () => formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  const edit = (p: Product) => {
    setEditing(p.id);
    setMsg(null);
    setForm({
      name: p.name, description: p.description, url: p.url ?? "", amount: p.price_amount != null ? String(Number(p.price_amount)) : "", currency: p.currency ?? "USD", grams: p.size_grams != null ? String(Number(p.size_grams)) : "",
      photo_path: p.photo_path ?? null, b2c: !!p.b2c, brand: p.brand ?? "", grade: p.grade ?? "", cultivar: p.cultivar ?? "", region: p.region ?? "", link_name: p.link_name ?? null, oldPrice: p.price ?? "",
    });
    toForm();
  };
  // Take over a researched database entry: start from what the database shows, so nothing is typed twice or duplicated.
  const takeOver = (l: Listed) => {
    setEditing(null);
    setMsg(null);
    const known = (v: string | null, list: readonly string[]) => (v ? list.find((x) => x.toLowerCase() === v.toLowerCase()) ?? "" : "");
    setForm({
      ...BLANK, name: l.name.slice(0, 100), brand: l.brand, link_name: l.name, b2c: true, url: l.url?.startsWith("https://") && l.url.length <= 200 ? l.url : "",
      amount: l.price != null ? String(l.price) : "", currency: known(l.currency, CURRENCIES) || "USD", grams: l.size != null ? String(l.size) : "",
      grade: known(l.grade, GRADES), cultivar: l.cultivar ?? "", region: known(l.region, ORIGINS),
    });
    toForm();
  };

  return (
    <section className="rounded-sm border-2 border-line bg-paper-raised p-5" aria-label={title}>
      <BusyNotice show={busy} />
      <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{title} ({products.length})</h2>
      <p className="mt-1 text-sm text-ink-muted">Add each product once. It shows on your page straight away; switch on &ldquo;Add to B2C product inventory&rdquo; to list it for shoppers too.</p>
      {products.length > 0 && (
        <ul className="mt-3 flex flex-col gap-3">
          {products.map((p) => {
            return (
              <li key={p.id} className="flex gap-3 rounded-sm border border-line bg-paper px-4 py-3 text-sm">
                {p.photo_path && (
                  // eslint-disable-next-line @next/next/no-img-element -- the owner's own product photo from storage
                  <img src={productPhotoUrl(p.photo_path)} alt="" className="h-16 w-16 shrink-0 rounded-sm border border-line object-cover" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium text-ink">{p.name}</span>
                    {p.price && <span className="tabular-nums text-ink-muted">{p.price}</span>}
                  </p>
                  {p.description && <p className="mt-1 whitespace-pre-line text-ink-muted">{p.description}</p>}
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full border border-line-strong px-2.5 py-0.5 text-ink-muted">On your page</span>
                    {p.b2c_status === "approved" && <span className="rounded-full border border-matcha bg-matcha-soft px-2.5 py-0.5 font-medium text-forest">In the product database</span>}
                    {p.b2c_status === "declined" && <span className="rounded-full border border-red-700 bg-red-100 px-2.5 py-0.5 font-medium text-red-900">Removed from the database by MatchaDB</span>}
                  </p>
                  <p className="mt-2 flex gap-4 text-xs">
                    <button type="button" onClick={() => edit(p)} className="text-matcha underline hover:text-forest">Edit</button>
                    <button type="button" onClick={() => void remove(p)} className="text-ink-muted underline hover:text-ink">Delete</button>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {unlinked.length > 0 && (
        <div className="mt-4 rounded-sm border-2 border-gold/50 bg-gold-soft p-4">
          <p className="text-sm font-medium text-ink">Already in the product database ({unlinked.length})</p>
          <p className="mt-1 text-xs text-ink-muted">We researched these. Take one over to keep it up to date yourself instead of adding it twice.</p>
          <ul className="mt-2 flex max-h-56 flex-col divide-y divide-line overflow-y-auto rounded-sm border border-line bg-paper-raised">
            {unlinked.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <Link href={`/products/${l.id}`} target="_blank" className="min-w-0 text-ink underline decoration-line-strong underline-offset-2 hover:text-matcha">{l.name}</Link>
                <button type="button" onClick={() => takeOver(l)} className="rounded-full border border-matcha px-3 py-1 text-xs font-medium text-matcha hover:bg-matcha-soft">Edit this one</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <form ref={formRef} onSubmit={save} className="mt-4 flex max-w-xl scroll-mt-24 flex-col gap-3">
        <p className="text-sm font-medium text-ink">{editing ? "Edit product" : form.link_name ? "Update the database listing" : "Add a product"}</p>
        <label className={lbl}>Product name<input required minLength={2} maxLength={100} value={form.name} onChange={(e) => f({ name: e.target.value })} className={input} /></label>
        <label className={lbl}>About this product<textarea maxLength={800} rows={3} value={form.description} onChange={(e) => f({ description: e.target.value })} className={input} /></label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={lbl}>Price<input inputMode="decimal" maxLength={12} value={form.amount} onChange={(e) => f({ amount: e.target.value })} placeholder={form.oldPrice || "29.90"} className={input} /></label>
          <label className={lbl}>Currency<select value={form.currency} onChange={(e) => f({ currency: e.target.value })} className={input}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className={lbl}>Size in grams<input inputMode="decimal" maxLength={9} value={form.grams} onChange={(e) => f({ grams: e.target.value })} placeholder="30" className={input} /></label>
        </div>
        <label className={lbl}>Link to buy or learn more<input maxLength={200} value={form.url} onChange={(e) => f({ url: e.target.value })} placeholder="https://" className={input} /></label>
        <div className="text-sm text-ink-muted">
          <span className="block">Your photo of the product</span>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            {form.photo_path && (
              // eslint-disable-next-line @next/next/no-img-element -- preview of the owner's own picture
              <img src={productPhotoUrl(form.photo_path)} alt="" className="h-16 w-16 rounded-sm border border-line object-cover" />
            )}
            <label className="cursor-pointer rounded-full border border-matcha px-4 py-1.5 text-sm font-medium text-matcha hover:bg-matcha-soft">
              {form.photo_path ? "Change photo" : "Add photo"}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {form.photo_path && <button type="button" onClick={() => f({ photo_path: null })} className="text-xs underline hover:text-ink">Remove photo</button>}
          </div>
        </div>
        <div className={`rounded-md border-2 p-4 ${form.b2c ? "border-matcha bg-matcha-soft" : "border-line bg-paper"}`}>
          <div className="flex items-center gap-3 text-sm font-medium text-ink">
            <button type="button" role="switch" aria-checked={form.b2c} aria-label="Add to B2C product inventory" onClick={() => f({ b2c: !form.b2c, brand: form.brand || defaultBrand })}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-matcha ${form.b2c ? "bg-matcha" : "bg-line-strong"}`}>
              <span aria-hidden="true" className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${form.b2c ? "translate-x-5" : ""}`} />
            </button>
            <span>Add to B2C <Link href="/browse" target="_blank" className="text-matcha underline underline-offset-2 hover:text-forest">product inventory</Link></span>
          </div>
          <p className="mt-2 text-xs text-ink-muted">Shoppers can find it in our product database and on the brand&apos;s page, marked as provided by you. It goes live as soon as you save, and so do your changes.</p>
          {form.b2c && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className={lbl}>Brand name<input required minLength={2} maxLength={80} list="prod-brands" value={form.brand} onChange={(e) => f({ brand: e.target.value, link_name: null })} className={input} />
                <datalist id="prod-brands">{mine.brands.map((b) => <option key={b} value={b} />)}</datalist>
              </label>
              <label className={lbl}>Grade<select value={form.grade} onChange={(e) => f({ grade: e.target.value })} className={input}><option value="">Not stated</option>{GRADES.map((g) => <option key={g}>{g}</option>)}</select></label>
              <label className={lbl}>Cultivar<input maxLength={80} list="prod-cultivars" value={form.cultivar} onChange={(e) => f({ cultivar: e.target.value })} placeholder="e.g. Okumidori" className={input} />
                <datalist id="prod-cultivars">{CULTIVARS.map((c) => <option key={c} value={c} />)}</datalist>
              </label>
              <label className={lbl}>Where the tea is grown<select value={form.region} onChange={(e) => f({ region: e.target.value })} className={input}><option value="">Not stated</option>{ORIGINS.map((o) => <option key={o}>{o}</option>)}</select></label>
              {form.link_name && <p className="text-xs text-ink-muted sm:col-span-2">This replaces the details of the researched listing &ldquo;{form.link_name}&rdquo;.</p>}
            </div>
          )}
        </div>
        <div className="flex gap-3">
          <button type="submit" disabled={busy} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">{editing ? "Save changes" : form.link_name ? "Save update" : "Add product"}</button>
          {(editing || form.link_name) && <button type="button" onClick={reset} className="text-sm text-ink-muted underline hover:text-ink">Cancel</button>}
        </div>
        {msg && <p className="text-sm text-ink" role="status">{msg}</p>}
      </form>
    </section>
  );
}
