"use client";

import { Photo } from "@/components/PhotoViewer";
import { AdminProducts } from "@/components/AdminProducts";
import Link from "@/i18n/Link";
import { useCallback, useEffect, useState } from "react";
import { commentPhotoUrl } from "@/components/Comments";
import { supabase } from "@/lib/supabase";
import { SUPPLIERS } from "@/lib/suppliers";

// The staff approvals queue: everything waiting for a decision, pre-reviewed automatically so the common case is one click.
// Verdicts: "valid" (green) = the checks that can be made automatically all agree; "look" (amber) = nothing wrong, but it cannot be proved
// automatically; "flag" (red) = something does not add up. The reasons are always shown.
type Req = { proof?: string | null; proof_files?: string[] | null;
  id: string; created_at: string; kind: "cafe_owner" | "wholesaler"; business: string; website: string | null; cafe_id: string | null; note: string | null;
  supplier_slug?: string | null; user_id: string; member: string; member_since: string; email: string | null; provider: string | null; full_name: string | null;
  ratings: number; comments: number; cafe_has_owner: boolean;
};
type Cmt = { id: string; created_at: string; member: string; target_type: string; target_key: string; body: string; photos: string[] };
type Rev = { id: string; created_at: string; member: string; product_id: number; body: string };
type Done = { id: string; decided_at: string; kind: "cafe_owner" | "wholesaler"; business: string; status: "approved" | "declined"; member: string; cafe_id: string | null; auto_reason?: string | null };
type Removal = { id: string; created_at: string; cafe_id: string; cafe_name: string | null; note: string | null; member: string | null; reports: number };
type Queue = { done?: Done[]; requests: Req[]; removals?: Removal[]; comments: Cmt[]; reviews: Rev[]; events: number; event_photos: number };
type WsReq = { slug: string; kind: "quote" | "sample" | "message"; status: string; created_at: string; body: string; member: string | null; business: string | null; email: string | null;
  on_site: boolean; has_email: boolean; contacted_at: string | null; cafe_claim_pending: boolean };
// A request still needs us when the wholesaler has no account here and we have not contacted them since the request was written.
const needsOutreach = (r: WsReq) => !r.on_site && r.status !== "delivered" && (!r.contacted_at || r.created_at > r.contacted_at);
function groupWs(rows: WsReq[]) {
  const by = new Map<string, WsReq[]>();
  for (const r of rows.filter(needsOutreach)) by.set(r.slug, [...(by.get(r.slug) ?? []), r]);
  return [...by.entries()].sort((a, b) => Math.max(...b[1].map((x) => +new Date(x.created_at))) - Math.max(...a[1].map((x) => +new Date(x.created_at))));
}
function WholesalerOutreachCard({ slug, rows, onDone }: { slug: string; rows: WsReq[]; onDone: () => void }) {
  const sup = SUPPLIERS.find((x) => x.slug === slug);
  const [busy, setBusy] = useState(false);
  const samples = rows.filter((r) => r.kind === "sample").length;
  const hasEmail = rows.some((r) => r.has_email);
  const held = rows.some((r) => r.status === "held");
  async function done() {
    setBusy(true);
    await supabase().rpc("admin_mark_wholesaler_contacted", { p_slug: slug });
    setBusy(false); onDone();
  }
  return (
    <li className="rounded-sm border-2 border-amber-400 bg-paper-raised p-4 text-sm text-ink">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">{sup?.name ?? slug} <span className="font-normal text-ink-muted">· not on MatchaDB yet</span></p>
        <p className="text-xs text-ink-muted">{rows.length} request{rows.length === 1 ? "" : "s"}{samples ? `, ${samples} for samples` : ""}</p>
      </div>
      <p className="mt-1 text-ink-muted">
        {hasEmail ? "We hold a trade email for them, but automatic emails are switched off, so contact them yourself." : "No email on file: contact them yourself."}
        {held ? " Some requests are held until you approve the café claim." : ""}
        {sup?.url ? <> {" "}<a href={sup.url} target="_blank" rel="noopener noreferrer" className="text-matcha underline hover:text-forest">Their wholesale page</a></> : null}
      </p>
      <ul className="mt-2 flex flex-col gap-2">
        {rows.map((r, i) => (
          <li key={i} className="rounded-sm bg-paper px-3 py-2">
            <p className="text-xs text-ink-faint">{r.kind === "sample" ? "Sample request" : r.kind === "quote" ? "Quote request" : "Message"} · {r.status === "held" ? "held for your approval" : r.status === "waiting" ? "waiting for the wholesaler to sign up" : r.status === "email" ? "waiting for you to contact them" : r.status} · {new Date(r.created_at).toLocaleString()}</p>
            <p className="text-ink">{r.business ?? r.member ?? "A café"}{r.email ? <span className="text-ink-faint"> · {r.email}</span> : null}</p>
            <p className="mt-1 whitespace-pre-line text-ink-muted">{r.body.length > 400 ? r.body.slice(0, 400) + "…" : r.body}</p>
          </li>
        ))}
      </ul>
      <button type="button" disabled={busy} onClick={done} className="mt-3 rounded-sm border-2 border-matcha px-3 py-1.5 text-xs font-semibold text-matcha hover:bg-matcha-soft disabled:opacity-50">{busy ? "Saving…" : "I have contacted them"}</button>
    </li>
  );
}
type Match = { id: string; name: string; city: string; cc: string; host: string | null; score: number; slug: string };
type Verdict = { level: "valid" | "look" | "flag"; reasons: string[]; matches: Match[]; cafeId: string | null };

const FREE = new Set(["gmail.com", "googlemail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "me.com", "live.com", "aol.com", "proton.me", "protonmail.com", "msn.com", "gmx.com", "mail.com"]);
const host = (u: string | null) => {
  try {
    return u ? new URL(/^https?:/.test(u) ? u : "https://" + u).hostname.replace(/^www\./, "").toLowerCase() : null;
  } catch {
    return null;
  }
};
const root = (h: string) => h.split(".").slice(-2).join(".");
const tok = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
const chip = { valid: "border-matcha bg-matcha-soft text-forest", look: "border-amber-500 bg-amber-100 text-amber-950", flag: "border-red-700 bg-red-100 text-red-900" } as const;
const label = { valid: "Looks valid", look: "Take a look", flag: "Red flag" } as const;
const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 90 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

async function review(r: Req): Promise<Verdict> {
  const reasons: string[] = [];
  let level = "valid" as Verdict["level"];
  const bump = (to: Verdict["level"]) => { if (to === "flag" || (to === "look" && level === "valid")) level = to; };
  const domain = (r.email ?? "").split("@")[1]?.toLowerCase() ?? "";
  const free = FREE.has(domain);
  const given = host(r.website);
  let matches: Match[] = [];
  if (r.kind === "cafe_owner") {
    try {
      matches = (await fetch(`/api/cafes/match?name=${encodeURIComponent(r.business)}`).then((x) => x.json())) as Match[];
    } catch {
      matches = [];
    }
  }
  const best = matches[0] ?? null;
  const cafeId = r.cafe_id ?? (matches.length === 1 || (best && best.score >= 0.95 && (matches[1]?.score ?? 0) < 0.9) ? best?.id ?? null : null);
  const target = cafeId ? matches.find((m) => m.id === cafeId) ?? null : null;
  if (r.cafe_has_owner) { reasons.push("This café already has an owner account."); bump("flag"); }
  // 1. sign-in email vs a website we know for the business
  const known = given ?? target?.host ?? null;
  if (!free && domain) {
    if (known && root(known) === root(domain)) reasons.push(`Signed up with a ${domain} address that matches the business website (${known}).`);
    else if (known) { reasons.push(`Email is at ${domain}, but the business website is ${known}.`); bump("flag"); }
    else { reasons.push(`Signed up with a ${domain} address; no website to compare it with.`); bump("look"); }
  } else if (free) {
    reasons.push(`Signed up with a ${domain || "personal"} email, which is normal for a small business.`);
  }
  // 2. Google account name vs business name
  if (r.full_name) {
    const a = tok(r.full_name), b = tok(r.business);
    if (a && b && (a === b || a.includes(b) || b.includes(a))) reasons.push(`The Google account name ("${r.full_name}") matches the business name.`);
  }
  // 3. is there a café of that name on the map
  if (r.kind === "cafe_owner") {
    if (target) reasons.push(`Matches a café on the map: ${target.name}, ${target.city}.`);
    else if (matches.length > 1) { reasons.push(`${matches.length} cafés on the map have a similar name (${matches.slice(0, 3).map((m) => m.city).join(", ")}). Pick the right one.`); bump("look"); }
    else { reasons.push("No café with this name is on the map."); bump("look"); }
  } else {
    if (!given) { reasons.push("No website given for the wholesaler."); bump("look"); }
  }
  // 4. website given but different from the café's own site
  if (given && target?.host && root(given) !== root(target.host)) { reasons.push(`The website given (${given}) differs from the café's site (${target.host}).`); bump("look"); }
  // 5. a note, brand-new empty account
  if (!r.note) reasons.push("No note from the requester.");
  if (r.ratings + r.comments === 0) reasons.push("No other activity on the account yet (normal for a new owner).");
  return { level, reasons, matches, cafeId };
}

// What the person sent to show the business is theirs. Their words are shown as plain text (never as links to click); photos open from private storage.
function Proof({ text, files }: { text?: string | null; files: string[] }) {
  const [urls, setUrls] = useState<string[]>([]);
  const key = files.join("|");
  useEffect(() => {
    let live = true;
    if (key) void supabase().storage.from("claim-proofs").createSignedUrls(key.split("|"), 3600).then(({ data }) => live && setUrls((data ?? []).flatMap((d) => (d.signedUrl ? [d.signedUrl] : []))));
    return () => { live = false; };
  }, [key]);
  return (
    <div className="mt-2 rounded-sm border border-matcha bg-matcha-soft p-3 text-sm text-ink">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Their proof</p>
      {text && <p className="mt-1 whitespace-pre-line break-words">{text}</p>}
      {urls.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-2">
          {urls.map((u, i) => (
            <a key={u} href={u} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived link */}
              <img src={u} alt={`Proof photo ${i + 1}`} className="h-28 w-28 rounded-sm border border-line object-cover" />
            </a>
          ))}
        </p>
      )}
    </div>
  );
}

function RequestCard({ r, onDone }: { r: Req; onDone: () => void }) {
  const [v, setV] = useState<Verdict | null>(null);
  const [cafe, setCafe] = useState<string>("");
  const [sups, setSups] = useState<{ slug: string; name: string }[]>([]);
  const [supplier, setSupplier] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void review(r).then((x) => { if (live) { setV(x); setCafe(x.cafeId ?? ""); } });
    return () => { live = false; };
  }, [r]);
  useEffect(() => {
    if (r.kind !== "wholesaler") return;
    let live = true;
    fetch("/api/suppliers/lookup?all=1").then((x) => x.json()).then((list: { slug: string; name: string }[]) => {
      if (!live) return;
      setSups(list);
      const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
      const want = key(r.business);
      const hit = want.length >= 3 ? list.find((s) => key(s.name) === want) ?? list.find((s) => key(s.name).includes(want) || want.includes(key(s.name))) : undefined;
      if (r.supplier_slug) setSupplier(r.supplier_slug);   // they claimed this listing from its own page
      else if (hit) setSupplier(hit.slug);
    }).catch(() => {});
    return () => { live = false; };
  }, [r.kind, r.business, r.supplier_slug]);
  const decide = async (approve: boolean) => {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase().rpc("admin_decide_request", { p_id: r.id, p_approve: approve, p_cafe_id: approve && r.kind === "cafe_owner" ? cafe || null : null, p_supplier_slug: approve && r.kind === "wholesaler" ? supplier || null : null });
    setBusy(false);
    if (error || !data) return setMsg("That didn't go through. Reload and try again.");
    // decided: the photos they sent to prove it are no longer needed
    if (r.proof_files?.length) await supabase().storage.from("claim-proofs").remove(r.proof_files);
    onDone();
  };
  return (
    <li className="rounded-sm border-2 border-line bg-paper-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-ink">
          <span className="mr-2 rounded-full bg-matcha px-2.5 py-0.5 text-xs text-paper">{r.kind === "cafe_owner" ? "Café claim" : "Wholesaler"}</span>
          {r.kind === "cafe_owner" && v && (
            cafe ? <span className="mr-2 rounded-full border border-matcha px-2.5 py-0.5 text-xs text-forest">Claims a café already on the map</span>
            : v.matches.length ? <span className="mr-2 rounded-full border border-gold px-2.5 py-0.5 text-xs text-gold">Pick which café on the map</span>
            : <span className="mr-2 rounded-full border border-red-800 px-2.5 py-0.5 text-xs text-red-800">New café, not on the map yet</span>
          )}
          {r.business}
        </p>
        {v && <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${chip[v.level]}`}>{label[v.level]}</span>}
      </div>
      <p className="mt-1 text-sm text-ink-muted">
        Member <Link href={`/u/${encodeURIComponent(r.member)}`} className="text-matcha underline">{r.member}</Link> · asked {ago(r.created_at)} · on the site since {new Date(r.member_since).toLocaleDateString()}
        {r.email ? ` · ${r.email}` : ""} {r.provider ? `(${r.provider})` : ""}
      </p>
      {(r.website || r.note) && (
        <p className="mt-1 text-sm text-ink-muted">
          {r.website && <>Website: <a href={/^https?:/.test(r.website) ? r.website : "https://" + r.website} target="_blank" rel="noopener noreferrer" className="text-matcha underline">{r.website}</a> </>}
          {r.note && <>· Note: “{r.note}”</>}
        </p>
      )}
      {(r.proof || r.proof_files?.length) && <Proof text={r.proof} files={r.proof_files ?? []} />}
      {v === null ? <p className="mt-3 text-sm text-ink-faint">Reviewing…</p> : (
        <ul className="mt-3 flex flex-col gap-1 text-sm text-ink-muted">
          {v.reasons.map((x) => <li key={x} className="flex gap-2"><span aria-hidden="true">•</span><span>{x}</span></li>)}
        </ul>
      )}
      {v && r.kind === "cafe_owner" && !cafe && !v.matches.length && (
        <p className="mt-3 rounded-sm border border-red-800 bg-paper p-2 text-sm text-red-800">Nothing on the map matches this business. Treat it as a new café proposal: check it exists and sells matcha, add it to the map, then link it below and approve. Approving without linking only upgrades the account.</p>
      )}
      {v && r.kind === "cafe_owner" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor={`cafe-${r.id}`} className="text-ink-muted">Link to café:</label>
          <select id={`cafe-${r.id}`} value={cafe} onChange={(e) => setCafe(e.target.value)} className="rounded-sm border border-line-strong bg-paper px-2 py-1.5 text-sm">
            <option value="">(none yet)</option>
            {v.matches.map((m) => <option key={m.id} value={m.id}>{m.name}, {m.city}</option>)}
          </select>
          {cafe && v.matches.find((m) => m.id === cafe) && <Link href={`/cafes/${v.matches.find((m) => m.id === cafe)!.slug}`} className="text-matcha underline">Open its page</Link>}
        </div>
      )}
      {r.kind === "wholesaler" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor={`sup-${r.id}`} className="text-ink-muted">Link to wholesale listing:</label>
          <select id={`sup-${r.id}`} value={supplier} onChange={(e) => setSupplier(e.target.value)} className="max-w-xs rounded-sm border border-line-strong bg-paper px-2 py-1.5 text-sm">
            <option value="">(none yet)</option>
            {sups.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
          </select>
          {supplier && <Link href={`/wholesale/${supplier}`} className="text-matcha underline">Open its page</Link>}
          {!supplier && <span className="text-xs text-ink-faint">Not in the directory? Add it to the directory first, then link it. Without a link the owner can only edit products.</span>}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || v === null} onClick={() => void decide(true)} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">Approve</button>
        <button type="button" disabled={busy || v === null} onClick={() => void decide(false)} className="rounded-full border border-line-strong px-5 py-2 text-sm text-ink hover:bg-matcha-soft disabled:opacity-50">Decline</button>
        {msg && <span className="text-sm text-red-800">{msg}</span>}
      </div>
    </li>
  );
}

const SPAM = /(https?:\/\/|www\.|\.com\b|@\w+\.\w+|\+?\d[\d\s().-]{8,}|whatsapp|telegram|crypto|casino|loan|seo\b)/i;
function ContentCard({ kind, id, who, when, where, body, photos, onDone }: { kind: "comment" | "review"; id: string; who: string; when: string; where: string; body: string; photos?: string[]; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const flags = [SPAM.test(body) ? "Contains a link, email or phone number." : null, body.length > 20 && body === body.toUpperCase() ? "All capitals." : null, body.trim().length < 12 ? "Very short." : null].filter(Boolean) as string[];
  const level: Verdict["level"] = flags.length ? "look" : "valid";
  const set = async (status: "approved" | "hidden") => {
    setBusy(true);
    await supabase().rpc("admin_set_status", { p_kind: kind, p_ref: id, p_status: status });
    setBusy(false);
    onDone();
  };
  return (
    <li className="rounded-sm border-2 border-line bg-paper-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink"><span className="mr-2 rounded-full border border-line-strong px-2.5 py-0.5 text-xs text-ink-muted">{kind === "comment" ? "Review with photos" : "Review"}</span><strong>{who}</strong> on {where} · {ago(when)}</p>
        <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${chip[level]}`}>{label[level]}</span>
      </div>
      <p className="mt-2 whitespace-pre-line text-sm text-ink">{body}</p>
      {flags.length > 0 && <ul className="mt-2 text-sm text-amber-950">{flags.map((f) => <li key={f}>• {f}</li>)}</ul>}
      {photos && photos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <Photo key={p} index={i} photos={photos.map((x) => ({ src: commentPhotoUrl(x), alt: "Photo awaiting approval" }))} imgClass="h-24 w-24 rounded-sm border border-line object-cover" />
          ))}
        </div>
      )}
      <div className="mt-3 flex gap-3">
        <button type="button" disabled={busy} onClick={() => void set("approved")} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">Approve</button>
        <button type="button" disabled={busy} onClick={() => void set("hidden")} className="rounded-full border border-line-strong px-5 py-2 text-sm text-ink hover:bg-matcha-soft disabled:opacity-50">Hide</button>
      </div>
    </li>
  );
}

function RemovalCard({ r, onDone }: { r: Removal; onDone: () => void }) {
  const [cafe, setCafe] = useState<{ name: string; city: string; slug: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/cafes/lookup?ids=${r.cafe_id}`).then((x) => x.json()).then((j: { name: string; city: string; slug: string }[]) => live && j[0] && setCafe(j[0])).catch(() => {});
    return () => { live = false; };
  }, [r.cafe_id]);
  const decide = async (remove: boolean) => {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase().rpc("admin_resolve_removal", { p_id: r.id, p_remove: remove });
    setBusy(false);
    if (error || !data) setMsg("That didn't go through. Reload and try again.");
    else onDone();
  };
  return (
    <li className="rounded-sm border-2 border-line bg-paper-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-ink">
          <span className="mr-2 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800">Café removal</span>
          {cafe ? <Link href={`/cafes/${cafe.slug}`} className="underline decoration-line-strong hover:text-matcha">{cafe.name}, {cafe.city}</Link> : r.cafe_name ?? r.cafe_id}
        </p>
        {r.reports > 1 && <span className="rounded-full border border-amber-500 bg-amber-100 px-3 py-0.5 text-xs font-semibold text-amber-950">{r.reports} reports</span>}
      </div>
      <p className="mt-1 text-sm text-ink-muted">
        {r.member ? <>Member <Link href={`/u/${encodeURIComponent(r.member)}`} className="text-matcha underline">{r.member}</Link> · </> : null}said it doesn&apos;t serve matcha · {ago(r.created_at)}
      </p>
      {r.note && <p className="mt-2 text-sm text-ink">“{r.note}”</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={() => void decide(true)} className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">Remove from map</button>
        <button type="button" disabled={busy} onClick={() => void decide(false)} className="rounded-full border border-line-strong px-5 py-2 text-sm text-ink hover:bg-matcha-soft disabled:opacity-50">Keep on map</button>
        {msg && <span className="text-sm text-red-800">{msg}</span>}
      </div>
    </li>
  );
}

/** How many things are waiting (for the tab badge). */
export function useQueueCount(enabled: boolean): number | null {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () => Promise.all([supabase().rpc("admin_queue"), supabase().rpc("admin_wholesale_requests")]).then(([{ data, error }, w]) => {
      if (!live || error || !data) return;
      const q = data as Queue;
      const out = !w.error && Array.isArray(w.data) ? groupWs(w.data as WsReq[]).length : 0;
      setN(q.requests.length + (q.removals?.length ?? 0) + q.events + q.event_photos + out);
    });
    void load();
    const id = setInterval(load, 60000);
    return () => { live = false; clearInterval(id); };
  }, [enabled]);
  return n;
}

function DoneRow({ d }: { d: Done }) {
  const [cafe, setCafe] = useState<{ name: string; city: string; slug: string } | null>(null);
  useEffect(() => {
    let live = true;
    if (d.cafe_id) fetch(`/api/cafes/lookup?ids=${d.cafe_id}`).then((r) => r.json()).then((j: { name: string; city: string; slug: string }[]) => live && j[0] && setCafe(j[0])).catch(() => {});
    return () => { live = false; };
  }, [d.cafe_id]);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
      <span className="min-w-0">
        <span className={`mr-2 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${d.status === "approved" ? chip.valid : chip.look}`}>{d.status === "approved" ? "Approved" : "Declined"}</span>
        {d.auto_reason && <span title={d.auto_reason} className="mr-2 rounded-full bg-matcha px-2.5 py-0.5 text-xs font-semibold text-paper">👍 Auto verified</span>}
        <strong className="text-ink">{d.business}</strong> <span className="text-ink-faint">· {d.kind === "cafe_owner" ? "café claim" : "wholesaler"} · {ago(d.decided_at)}{d.auto_reason ? ` · ${d.auto_reason}` : ""}</span>
      </span>
      <span className="flex flex-wrap gap-4">
        <Link href={`/u/${encodeURIComponent(d.member)}`} className="text-matcha underline hover:text-forest">Business profile</Link>
        {cafe && <Link href={`/cafes/${cafe.slug}`} className="text-matcha underline hover:text-forest">Café page ({cafe.city})</Link>}
      </span>
    </li>
  );
}

export function AdminApprovals({ onOpenEvents }: { onOpenEvents: () => void }) {
  const [q, setQ] = useState<Queue | null | "error">(null);
  const [ws, setWs] = useState<WsReq[]>([]);
  const load = useCallback(() => {
    void supabase().rpc("admin_queue").then(({ data, error }) => setQ(error || !data ? "error" : (data as Queue)));
    void supabase().rpc("admin_wholesale_requests").then(({ data, error }) => setWs(error || !Array.isArray(data) ? [] : (data as WsReq[])));
  }, []);
  useEffect(load, [load]);
  if (q === null) return <p className="mt-4 text-sm text-ink-faint">Loading…</p>;
  if (q === "error") return <p className="mt-4 text-sm text-ink-muted">The queue isn&apos;t available yet. Run <code>supabase/admin_queue.sql</code> in the Supabase SQL editor once.</p>;
  const outreach = groupWs(ws);
  const total = q.requests.length + (q.removals?.length ?? 0) + q.events + q.event_photos + outreach.length;
  return (
    <section className="mt-4" aria-label="Approvals queue">
      {total === 0 ? (
        <p className="rounded-sm border-2 border-matcha bg-matcha-soft px-4 py-5 text-ink">Nothing is waiting for you.</p>
      ) : (
        <p className="text-sm text-ink-muted">{total} waiting. Each has been checked automatically; the green ones are one click. Comments, reviews, events and photos go live as soon as they are posted; hide anything from the Activity feed or Event posts.</p>
      )}
      {q.requests.length > 0 && (
        <div className="mt-5">
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Café claims and wholesaler requests ({q.requests.length})</h2>
          <ul className="mt-2 flex flex-col gap-3">{q.requests.map((r) => <RequestCard key={r.id} r={r} onDone={load} />)}</ul>
        </div>
      )}
      {outreach.length > 0 && (
        <div className="mt-5">
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Wholesalers to contact ({outreach.length})</h2>
          <p className="mt-1 text-sm text-ink-muted">Cafés have asked these wholesalers for samples or quotes, but the wholesalers have no account here, so nobody on their side knows yet.</p>
          <ul className="mt-2 flex flex-col gap-3">{outreach.map(([slug, rows]) => <WholesalerOutreachCard key={slug} slug={slug} rows={rows} onDone={load} />)}</ul>
        </div>
      )}
      {q.removals && q.removals.length > 0 && (
        <div className="mt-5">
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Café removal ({q.removals.length})</h2>
          <ul className="mt-2 flex flex-col gap-3">{q.removals.map((r) => <RemovalCard key={r.id} r={r} onDone={load} />)}</ul>
        </div>
      )}
      {q.done && q.done.length > 0 && (
        <div className="mt-6">
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Completed (last 30 days)</h2>
          <ul className="mt-2 divide-y divide-line rounded-sm border-2 border-line bg-paper-raised">{q.done.map((d) => <DoneRow key={d.id} d={d} />)}</ul>
        </div>
      )}
      <AdminProducts />
      {(q.events > 0 || q.event_photos > 0) && (
        <div className="mt-5">
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Events</h2>
          <div className="mt-2 rounded-sm border-2 border-line bg-paper-raised p-4 text-sm text-ink">
            {q.events} event{q.events === 1 ? "" : "s"} (a place we couldn't find automatically) and {q.event_photos} photo{q.event_photos === 1 ? "" : "s"} waiting.{" "}
            <button type="button" onClick={onOpenEvents} className="text-matcha underline hover:text-forest">Review them in the Event posts tab</button>
          </div>
        </div>
      )}
    </section>
  );
}
