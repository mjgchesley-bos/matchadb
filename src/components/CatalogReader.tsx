"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useSb } from "@/lib/demo";
import { priceText } from "@/lib/business-products";
import { FIELD_LIMITS, type CatalogFound, type CatalogProduct } from "@/lib/catalog-read";
import { SUPPLIER_TERMS } from "@/lib/supplier-owner-page";

// "Read my catalogue" at the top of the wholesaler's dashboard. The owner gives any file (PDF, picture, Word, Excel, CSV, text) or a link; we read it
// (/api/suppliers/catalog-read) and show what we found, field by field. Nothing is saved until the owner ticks it and confirms: text fields land in the
// form below (still needing the usual Save), and products are added straight to "Products you sell".
const LABELS: Record<string, string> = { tagline: "Tagline", bio: "Your story", phone: "Phone", public_email: "Public email", ...Object.fromEntries(SUPPLIER_TERMS.map((t) => [t.key, t.label])) };
const ORDER = ["tagline", "bio", ...SUPPLIER_TERMS.map((t) => t.key as string), "phone", "public_email"];
const MB = 1024 * 1024;

export function CatalogReader({ slug, current, onFields, onProductsAdded }: {
  slug: string;
  current: Record<string, string | null | undefined>;
  onFields: (f: Record<string, string>) => void;
  onProductsAdded: () => void;
}) {
  const supabase = useSb();
  const { user } = useAuth();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [found, setFound] = useState<CatalogFound | null>(null);
  const [pickF, setPickF] = useState<Record<string, boolean>>({});
  const [pickP, setPickP] = useState<boolean[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const read = async (file?: File | null) => {
    setMsg(null);
    if (file && file.size > 4 * MB) return setMsg("That file is over 4 MB. Please upload a smaller one or split it.");
    if (!file && !/^https?:\/\/\S+$/.test(link.trim())) return setMsg("Choose a file, or paste a web address that starts with https://");
    setBusy(true);
    try {
      const { data } = await supabase().auth.getSession();
      const token = data.session?.access_token;
      const fd = new FormData();
      fd.set("slug", slug);
      if (file) fd.set("file", file); else fd.set("url", link.trim());
      const r = await fetch("/api/suppliers/catalog-read", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; found?: CatalogFound; error?: string };
      if (!j.ok || !j.found) { setFound(null); return setMsg(j.error ?? "We couldn't read that. You can type the details in below."); }
      const f = j.found;
      setFound(f);
      // a field is ticked by default when yours is empty; when you already have text there it starts unticked so nothing is replaced by accident
      setPickF(Object.fromEntries(ORDER.filter((k) => f[k as keyof CatalogFound]).map((k) => [k, !(current[k] ?? "").trim()])));
      setPickP((f.products ?? []).map(() => true));
    } catch { setMsg("Something went wrong reading that. Please try again."); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const apply = async () => {
    if (!found || !user) return;
    setBusy(true);
    setMsg(null);
    const fields: Record<string, string> = {};
    for (const k of ORDER) if (pickF[k] && found[k as keyof CatalogFound]) fields[k] = String(found[k as keyof CatalogFound]);
    const chosen = (found.products ?? []).filter((_, i) => pickP[i]);
    let added = 0;
    for (const p of chosen) {
      const { error } = await supabase().from("business_products").insert({
        user_id: user.id, name: p.name, description: p.description ?? "", url: null, price_amount: p.amount ?? null, currency: p.amount ? p.currency ?? "USD" : null,
        size_grams: p.grams ?? null, price: p.amount ? priceText(p.amount, p.currency ?? "USD", p.grams ?? null) : "", photo_path: null, b2c: false, brand: null, link_name: null,
        grade: p.grade ?? null, cultivar: p.cultivar ?? null, region: p.region ?? null,
      });
      if (error) break;
      added++;
    }
    if (Object.keys(fields).length) onFields(fields);
    if (added) onProductsAdded();
    setBusy(false);
    setFound(null);
    setMsg(`${Object.keys(fields).length ? `${Object.keys(fields).length} field${Object.keys(fields).length === 1 ? "" : "s"} filled in below (press Save to publish them). ` : ""}${chosen.length ? `${added} of ${chosen.length} product${chosen.length === 1 ? "" : "s"} added to Products you sell.` : ""}`.trim() || "Nothing was selected.");
  };

  const box = "rounded-sm border-2 border-matcha bg-matcha-soft p-5";
  const fieldKeys = found ? ORDER.filter((k) => found[k as keyof CatalogFound]) : [];
  const prods: CatalogProduct[] = found?.products ?? [];
  const nothing = !Object.values(pickF).some(Boolean) && !pickP.some(Boolean);
  return (
    <section className={box} aria-labelledby="cr-h">
      <h2 id="cr-h" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Fill in your profile from a file</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Upload your catalogue, price list, brochure or spec sheet (PDF, picture, Word, Excel, CSV or text, up to 4 MB), or paste a link to a page. We read it and suggest your tagline, story,
        ordering terms, certifications, contact details and products. You see every suggestion and choose what to keep; nothing goes on your page until you confirm and save.
        The file is read once to fill this in and isn&apos;t stored.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className={`inline-block cursor-pointer rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {busy ? "Reading…" : "Choose a file"}
          <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.docx,.xlsx,.csv,.txt,.md,.html,.htm,application/pdf,image/*" className="sr-only" onChange={(e) => { void read(e.target.files?.[0]); }} />
        </label>
        <span className="text-sm text-ink-faint">or</span>
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://yourcompany.com/wholesale" aria-label="Link to read" className="min-w-0 flex-1 rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink focus:border-matcha focus:outline-none sm:max-w-sm" />
        <button type="button" disabled={busy || !link.trim()} onClick={() => void read(null)} className="rounded-full border border-line-strong bg-paper px-4 py-2 text-sm text-ink hover:bg-paper-raised disabled:opacity-50">Read link</button>
      </div>
      {msg && <p role="status" className="mt-3 text-sm text-forest">{msg}</p>}
      {found && (
        <div className="mt-4 rounded-sm border border-line bg-paper p-4">
          <p className="text-sm font-medium text-ink">Here&apos;s what we found. Tick what you want to use.</p>
          {fieldKeys.length > 0 && (
            <ul className="mt-3 space-y-3">
              {fieldKeys.map((k) => {
                const v = String(found[k as keyof CatalogFound]);
                const has = (current[k] ?? "").trim();
                return (
                  <li key={k} className="text-sm">
                    <label className="flex items-start gap-3">
                      <input type="checkbox" checked={!!pickF[k]} onChange={(e) => setPickF({ ...pickF, [k]: e.target.checked })} className="mt-1 h-4 w-4 accent-matcha" />
                      <span className="min-w-0">
                        <span className="font-medium text-ink">{LABELS[k] ?? k}</span>
                        {has && <span className="ml-2 text-xs text-ink-faint">(replaces what you have now)</span>}
                        <span className="block whitespace-pre-line break-words text-ink-muted">{v.length > 400 ? `${v.slice(0, 400)}…` : v}</span>
                        {v.length >= (FIELD_LIMITS[k] ?? 300) - 1 && <span className="block text-xs text-ink-faint">Shortened to fit the limit.</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {prods.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-medium text-ink">Products ({prods.length})</p>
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
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy || nothing} onClick={() => void apply()} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">Use the ticked items</button>
            <button type="button" onClick={() => setFound(null)} className="text-sm text-ink-muted underline hover:text-ink">Discard</button>
          </div>
        </div>
      )}
    </section>
  );
}
