"use client";

import { VIDEO_TYPE, videoExt, MB } from "@/lib/media-kind";
import { Photo } from "@/components/PhotoViewer";
import Link from "@/i18n/Link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { TierBadge } from "@/components/TierBadge";
import { Avatar } from "@/components/Avatar";
import { Stars } from "@/components/Stars";
import { supabase } from "@/lib/supabase";
import { useLang, useT } from "@/i18n/client";
import { INTL_LANG } from "@/i18n/config";

// Comment section for a product or a brand page, with up to five photos per comment.
// Text-only comments appear at once; comments with photos wait for approval (the database
// enforces this). Photos are shrunk and re-encoded in the browser before upload, which also
// removes hidden metadata such as GPS location.

export const COMMENT_BUCKET = "comment-photos";
const MAX_PHOTOS = 5;
const MAX_CHARS = 1500;
const MAX_SIDE = 1600;
const PAGE = 15; // comments shown at first, and added by each "Load more"
const MIN_OWN = 5; // a location with fewer reviews of its own also shows some from the chain's other locations
const FROM_OTHERS = 10; // how many of those

type Pub = { target_key?: string; id: string; body: string; photos: string[]; created_at: string; display_name: string; tier?: string | null; public_profile?: boolean; hearts?: number; avatar?: string | null; avatar_path?: string | null; rating?: number | string | null };
type Mine = { id: string; body: string; photos: string[]; status: "pending" | "approved" | "hidden"; created_at: string };

export const commentPhotoUrl = (path: string): string => supabase().storage.from(COMMENT_BUCKET).getPublicUrl(path).data.publicUrl;

async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", 0.82));
}

// The English wording is what gets stored with a report; what the visitor reads is translated.
const REPORT_REASONS = [
  { value: "Spam or ad", key: "c.cm.reason.spam" },
  { value: "Offensive", key: "c.cm.reason.offensive" },
  { value: "Inappropriate photo", key: "c.cm.reason.photo" },
  { value: "Other", key: "c.cm.reason.other" },
] as const;

// Photos show at a readable size with their own proportions (not a cropped thumbnail); a click opens them over the page.
function Photos({ paths, who }: { paths: string[]; who: string }) {
  const t = useT();
  if (!paths.length) return null;
  const single = paths.length === 1;
  const shots = paths.map((p) => ({ src: commentPhotoUrl(p), alt: t("c.cm.photoBy", { who }) }));
  return (
    <div className="mt-3 flex flex-wrap items-start gap-3">
      {paths.map((p, i) => (
        <Photo key={p} photos={shots} index={i} imgClass={`${single ? "max-h-[28rem]" : "h-52 sm:h-64"} w-auto max-w-full rounded-sm border border-line hover:opacity-90`} />
      ))}
    </div>
  );
}

// A small heart with the count. Your own comment shows the count but cannot be clicked (the database also refuses it).
function HeartButton({ count, on, own, label, labelOn, onClick }: { count: number; on: boolean; own: boolean; label: string; labelOn: string; onClick: () => void }) {
  const icon = (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 20.5s-7.5-4.6-9.2-9.3C1.7 8 3.4 5 6.6 5c2 0 3.6 1.2 5.4 3.2C13.8 6.2 15.4 5 17.4 5c3.2 0 4.9 3 3.8 6.2-1.7 4.7-9.2 9.3-9.2 9.3z" />
    </svg>
  );
  if (own) {
    return count > 0 ? (
      <span className="ml-auto inline-flex items-center gap-1 text-sm tabular-nums text-ink-faint" title={label}>
        {icon}
        {count}
      </span>
    ) : null;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={on ? labelOn : label}
      title={on ? labelOn : label}
      className={`ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm tabular-nums transition-colors hover:bg-matcha-soft ${on ? "text-rose-600" : "text-ink-faint hover:text-rose-600"}`}
    >
      {icon}
      {count > 0 && <span>{count}</span>}
    </button>
  );
}

export function Comments({
  targetType,
  targetKey,
  subject,
  heading,
  placeholder,
  siblings = [],
  alwaysOpen = false,
}: {
  targetType: "product" | "brand" | "cafe";
  targetKey: string;
  subject: string;
  heading?: string;
  placeholder?: string;
  siblings?: { id: string; label: string; slug: string }[]; // other locations of a select chain
  alwaysOpen?: boolean; // the writing box is on the page from the start (café pages); signing in is asked for only on Post or Add photos
}) {
  const { user, signIn, refreshStats } = useAuth();
  const t = useT();
  const lang = useLang();
  const dateFmt = useMemo(() => new Intl.DateTimeFormat(INTL_LANG[lang], { year: "numeric", month: "short", day: "numeric" }), [lang]);
  const uid = user?.id ?? null;
  const [pub, setPub] = useState<Pub[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [mineState, setMineState] = useState<{ uid: string; list: Mine[] } | null>(null);
  const mine = uid && mineState?.uid === uid ? mineState.list : [];
  const [tick, setTick] = useState(0);
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // A review started before signing in survives the sign-in (including one that reloads the page).
  const draftKey = `mdb-review-draft:${targetType}:${targetKey}`;
  useEffect(() => {
    try { const d = sessionStorage.getItem(draftKey); if (d) setText(d); } catch { /* storage unavailable */ }
  }, [draftKey]);
  const write = (v: string) => {
    setText(v);
    try { if (v) sessionStorage.setItem(draftKey, v); else sessionStorage.removeItem(draftKey); } catch { /* ignore */ }
  };
  const [reporting, setReporting] = useState<string | null>(null);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [hearts, setHearts] = useState<Record<string, number>>({});
  const [myHearts, setMyHearts] = useState<Set<string>>(new Set());
  const picker = useRef<HTMLInputElement | null>(null);

  // The database ranks the comments (most hearts first, then newest) so the top ones are on the first page whatever their age.
  const fetchPage = async (offset: number) => {
    const sb = supabase();
    const ranked = await sb.rpc("ranked_comments", { p_type: targetType, p_key: targetKey, p_limit: PAGE + 1, p_offset: offset });
    if (!ranked.error) return ranked;
    // Fallback (if the ranking function is unavailable): plain newest-first pages, so comments never disappear.
    const plain = (cols: string) =>
      sb.from("approved_comments").select(cols).eq("target_type", targetType).eq("target_key", targetKey).order("created_at", { ascending: false }).range(offset, offset + PAGE);
    const withAv = await plain("id, body, photos, created_at, display_name, tier, public_profile, avatar, avatar_path");
    return withAv.error ? plain("id, body, photos, created_at, display_name, tier, public_profile") : withAv;
  };

  const absorb = (rows: Pub[], replace: boolean) => {
    const page = rows.slice(0, PAGE);
    setHasMore(rows.length > PAGE);
    setPub((cur) => (replace || !cur ? page : [...cur, ...page.filter((r) => !cur.some((c) => c.id === r.id))]));
    setHearts((h) => {
      const m = replace ? {} : { ...h };
      for (const r of page) m[r.id] = r.hearts ?? 0;
      return m;
    });
  };

  useEffect(() => {
    let live = true;
    fetchPage(0).then(({ data }) => live && absorb((data as Pub[] | null) ?? [], true));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetType, targetKey, tick]);

  // Few reviews of its own: borrow some from the chain's other locations (each is labelled with where it came from).
  const [others, setOthers] = useState<Pub[]>([]);
  const sibKey = siblings.map((x) => x.id).join(",");
  const needOthers = targetType === "cafe" && sibKey !== "" && pub !== null && pub.length < MIN_OWN;
  useEffect(() => {
    if (!needOthers) return;
    let live = true;
    const sb = supabase();
    const q = (cols: string) => sb.from("approved_comments").select(cols).eq("target_type", "cafe").in("target_key", sibKey.split(",")).order("created_at", { ascending: false }).limit(FROM_OTHERS);
    q("id, body, photos, created_at, display_name, tier, public_profile, target_key, avatar, avatar_path")
      .then((r) => (r.error ? q("id, body, photos, created_at, display_name, tier, public_profile, target_key") : r))
      .then(async ({ data }) => {
        const rows = (data as Pub[] | null) ?? [];
        if (!live || !rows.length) return;
        const counts = await sb.from("comment_heart_counts").select("comment_id, hearts").in("comment_id", rows.map((r) => r.id));
        if (!live) return;
        const hc = new Map(((counts.data as { comment_id: string; hearts: number }[] | null) ?? []).map((r) => [r.comment_id, r.hearts]));
        setOthers(rows.map((r) => ({ ...r, hearts: hc.get(r.id) ?? 0 })).sort((a, b) => (b.hearts ?? 0) - (a.hearts ?? 0) || b.created_at.localeCompare(a.created_at)));
        setHearts((h) => ({ ...h, ...Object.fromEntries(rows.map((r) => [r.id, hc.get(r.id) ?? 0])) }));
      });
    return () => {
      live = false;
    };
  }, [needOthers, sibKey]);
  const sibById = useMemo(() => new Map(siblings.map((x) => [x.id, x])), [siblings]);

  const loadMore = async () => {
    setLoadingMore(true);
    const { data } = await fetchPage(pub?.length ?? 0);
    absorb((data as Pub[] | null) ?? [], false);
    setLoadingMore(false);
  };

  const pubIds = useMemo(() => [...(pub ?? []), ...others].map((c) => c.id), [pub, others]);
  useEffect(() => {
    if (!pubIds.length) return;
    let live = true;
    const sb = supabase();
    if (uid)
      sb.from("comment_hearts")
        .select("comment_id")
        .in("comment_id", pubIds)
        .then(({ data }) => live && data && setMyHearts(new Set((data as { comment_id: string }[]).map((r) => r.comment_id))));
    return () => {
      live = false;
    };
  }, [pubIds, uid]);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    supabase()
      .from("comments")
      .select("id, body, photos, status, created_at")
      .eq("target_type", targetType)
      .eq("target_key", targetKey)
      .order("created_at", { ascending: false })
      .then(({ data }) => live && setMineState({ uid, list: (data as Mine[] | null) ?? [] }));
    return () => {
      live = false;
    };
  }, [uid, targetType, targetKey, tick]);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    let ok = [...list].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type) || VIDEO_TYPE.test(f.type));
    if (ok.length < list.length) setMessage(t("c.cm.onlyImages"));
    // one short video per post, up to 25 MB; the post waits for review like any post with a picture
    const big = ok.filter((f) => VIDEO_TYPE.test(f.type) && f.size > 25 * MB);
    if (big.length) { ok = ok.filter((f) => !big.includes(f)); setMessage("That video is over 25 MB. Trim it or export it smaller."); }
    setFiles((cur) => {
      let haveVideo = cur.some((f) => VIDEO_TYPE.test(f.type));
      return [...cur, ...ok.filter((f) => { if (!VIDEO_TYPE.test(f.type)) return true; if (haveVideo) return false; haveVideo = true; return true; })].slice(0, MAX_PHOTOS);
    });
    if (picker.current) picker.current.value = "";
  };

  // Products and cafés have star ratings (brands do not). A member who posts without having rated is asked once, in a pop-up,
  // for their stars; "Don't leave a rating" posts the comment or photo alone.
  const rateTable = targetType === "cafe" ? "cafe_ratings" : targetType === "product" ? "ratings" : null;
  const rateCol = targetType === "cafe" ? "cafe_id" : "product_id";
  const rateKey: string | number = targetType === "product" ? Number(targetKey) : targetKey;
  const [askRating, setAskRating] = useState(false);
  const [hoverStar, setHoverStar] = useState(0);

  const startPost = async () => {
    if (!user) return signIn(t("c.cm.signInPrompt", { subject }));
    if (!text.trim() && files.length === 0) return setMessage(t("c.cm.writeFirst"));
    if (!rateTable) return post();
    setBusy(true);
    const { data, error } = await supabase().from(rateTable).select("score").eq(rateCol, rateKey).maybeSingle();
    setBusy(false);
    if (error || data) return post(); // already rated (or ratings unreachable): post straight away
    setHoverStar(0);
    setAskRating(true);
  };

  const rateThenPost = async (score: number | null) => {
    setAskRating(false);
    if (score != null && user && rateTable) {
      const { error } = await supabase()
        .from(rateTable)
        .upsert({ user_id: user.id, [rateCol]: rateKey, score, updated_at: new Date().toISOString() }, { onConflict: `user_id,${rateCol}` });
      if (!error) {
        window.gtag?.("event", "rating_submit", { [rateCol]: rateKey, rating: score, from: "comment" });
        window.dispatchEvent(new CustomEvent("mdb-rated", { detail: { table: rateTable, key: String(rateKey), score, uid: user.id } }));
      }
    }
    await post();
  };

  const post = async () => {
    if (!user) return signIn(t("c.cm.signInPrompt", { subject }));
    const body = text.trim();
    if (!body && files.length === 0) return setMessage(t("c.cm.writeFirst"));
    setBusy(true);
    setMessage(null);
    const sb = supabase();
    const uploaded: string[] = [];
    try {
      for (const f of files) {
        const vid = VIDEO_TYPE.test(f.type);
        const blob = vid ? f : await shrink(f);
        const path = `${user.id}/${crypto.randomUUID()}.${vid ? videoExt(f.type) : "jpg"}`;
        const { error } = await sb.storage.from(COMMENT_BUCKET).upload(path, blob, { contentType: vid ? f.type : "image/jpeg", upsert: false });
        if (error) throw error;
        uploaded.push(path);
      }
      const { data, error } = await sb
        .from("comments")
        .insert({ user_id: user.id, target_type: targetType, target_key: targetKey, body, photos: uploaded })
        .select("status")
        .single();
      if (error) throw error;
      window.gtag?.("event", "comment_submit", { target_type: targetType, photos: uploaded.length });
      write("");
      setFiles([]);
      setComposeOpen(false);
      setMessage(data.status === "pending" ? t("c.cm.thanksPending") : t("c.cm.thanks"));
      setTick((t) => t + 1);
      void refreshStats();
    } catch (e) {
      if (uploaded.length) await sb.storage.from(COMMENT_BUCKET).remove(uploaded);
      const msg = e instanceof Error ? e.message : "";
      setMessage(msg.includes("Too many") ? t("c.cm.tooMany") : t("c.cm.failed"));
    }
    setBusy(false);
  };

  // Add a photo to a comment that is already posted (own comments only; the database checks that and the 5-photo limit).
  const addPhoto = async (commentId: string, file: File | undefined) => {
    if (!user || !file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setMessage(t("c.cm.onlyImages"));
    setMessage(null);
    setAddingTo(commentId);
    const sb = supabase();
    let path = "";
    try {
      const blob = await shrink(file);
      path = `${user.id}/${crypto.randomUUID()}.jpg`;
      const { error: upErr } = await sb.storage.from(COMMENT_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (upErr) throw upErr;
      const { error } = await sb.rpc("add_comment_photo", { p_comment: commentId, p_path: path });
      if (error) throw error;
      window.gtag?.("event", "comment_photo_added", { target_type: targetType });
      setTick((n) => n + 1);
    } catch {
      if (path) await sb.storage.from(COMMENT_BUCKET).remove([path]);
      setMessage(t("c.cm.failed"));
    }
    setAddingTo(null);
  };

  const remove = async (c: Mine) => {
    if (!confirm(t("c.cm.confirmDelete"))) return;
    const sb = supabase();
    if (c.photos.length) await sb.storage.from(COMMENT_BUCKET).remove(c.photos);
    const { error } = await sb.from("comments").delete().eq("id", c.id);
    if (!error) setTick((t) => t + 1);
  };

  const report = async (id: string, reason: string) => {
    if (!user) return signIn(t("c.cm.signInReport"));
    const { error } = await supabase().from("comment_reports").insert({ comment_id: id, reporter_id: user.id, reason });
    if (!error || error.code === "23505") {
      setReported((s) => new Set(s).add(id));
      setReporting(null);
    }
  };

  const toggleHeart = async (id: string) => {
    if (!user) return signIn(t("c.cm.heartSignIn"));
    const had = myHearts.has(id);
    const bump = (n: number) => {
      setMyHearts((s) => {
        const x = new Set(s);
        if (n > 0) x.add(id);
        else x.delete(id);
        return x;
      });
      setHearts((h) => ({ ...h, [id]: Math.max(0, (h[id] ?? 0) + n) }));
    };
    bump(had ? -1 : 1);                       // show the change at once, undo it if the database says no
    const sb = supabase();
    const { error } = had
      ? await sb.from("comment_hearts").delete().eq("comment_id", id).eq("user_id", user.id)
      : await sb.from("comment_hearts").insert({ comment_id: id, user_id: user.id });
    if (error && error.code !== "23505") bump(had ? 1 : -1);
    else if (!had) window.gtag?.("event", "comment_heart", { target_type: targetType });
  };

  const mineIds = new Set(mine.map((m) => m.id));
  const ranked = pub ?? [];   // already ordered by the database: most hearts first, ties newest first
  const waiting = mine.filter((m) => m.status === "pending");

  const card = (c: Pub, from?: { label: string; slug: string }) => (
          <article key={c.id} className="rounded-sm border border-line bg-paper-raised px-4 py-3.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Avatar avatar={c.avatar} photoPath={c.avatar_path} name={c.display_name} size={30} />
              {c.public_profile ? (
                <Link href={`/u/${encodeURIComponent(c.display_name)}`} className="text-base font-semibold text-matcha hover:text-forest hover:underline">
                  {c.display_name}
                </Link>
              ) : (
                <span className="text-base font-semibold text-matcha">{c.display_name}</span>
              )}
              {c.rating != null && Number(c.rating) > 0 && (
                <span className="inline-flex items-center" role="img" aria-label={t("c.rt.valuetext", { n: String(Number(c.rating)) })}>
                  <Stars value={Number(c.rating)} size={16} />
                </span>
              )}
              <TierBadge tier={c.tier} />
              <span className="text-xs text-ink-faint">{dateFmt.format(new Date(c.created_at))}</span>
              {from && (
                <span className="inline-flex items-center rounded-full border border-line-strong bg-paper px-2.5 py-0.5 text-xs text-ink-muted sm:ml-auto">
                  <Link href={`/cafes/${from.slug}`} className="hover:underline">
                    {t("c.cm.fromLoc", { where: from.label })}
                  </Link>
                </span>
              )}
              <HeartButton
                count={hearts[c.id] ?? 0}
                on={myHearts.has(c.id)}
                own={mineIds.has(c.id)}
                label={t("c.cm.heart")}
                labelOn={t("c.cm.unheart")}
                onClick={() => void toggleHeart(c.id)}
              />
            </div>
            {c.body.trim() && <p className="mt-2 whitespace-pre-line text-sm text-ink leading-relaxed">{c.body}</p>}
            <Photos paths={c.photos} who={c.display_name} />
            <div className="mt-2 text-xs text-ink-faint">
              {mineIds.has(c.id) ? (
                <span className="inline-flex flex-wrap items-center gap-3">
                  {(mine.find((m) => m.id === c.id)?.photos.length ?? 0) < MAX_PHOTOS && (
                    <label className={`inline-flex cursor-pointer items-center rounded-full border border-line-strong bg-paper-raised px-3 py-1 text-xs font-medium text-ink transition-colors hover:border-matcha hover:bg-matcha-soft ${addingTo === c.id ? "pointer-events-none opacity-50" : ""}`}>
                      {addingTo === c.id ? t("c.cm.addingPhoto") : t("c.cm.addPhoto")}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={addingTo === c.id}
                        onChange={(e) => {
                          const f = e.currentTarget.files?.[0];
                          e.currentTarget.value = "";
                          void addPhoto(c.id, f);
                        }}
                      />
                    </label>
                  )}
                  <button type="button" onClick={() => void remove(mine.find((m) => m.id === c.id)!)} className="underline hover:text-ink-muted">
                    {t("c.cm.delete")}
                  </button>
                </span>
              ) : reported.has(c.id) ? (
                t("c.cm.reported")
              ) : reporting === c.id ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  {t("c.cm.why")}
                  {REPORT_REASONS.map((reason) => (
                    <button key={reason.value} type="button" onClick={() => void report(c.id, reason.value)} className="rounded-full border border-line-strong px-2.5 py-0.5 hover:bg-matcha-soft">
                      {t(reason.key)}
                    </button>
                  ))}
                  <button type="button" onClick={() => setReporting(null)} className="underline">
                    {t("c.cm.cancel")}
                  </button>
                </span>
              ) : (
                <button type="button" onClick={() => (user ? setReporting(c.id) : signIn(t("c.cm.signInReport")))} className="underline hover:text-ink-muted">
                  {t("c.cm.report")}
                </button>
              )}
            </div>
          </article>
  );

  return (
    <section className="mt-6 rounded-md border-2 border-matcha bg-gradient-to-br from-matcha-soft to-paper-raised p-5 shadow-sm sm:p-6" aria-labelledby={`comments-${targetType}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`comments-${targetType}`} className="font-mono text-xs uppercase tracking-[0.2em] text-forest">
          {heading ?? t("c.cm.heading")}
        </h2>
        {!alwaysOpen && (
        <button
          type="button"
          aria-expanded={composeOpen}
          onClick={() => (user ? setComposeOpen((v) => !v) : signIn(t("c.cm.signInPrompt", { subject })))}
          className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper shadow-sm transition-colors hover:bg-forest"
        >
          {composeOpen ? t("c.cm.cancel") : t("c.cm.addLabel", { subject })}
        </button>
        )}
      </div>

      {(alwaysOpen || (user && composeOpen)) && (
        <div className="mt-4 rounded-sm border-2 border-line bg-paper-raised p-4">
          <label htmlFor={`comment-${targetType}`} className="sr-only">
            {t("c.cm.addLabel", { subject })}
          </label>
          <textarea
            id={`comment-${targetType}`}
            value={text}
            onChange={(e) => write(e.target.value.slice(0, MAX_CHARS))}
            rows={3}
            autoFocus={!alwaysOpen}   // never pull the page down to the box on load
            placeholder={placeholder ?? t("c.cm.placeholder")}
            className="w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-2 focus:outline-matcha"
          />
          {files.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {previews.map((src, i) => (
                <div key={src} className="relative">
                  {VIDEO_TYPE.test(files[i]?.type ?? "")
                    ? <video src={src} muted playsInline aria-label={t("c.cm.selected", { n: i + 1 })} className="h-20 w-20 rounded-sm border border-line bg-black object-cover" />
                    // eslint-disable-next-line @next/next/no-img-element -- local preview
                    : <img src={src} alt={t("c.cm.selected", { n: i + 1 })} className="h-20 w-20 rounded-sm border border-line object-cover" />}
                  <button
                    type="button"
                    onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}
                    aria-label={t("c.cm.removePhoto", { n: i + 1 })}
                    className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs text-paper"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" multiple className="sr-only" id={`photos-${targetType}`} onChange={(e) => addFiles(e.target.files)} />
            <label
              htmlFor={`photos-${targetType}`}
              onClick={(e) => { if (!user) { e.preventDefault(); signIn(t("c.cm.signInPrompt", { subject })); } }}
              className={`cursor-pointer rounded-full border border-line-strong bg-paper-raised px-4 py-2 text-sm text-ink hover:bg-matcha-soft ${files.length >= MAX_PHOTOS ? "pointer-events-none opacity-50" : ""}`}
            >
              {t("c.cm.addPhotos", { n: files.length, max: MAX_PHOTOS })}
            </label>
            <button
              type="button"
              onClick={() => void startPost()}
              disabled={busy || (!text.trim() && files.length === 0)}
              className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper transition-colors hover:bg-forest disabled:opacity-50"
            >
              {busy ? t("c.cm.posting") : t("c.cm.post")}
            </button>
            <span className="text-xs text-ink-faint tabular-nums">
              {text.trim().length}/{MAX_CHARS}
            </span>
          </div>
          <p className="mt-2 text-xs text-ink-faint">{t("c.cm.rules")}</p>
          {!user && (
            <p className="mt-2 text-sm text-ink-muted">
              <button type="button" onClick={() => signIn(t("c.cm.signInPrompt", { subject }))} className="text-matcha underline hover:text-forest">{t("c.cm.signIn")}</button> {t("c.cm.signInTail")}
            </p>
          )}
        </div>
      )}
      {askRating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4" onClick={() => setAskRating(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby={`rate-ask-${targetType}`} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-[10px] border border-line bg-paper-raised p-7 text-center shadow-lg">
            <h3 id={`rate-ask-${targetType}`} className="text-lg font-semibold text-ink text-balance">{t("c.cm.rateTitle", { subject })}</h3>
            <DragStars onRate={(n) => void rateThenPost(n)} hover={hoverStar} setHover={setHoverStar} label={(n) => t("c.rt.valuetext", { n: String(n) })} />
            <p className="mt-5">
              <button type="button" onClick={() => void rateThenPost(null)} className="text-xs text-ink-faint underline underline-offset-2 hover:text-ink-muted">
                {t("c.cm.rateSkip")}
              </button>
            </p>
          </div>
        </div>
      )}
      {message && (
        <p className="mt-3 text-sm text-ink-muted" aria-live="polite">
          {message}
        </p>
      )}

      {waiting.map((c) => (
        <article key={c.id} className="mt-4 rounded-sm border border-line bg-paper-raised px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">{t("c.cm.awaiting")}</p>
          {c.body.trim() && <p className="mt-1 whitespace-pre-line text-sm text-ink">{c.body}</p>}
          <Photos paths={c.photos} who={t("c.cm.you")} />
          <button type="button" onClick={() => void remove(c)} className="mt-2 text-sm text-ink-muted underline hover:text-ink">
            {t("c.cm.delete")}
          </button>
        </article>
      ))}

      <div className="mt-6 flex flex-col gap-4">
        {pub === null && <p className="text-sm text-ink-faint">{t("c.cm.loading")}</p>}
        {pub?.length === 0 && waiting.length === 0 && <p className="text-sm text-ink-muted">{t("c.cm.none")}</p>}
        {ranked.map((c) => card(c))}
        {needOthers && others.length > 0 && (
          <div className="mt-2 flex flex-col gap-4">
            <p className="text-sm text-ink-muted">{t("c.cm.othersNote")}</p>
            {others.map((c) => card(c, sibById.get(c.target_key ?? "")))}
          </div>
        )}
        {hasMore && (
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
            className="self-center rounded-full border border-line-strong bg-paper-raised px-5 py-2 text-sm text-ink hover:bg-matcha-soft disabled:opacity-50"
          >
            {loadingMore ? t("c.cm.loading") : t("c.cm.loadMore")}
          </button>
        )}
      </div>
    </section>
  );
}

// Five big stars you slide a finger (or the mouse) along and release to score, in half-star steps.
function DragStars({ onRate, hover, setHover, label }: { onRate: (n: number) => void; hover: number; setHover: (n: number) => void; label: (n: number) => string }) {
  const pad = useRef<HTMLDivElement | null>(null);
  const down = useRef(false);
  const at = (x: number) => {
    const r = pad.current!.getBoundingClientRect();
    return Math.max(0.5, Math.ceil(Math.max(0, Math.min(1, (x - r.left) / r.width)) * 10) / 2);
  };
  return (
    <div
      ref={pad}
      role="slider"
      tabIndex={0}
      autoFocus
      aria-valuemin={0.5}
      aria-valuemax={5}
      aria-valuenow={hover || undefined}
      aria-valuetext={hover ? label(hover) : undefined}
      className="mt-5 inline-flex cursor-pointer touch-none select-none rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-matcha"
      onPointerDown={(e) => {
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
        down.current = true;
        setHover(at(e.clientX));
      }}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse" || down.current) setHover(at(e.clientX));
      }}
      onPointerUp={(e) => {
        if (!down.current) return;
        down.current = false;
        onRate(at(e.clientX));
      }}
      onPointerCancel={() => {
        down.current = false;
        setHover(0);
      }}
      onPointerLeave={() => {
        if (!down.current) setHover(0);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); setHover(Math.min(5, (hover || 0) + 0.5)); }
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); setHover(Math.max(0.5, (hover || 1) - 0.5)); }
        else if ((e.key === "Enter" || e.key === " ") && hover) { e.preventDefault(); onRate(hover); }
      }}
    >
      <Stars value={hover} size={44} />
    </div>
  );
}
