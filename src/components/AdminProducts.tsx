"use client";

import { Photo } from "@/components/PhotoViewer";
import Link from "@/i18n/Link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { priceText, productPhotoUrl, type ProductSnapshot } from "@/lib/business-products";

// What businesses put in the public product database (supabase/b2c_instant.sql). It is already live: this list is for looking, and for taking
// something down if it shouldn't be there.
type Listed = { id: string; no: number; changed_at: string; member: string; business: string | null; removed: boolean; slugs: string[]; product: ProductSnapshot };

export function AdminProducts() {
  const [items, setItems] = useState<Listed[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    // quietly empty until the SQL has been run
    void supabase().rpc("admin_products").then(({ data, error }) => !error && setItems((data as Listed[]) ?? []));
  }, []);
  useEffect(load, [load]);
  if (!items.length) return null;

  async function setRemoved(r: Listed, removed: boolean) {
    if (removed && !window.confirm(`Remove "${r.product.name}" from the product database? It stays on the business's own page.`)) return;
    setBusy(r.id);
    setMsg(null);
    const { data, error } = await supabase().rpc("admin_remove_product", { p_id: r.id, p_removed: removed });
    if (error || !data) setMsg("That didn't go through. Reload and try again.");
    else {
      const token = (await supabase().auth.getSession()).data.session?.access_token;
      if (token) await fetch("/api/revalidate-products", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ brand: r.product.brand, no: r.no }) }).catch(() => {});
      load();
    }
    setBusy(null);
  }

  return (
    <div className="mt-6">
      <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Products businesses added (last 30 days)</h2>
      <p className="mt-1 text-sm text-ink-muted">Already live. Nothing to approve; remove one only if it shouldn&apos;t be there.</p>
      <ul className="mt-2 divide-y divide-line rounded-sm border-2 border-line bg-paper-raised">
        {items.map((r) => {
          const p = r.product;
          const price = priceText(p.price_amount, p.currency, p.size_grams);
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              {p.photo_path && <Photo index={0} photos={[{ src: productPhotoUrl(p.photo_path), alt: p.name }]} className="block shrink-0" imgClass="h-12 w-12 rounded-sm border border-line object-cover" />}
              <span className="min-w-0 flex-1">
                <span className={`mr-2 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${r.removed ? "border-red-700 bg-red-100 text-red-900" : "border-matcha bg-matcha-soft text-forest"}`}>{r.removed ? "Removed" : "Live"}</span>
                <strong className="text-ink">{p.brand}: {p.name}</strong>
                <span className="block text-ink-faint">
                  {[price, p.grade, p.region].filter(Boolean).join(" · ") || "No price or details"} · from <Link href={`/u/${encodeURIComponent(r.member)}`} className="text-matcha underline">{r.business || r.member}</Link>
                  {r.slugs.map((s) => <Link key={s} href={`/wholesale/${s}`} className="ml-2 text-matcha underline">wholesale page</Link>)}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-4">
                {!r.removed && p.url && <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="text-matcha underline hover:text-forest">Their link</a>}
                <button type="button" disabled={busy === r.id} onClick={() => void setRemoved(r, !r.removed)} className="rounded-full border border-line-strong px-4 py-1.5 text-sm text-ink hover:bg-matcha-soft disabled:opacity-50">{r.removed ? "Put back" : "Remove"}</button>
              </span>
            </li>
          );
        })}
      </ul>
      {msg && <p className="mt-2 text-sm text-red-700" role="alert">{msg}</p>}
    </div>
  );
}
