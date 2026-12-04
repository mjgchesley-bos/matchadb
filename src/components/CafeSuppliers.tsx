"use client";

import Link from "@/i18n/Link";
import { useEffect, useState } from "react";
import { useSb } from "@/lib/demo";
import { supabase as anon } from "@/lib/supabase";

// "Supplied by" (2026-12-03, supabase/supplier_requests.sql): a café owner names the wholesalers whose matcha it serves. The café page links to
// each one, and the wholesaler's listing shows the cafés that named it. Only the café can add or remove the link; a wholesaler cannot.

type Sup = { slug: string; name: string };

// In the café's page editor. Saves as soon as a supplier is added or removed (like photos).
export function CafeSuppliersEditor({ cafeId }: { cafeId: string }) {
  const supabase = useSb();
  const [all, setAll] = useState<Sup[]>([]);
  const [mine, setMine] = useState<string[] | null>(null);
  const [pick, setPick] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/suppliers/lookup?all=1").then((r) => r.json()).then((j: Sup[]) => live && setAll([...j].sort((a, b) => a.name.localeCompare(b.name)))).catch(() => {});
    supabase().from("cafe_suppliers").select("slug").eq("cafe_id", cafeId).order("created_at").then(({ data, error }) => live && setMine(error ? null : (data as { slug: string }[]).map((r) => r.slug)));
    return () => { live = false; };
  }, [cafeId, supabase]);
  if (mine === null) return null;   // not set up yet, or it could not be read: the rest of the editor is unaffected

  async function add() {
    if (!pick || mine?.includes(pick)) return;
    setMsg(null);
    const { error } = await supabase().from("cafe_suppliers").insert({ cafe_id: cafeId, slug: pick });
    if (error) return setMsg(/limit/.test(error.message) ? "You can name up to 6 suppliers." : "That didn't save. Please try again.");
    setMine((m) => [...(m ?? []), pick]);
    setPick("");
    setMsg("Saved. Your page updates within about 5 minutes.");
  }
  async function drop(slug: string) {
    setMsg(null);
    const { error } = await supabase().from("cafe_suppliers").delete().eq("cafe_id", cafeId).eq("slug", slug);
    if (error) return setMsg("That didn't save. Please try again.");
    setMine((m) => (m ?? []).filter((x) => x !== slug));
    setMsg("Removed. Your page updates within about 5 minutes.");
  }
  const name = (slug: string) => all.find((s) => s.slug === slug)?.name ?? slug;
  return (
    <div className="mt-4 rounded-sm border border-line bg-paper p-4">
      <p className="text-sm font-medium text-ink">Who supplies your matcha? (optional)</p>
      <p className="mt-1 text-sm text-ink-muted">Pick the wholesalers you buy from. Your page shows &quot;Matcha supplied by&quot; with a link to each, and their listing shows your café under &quot;Served at&quot;.</p>
      {mine.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {mine.map((slug) => (
            <li key={slug} className="inline-flex items-center gap-1 rounded-full border border-matcha bg-matcha-soft py-1 pl-3.5 pr-1 text-sm text-forest">
              {name(slug)}
              <button type="button" onClick={() => void drop(slug)} aria-label={`Remove ${name(slug)}`} className="flex h-7 w-7 items-center justify-center rounded-full text-base hover:bg-paper">×</button>
            </li>
          ))}
        </ul>
      )}
      {mine.length < 6 && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Wholesaler" className="w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink focus:border-matcha focus:outline-none sm:max-w-xs">
            <option value="">Choose a wholesaler…</option>
            {all.filter((s) => !mine.includes(s.slug)).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
          </select>
          <button type="button" disabled={!pick} onClick={() => void add()} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">Add</button>
        </div>
      )}
      <p className="mt-2 text-xs text-ink-faint">Not on the list? <Link href="/contact" className="underline hover:text-ink-muted">Tell us</Link> and we&apos;ll add your supplier to the wholesale directory.</p>
      {msg && <p className="mt-2 text-sm text-ink-muted" role="status">{msg}</p>}
    </div>
  );
}

// On a wholesale listing: the cafés that say they serve this supplier's matcha. Read when the page is opened, so it is never a stale copy.
export function ServedAt({ slug, name }: { slug: string; name: string }) {
  const [cafes, setCafes] = useState<{ id: string; name: string; city: string; slug: string }[]>([]);
  useEffect(() => {
    let live = true;
    anon().from("cafe_suppliers").select("cafe_id").eq("slug", slug).order("created_at").limit(60).then(async ({ data, error }) => {
      const ids = error ? [] : (data as { cafe_id: string }[]).map((r) => r.cafe_id);
      if (!ids.length) return;
      const rows = (await fetch(`/api/cafes/lookup?ids=${ids.join(",")}`).then((r) => r.json()).catch(() => [])) as { id: string; name: string; city: string; slug: string }[];
      if (live) setCafes(rows.filter((c) => c.slug));
    });
    return () => { live = false; };
  }, [slug]);
  if (cafes.length === 0) return null;
  return (
    <section aria-labelledby="served-h" className="mt-6 overflow-hidden rounded-sm border border-line bg-paper-raised">
      <h2 id="served-h" className="border-b border-line bg-matcha-soft px-5 py-3 font-display text-xl font-semibold text-ink">Served at</h2>
      <div className="p-5">
        <p className="text-sm text-ink-faint">Cafés on MatchaDB that say they serve matcha from {name}. Each café added this itself.</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {cafes.map((c) => (
            <li key={c.id}>
              <Link href={`/cafes/${c.slug}`} className="flex items-baseline justify-between gap-3 rounded-md border border-line bg-paper px-4 py-2.5 text-sm transition-colors hover:border-matcha">
                <span className="font-medium text-ink">{c.name}</span>
                <span className="shrink-0 text-ink-faint">{c.city}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
