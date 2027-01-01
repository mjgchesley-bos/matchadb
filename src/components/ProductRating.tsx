"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Stars } from "@/components/Stars";
import { supabase } from "@/lib/supabase";
import { useLang, useT } from "@/i18n/client";
import { INTL_LANG } from "@/i18n/config";

// Community star rating for one product. Hover to preview in half-star steps; press and drag along the stars, then release, to rate; you need to be signed in, and each person has one rating they can change.
// The community score (the average, with the number of ratings beside it) shows from the first rating.

type Stats = { count: number; average: number | null };

const fmt = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

// Rates a product (productId) or, with cafeId, a café.
export function ProductRating({ productId, cafeId, productName, className }: { productId?: number; cafeId?: string; productName: string; className?: string }) {
  const { user, signIn, refreshStats } = useAuth();
  const t = useT();
  const lang = useLang();
  const table = cafeId ? "cafe_ratings" : "ratings";
  const view = cafeId ? "cafe_rating_stats" : "rating_stats";
  const col = cafeId ? "cafe_id" : "product_id";
  const key: string | number = cafeId ?? productId ?? 0;
  const [stats, setStats] = useState<Stats | null | "error">(null);
  const [mineState, setMineState] = useState<{ uid: string; score: number | null } | null>(null);
  const mine = user && mineState?.uid === user.id ? mineState.score : null;
  const setMine = (score: number | null) => user && setMineState({ uid: user.id, score });
  const [hover, setHover] = useState<number | null>(null);
  const [draft, setDraft] = useState<number | null>(null); // keyboard selection before it is saved
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const pad = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  const loadStats = useCallback(async () => {
    const { data, error } = await supabase().from(view).select("rating_count, average").eq(col, key).maybeSingle();
    if (error) return setStats("error");
    setStats({ count: data?.rating_count ?? 0, average: data?.average ?? null });
  }, [view, col, key]);

  useEffect(() => {
    let live = true;
    supabase()
      .from(view)
      .select("rating_count, average")
      .eq(col, key)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!live) return;
        setStats(error ? "error" : { count: data?.rating_count ?? 0, average: data?.average ?? null });
      });
    return () => {
      live = false;
    };
  }, [view, col, key]);

  // A rating given from the pop-up that follows "Post" in the comment box: show it here without a reload.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ table: string; key: string; score: number; uid: string }>).detail;
      if (!d || d.table !== table || d.key !== String(key)) return;
      setMineState({ uid: d.uid, score: d.score });
      void loadStats();
    };
    window.addEventListener("mdb-rated", on);
    return () => window.removeEventListener("mdb-rated", on);
  }, [table, key, loadStats]);

  const uid = user?.id ?? null;
  useEffect(() => {
    if (!uid) return;
    let live = true;
    supabase()
      .from(table)
      .select("score")
      .eq(col, key)
      .maybeSingle()
      .then(({ data }) => live && setMineState({ uid, score: data ? Number(data.score) : null }));
    return () => {
      live = false;
    };
  }, [uid, table, col, key]);

  const submit = useCallback(
    async (rating: number) => {
      if (!user) {
        signIn(t("c.rt.signIn", { name: productName }));
        return;
      }
      setSaving(true);
      setMessage(null);
      const { error } = await supabase()
        .from(table)
        .upsert({ user_id: user.id, [col]: key, score: rating, updated_at: new Date().toISOString() }, { onConflict: `user_id,${col}` });
      if (error) {
        setMessage(t("c.rt.saveFail"));
      } else {
        setMineState({ uid: user.id, score: rating });
        setDraft(null);
        window.gtag?.("event", "rating_submit", { [col]: key, rating });
        setMessage(t("c.rt.saved"));
        void loadStats();
        void refreshStats();
      }
      setSaving(false);
    },
    [user, signIn, refreshStats, table, col, key, productName, loadStats, t]
  );

  const clear = async () => {
    if (!user) return;
    setSaving(true);
    const { error } = await supabase().from(table).delete().eq("user_id", user.id).eq(col, key);
    if (!error) {
      setMine(null);
      setMessage(t("c.rt.removed"));
      void loadStats();
      void refreshStats();
    }
    setSaving(false);
  };

  const valueAt = (clientX: number): number => {
    const r = pad.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    return Math.max(0.5, Math.ceil(x * 10) / 2);
  };

  if (stats === null) return <div className="mt-4 h-[84px]" aria-hidden="true" />;
  // Backend unreachable: show nothing instead of a broken-looking box.
  if (stats === "error") return null;

  const shown = hover ?? draft ?? mine ?? 0;

  return (
    <section className={className ?? "mt-4 rounded-sm border border-line bg-paper-raised px-4 py-3 max-w-md"} aria-label={t("c.rt.label")}>
      <div className="flex items-center gap-3 flex-wrap">
        {stats.average != null && stats.count >= 1 ? (
          <>
            <span className="font-display text-4xl font-semibold leading-none text-ink tabular-nums">{stats.average.toFixed(1)}</span>
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold text-forest">
                {t(stats.average >= 4.5 ? "c.rt.lbl.exc" : stats.average >= 4 ? "c.rt.lbl.vg" : stats.average >= 3.5 ? "c.rt.lbl.good" : stats.average >= 3 ? "c.rt.lbl.mixed" : "c.rt.lbl.poor")}
              </span>
              <Stars value={stats.average} size={18} />
            </span>
            <span className="text-sm text-ink-muted">
              {t(stats.count === 1 ? "c.rt.count.one" : "c.rt.count.other", { count: stats.count.toLocaleString(INTL_LANG[lang]) })}
            </span>
          </>
        ) : (
          <span className="text-sm text-ink-muted">{t("c.rt.none")}</span>
        )}
      </div>

      <div className="mt-3 flex items-center gap-3 flex-wrap">
        <div
          ref={pad}
          role="slider"
          tabIndex={0}
          aria-label={t("c.rt.rate", { name: productName })}
          aria-valuemin={0.5}
          aria-valuemax={5}
          aria-valuenow={shown || undefined}
          aria-valuetext={shown ? t("c.rt.valuetext", { n: fmt(shown) }) : t("c.rt.notRated")}
          className="inline-flex cursor-pointer touch-none select-none rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-matcha"
          onPointerDown={(e) => {
            if (saving) return;
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
            dragging.current = true;
            setHover(valueAt(e.clientX));
          }}
          onPointerMove={(e) => {
            if (e.pointerType === "mouse" || dragging.current) setHover(valueAt(e.clientX));
          }}
          onPointerUp={(e) => {
            if (!dragging.current) return;
            dragging.current = false;
            const v = valueAt(e.clientX);
            setHover(v);
            void submit(v).finally(() => setHover(null));
          }}
          onPointerCancel={() => {
            dragging.current = false;
            setHover(null);
          }}
          onPointerLeave={() => {
            if (!dragging.current) setHover(null);
          }}
          onKeyDown={(e) => {
            const cur = draft ?? mine ?? 0;
            if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              setDraft(Math.min(5, cur + 0.5));
            } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              setDraft(Math.max(0.5, cur - 0.5));
            } else if ((e.key === "Enter" || e.key === " ") && draft != null && !saving) {
              e.preventDefault();
              void submit(draft);
            }
          }}
        >
          <Stars value={shown} />
        </div>
        <span className="text-sm text-ink-muted tabular-nums" aria-live="polite">
          {hover != null
            ? `${fmt(hover)} / 5`
            : draft != null
              ? t("c.rt.draft", { n: fmt(draft) })
              : mine != null
                ? t("c.rt.mine", { n: fmt(mine) })
                : user
                  ? t("c.rt.click")
                  : t("c.rt.clickSignIn")}
        </span>
      </div>
      {(message || mine != null) && (
        <p className="mt-2 text-xs text-ink-faint">
          {message}
          {mine != null && (
            <button type="button" onClick={clear} disabled={saving} className="ml-2 underline hover:text-ink-muted">
              {t("c.rt.remove")}
            </button>
          )}
        </p>
      )}
    </section>
  );
}
