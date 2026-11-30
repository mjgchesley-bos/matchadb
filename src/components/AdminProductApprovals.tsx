"use client";

import { Photo } from "@/components/PhotoViewer";
import Link from "@/i18n/Link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { priceText, productPhotoUrl, type ProductSnapshot } from "@/lib/business-products";

// Products businesses want in the public product database (supabase/b2c_products.sql). Nothing reaches the database until it is approved here.
export type ProductRequest = {
  id: string; no: number; changed_at: string; member: string; business: string | null; account_type: string; email: string | null; slugs: string[];
  product: ProductSnapshot; live: ProductSnapshot | null;
};

export function useProductQueue() {
  const [items, setItems] = useState<ProductRequest[]>([]);
  const load = useCallback(() => {
    // quietly empty until the SQL has been run
    void supabase().rpc("admin_product_queue").then(({ data, error }) => !error && setItems((data as ProductRequest[]) ?? []));
  }, []);
  useEffect(load, [load]);
  return { items, load };
}

const FIELDS: [string, (p: ProductSnapshot) => string][] = [
  ["Name", (p) => p.name],
  ["Brand", (p) => p.brand],
  ["Price", (p) => priceText(p.price_amount, p.currency, p.size_grams) || "Not stated"],
  ["Size", (p) => (p.size_grams ? `${Number(p.size_grams)} g` : "Not stated")],
  ["Grade", (p) => p.grade || "Not stated"],
  ["Cultivar", (p) => p.cultivar || "Not stated"],
  ["Grown in", (p) => p.region || "Not stated"],
  ["Link", (p) => p.url || "None"],
  ["About", (p) => p.description || "Nothing written"],
];

function ProductRequestCard({ r, onDone }: { r: ProductRequest; onDone: () => void }) {
  const [check, setCheck] = useState<{ brands: string[]; known: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const p = r.product;
  useEffect(() => {
    let live = true;
    fetch(`/api/products/brand?slugs=${r.slugs.join(",")}&brand=${encodeURIComponent(p.brand)}`).then((x) => x.json()).then((j) => live && setCheck(j)).catch(() => {});
    return () => { live = false; };
  }, [r.slugs, p.brand]);
  const linked = !!check?.brands.some((b) => b.toLowerCase() === p.brand.toLowerCase());
  const flag = check && check.known > 0 && !linked;
  const decide = async (approve: boolean) => {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase().rpc("admin_decide_product", { p_id: r.id, p_approve: approve, p_seen: p });
    if (error || !data) {
      setBusy(false);
      return setMsg("That didn't go through. The owner may have just changed it; reload and look again.");
    }
    const token = (await supabase().auth.getSession()).data.session?.access_token;
    if (token && approve) await fetch("/api/revalidate-products", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ brand: p.brand }) }).catch(() => {});
    setBusy(false);
    onDone();
  };
  return (
    <li className="rounded-sm border-2 border-line bg-paper-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-ink">
          <span className="mr-2 rounded-full bg-matcha px-2.5 py-0.5 text-xs text-paper">{r.live ? "Product change" : "New product"}</span>
          {p.brand}: {p.name}
        </p>
        {check && <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${flag ? "border-red-700 bg-red-100 text-red-900" : linked ? "border-matcha bg-matcha-soft text-forest" : "border-amber-500 bg-amber-100 text-amber-950"}`}>{flag ? "Red flag" : linked ? "Looks valid" : "Take a look"}</span>}
      </div>
      <p className="mt-1 text-sm text-ink-muted">
        From <Link href={`/u/${encodeURIComponent(r.member)}`} className="text-matcha underline">{r.business || r.member}</Link>{r.email ? ` (${r.email})` : ""}
        {r.slugs.map((s) => <Link key={s} href={`/wholesale/${s}`} className="ml-2 text-matcha underline">wholesale page</Link>)}
      </p>
      {check && (
        <p className="mt-1 text-sm text-ink-muted">
          {flag ? `The brand "${p.brand}" is already in the database and this account isn't linked to it.`
            : linked ? `This account holds the wholesale listing that sells "${p.brand}".` : `"${p.brand}" would be a new brand in the database.`}
          {p.link_name && (linked ? ` Replaces the researched listing "${p.link_name}".` : " Asks to replace a researched listing, which it may not do; it would be added separately.")}
        </p>
      )}
      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        {p.photo_path && <div className="shrink-0"><Photo index={0} photos={[{ src: productPhotoUrl(p.photo_path), alt: p.name }]} className="block" imgClass="h-32 w-32 rounded-sm border border-line object-cover" /></div>}
        <dl className="min-w-0 flex-1 divide-y divide-line rounded-sm border border-line bg-paper text-sm">
          {FIELDS.map(([label, get]) => {
            const now = get(p), was = r.live ? get(r.live) : null;
            return (
              <div key={label} className="grid grid-cols-[6rem_1fr] gap-2 px-3 py-1.5">
                <dt className="text-ink-faint">{label}</dt>
                <dd className="min-w-0 break-words text-ink">
                  {label === "Link" && p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="text-matcha underline">{now}</a> : now}
                  {was !== null && was !== now && <span className="mt-0.5 block text-xs text-amber-700">Changed from: {was}</span>}
                </dd>
              </div>
            );
          })}
          {r.live && r.live.photo_path !== p.photo_path && <div className="px-3 py-1.5 text-xs text-amber-700">The photo changed.</div>}
        </dl>
      </div>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" disabled={busy} onClick={() => void decide(true)} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">Approve for the database</button>
        <button type="button" disabled={busy} onClick={() => void decide(false)} className="rounded-full border border-line-strong px-5 py-2 text-sm text-ink hover:bg-matcha-soft disabled:opacity-50">Decline</button>
      </div>
      {msg && <p className="mt-2 text-sm text-red-700" role="alert">{msg}</p>}
    </li>
  );
}

export function ProductRequests({ items, onDone }: { items: ProductRequest[]; onDone: () => void }) {
  if (!items.length) return null;
  return (
    <div className="mt-5">
      <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Products for the database ({items.length})</h2>
      <ul className="mt-2 flex flex-col gap-3">{items.map((r) => <ProductRequestCard key={`${r.id}:${r.changed_at}`} r={r} onDone={onDone} />)}</ul>
    </div>
  );
}
