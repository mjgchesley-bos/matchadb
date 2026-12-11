"use client";

import { useEffect, useState } from "react";
import { useSb } from "@/lib/demo";
import { MAX_PICKS, type MatchaPick } from "@/lib/matcha-picks";

type Item = { id: number; name: string };

// In the café editor: choose a brand, then (if they like) one of its products. Saves as soon as one is added or removed.
export function MatchaPicker({ cafeId, picks, onChange }: { cafeId: string; picks: MatchaPick[]; onChange: (p: MatchaPick[]) => void }) {
  const supabase = useSb();
  const [brands, setBrands] = useState<string[]>([]);
  const [brand, setBrand] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [item, setItem] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/products/brand?all=1").then((r) => r.json()).then((j: { brands: string[] }) => live && setBrands(j.brands)).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    setItems([]);
    setItem("");
    if (!brand) return;
    let live = true;
    fetch(`/api/products/brand?of=${encodeURIComponent(brand)}`).then((r) => r.json()).then((j: { items: Item[] }) => live && setItems(j.items)).catch(() => {});
    return () => { live = false; };
  }, [brand]);

  async function save(next: MatchaPick[]) {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase().from("cafe_pages").upsert({ cafe_id: cafeId, matcha_picks: next }, { onConflict: "cafe_id" });
    setBusy(false);
    if (error) return setMsg("That didn't save. Please try again.");
    onChange(next);
    setBrand("");
    setMsg("Saved. Your page updates within about 5 minutes.");
  }
  const add = () => {
    const chosen = items.find((i) => String(i.id) === item) ?? null;
    if (picks.some((p) => p.brand === brand && p.id === (chosen?.id ?? null))) return setMsg("That one is already on your page.");
    void save([...picks, { brand, id: chosen?.id ?? null, name: chosen?.name ?? null }]);
  };
  const select = "mt-1 w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink focus:border-matcha focus:outline-none";

  return (
    <div>
      <p className="text-sm text-ink-muted">Pick the matcha you serve from our database, up to {MAX_PICKS}. Each one links to its page on MatchaDB.</p>
      {picks.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {picks.map((p) => (
            <li key={`${p.brand}-${p.id}`} className="flex items-center justify-between gap-2 rounded-md border border-matcha bg-matcha-soft py-1.5 pl-3 pr-1.5 text-sm text-forest">
              <span className="min-w-0">{p.name ? `${p.brand}: ${p.name}` : p.brand}</span>
              <button type="button" disabled={busy} onClick={() => void save(picks.filter((x) => x !== p))} aria-label={`Remove ${p.name ?? p.brand}`} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-base hover:bg-paper">×</button>
            </li>
          ))}
        </ul>
      )}
      {picks.length < MAX_PICKS && (
        <div className="mt-3 flex flex-col gap-2">
          <label className="block text-sm text-ink-muted">Brand
            <select value={brand} onChange={(e) => setBrand(e.target.value)} className={select}>
              <option value="">Choose a brand…</option>
              {brands.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </label>
          <label className="block text-sm text-ink-muted">Product (optional)
            <select value={item} onChange={(e) => setItem(e.target.value)} disabled={!brand} className={`${select} disabled:opacity-50`}>
              <option value="">{brand ? "Just the brand" : "Choose a brand first"}</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>
          <button type="button" disabled={!brand || busy} onClick={add} className="w-fit rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">Add to my page</button>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-ink-muted" role="status">{msg}</p>}
    </div>
  );
}
