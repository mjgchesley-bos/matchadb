"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useSb } from "@/lib/demo";
import { useT } from "@/i18n/client";

type Item = { id: number; name: string; price: string | null; description: string | null; is_matcha: boolean };

// The owner's own menu for a café (supabase/tiers_menus_dms.sql). Everyone sees the items; the owner of a café (approved by the site owner) can add,
// change and remove them.
export function CafeMenuManager({ cafeId, children, fallbackTitle }: { cafeId: string; children?: React.ReactNode; fallbackTitle?: string }) {
  const t = useT();
  const supabase = useSb();
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [owner, setOwner] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: "", price: "", description: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const uid = user?.id ?? null;

  const load = useCallback(async () => {
    const { data, error } = await supabase().from("cafe_menu_items").select("id, name, price, description, is_matcha").eq("cafe_id", cafeId).order("id");
    if (!error) setItems((data as Item[]) ?? []);
  }, [cafeId, supabase]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!uid) { setOwner(false); return; }
    let live = true;
    supabase().from("cafe_owners").select("cafe_id").eq("cafe_id", cafeId).maybeSingle().then(({ data }) => live && setOwner(!!data));
    return () => { live = false; };
  }, [uid, cafeId, supabase]);

  const input = "w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink focus:border-matcha focus:outline-none";
  async function add(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const { error } = await supabase().from("cafe_menu_items").insert({ cafe_id: cafeId, name: draft.name.trim(), price: draft.price.trim() || null, description: draft.description.trim() || null });
    if (error) return setMsg(t("c.mn.err"));
    setDraft({ name: "", price: "", description: "" });
    await load();
  }
  async function remove(id: number) {
    await supabase().from("cafe_menu_items").delete().eq("id", id);
    await load();
  }

  const hasOwnMenu = items.length > 0;
  // No owner-added menu: the page's own evidence (what we found on the café's website) is the menu section, so there is only ever one.
  // Claiming the café is its own button (ClaimButton).
  if (!hasOwnMenu && !owner && !children) return null;
  return (
    <section className="mt-8 rounded-sm border border-line bg-paper-raised p-5" aria-labelledby="owner-menu">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="owner-menu" className={hasOwnMenu || !children ? "font-display text-lg font-semibold text-ink" : "font-mono text-xs uppercase tracking-[0.2em] text-forest"}>{hasOwnMenu || !children ? t("c.mn.h") : fallbackTitle ?? t("c.mn.h")}</h2>
        {owner && (
          <button type="button" onClick={() => setEditing((v) => !v)} className="rounded-full border border-line-strong px-4 py-1.5 text-sm text-ink hover:bg-matcha-soft">{editing ? t("c.mn.done") : t("c.mn.update")}</button>
        )}
      </div>
      {items.length > 0 ? (
        <>
          {/* a compact menu list: name and price on one line, the owner's description under it (nothing is cut off) */}
          <ul className="mt-3 grid max-w-4xl grid-cols-1 gap-x-10 border-t border-line sm:grid-cols-2">
            {items.map((i) => (
              <li key={i.id} className="border-b border-line py-2.5">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[0.95rem] font-semibold leading-snug text-ink">{i.name}</span>
                  <span className="flex shrink-0 items-baseline gap-3 text-sm tabular-nums text-ink-muted">
                    {i.price}
                    {owner && editing && <button type="button" onClick={() => void remove(i.id)} className="text-xs text-ink-faint underline hover:text-ink">{t("c.mn.remove")}</button>}
                  </span>
                </div>
                {i.description && <p className="mt-0.5 text-[0.8rem] leading-relaxed text-ink-muted">{i.description}</p>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-faint">{t("c.mn.note")}</p>
        </>
      ) : children ? (
        <div className="mt-3">{children}</div>
      ) : (
        <p className="mt-3 text-sm text-ink-muted">{t("c.mn.empty")}</p>
      )}
      {owner && editing && (
        <form onSubmit={add} className="mt-4 grid gap-2 sm:grid-cols-[1fr_7rem]">
          <input required minLength={2} maxLength={80} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={t("c.mn.name")} className={input} />
          <input maxLength={20} value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} placeholder={t("c.mn.price")} className={input} />
          <input maxLength={200} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder={t("c.mn.desc")} className={`${input} sm:col-span-2`} />
          <div className="sm:col-span-2"><button type="submit" className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest">{t("c.mn.add")}</button></div>
        </form>
      )}
      {msg && <p className="mt-3 text-sm text-red-700" role="alert">{msg}</p>}
    </section>
  );
}
