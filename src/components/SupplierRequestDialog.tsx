"use client";

import Link from "@/i18n/Link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ClaimProof } from "@/components/ClaimProof";
import { supabase } from "@/lib/supabase";
import { useT } from "@/i18n/client";
import { useAccountType } from "@/lib/use-account-type";
import { skipNamePrompt } from "@/lib/claim-intent";
import { clearDraft, saveDraft, type Buyer, type RequestDraft, type RequestKind } from "@/lib/request-draft";

// A quote, sample or message to one or several wholesalers, open to anyone (2026-12-07). Someone who is not yet a verified café
// first finds their café on the map (or adds it), then writes. Signed out, the draft is kept and sends itself after sign-in.
// The database sends a verified café's request at once and holds anyone else's until the café claim is approved (supabase/b2b_flow.sql).
export type { RequestKind };
type Result = { ok: boolean; error?: string; held?: boolean; inbox?: number; emailed?: number; waiting?: number; closed?: number; already?: number };
type Found = { id: string; name: string; place: string };
type Step = "find" | "add" | "none" | "write";

// Optional details a wholesaler needs to answer a quote or sample request properly. They are written into the message as plain lines,
// so nothing about how requests are stored or delivered changes (and the wholesaler reads them in their inbox like any message).
const DETAIL_FIELDS: { key: string; label: string; ph: string; options?: string[] }[] = [
  { key: "use", label: "What it is for", ph: "", options: ["Drinks and lattes", "Ceremonial / straight tea", "Baking and culinary", "Retail packs to resell", "Not sure yet"] },
  { key: "volume", label: "How much, how often", ph: "e.g. 2 kg a month" },
  { key: "packaging", label: "Packaging", ph: "e.g. 1 kg bags, 100 g tins" },
  { key: "country", label: "Deliver to (country)", ph: "e.g. United States" },
  { key: "needed", label: "Needed by", ph: "e.g. end of January" },
  { key: "certs", label: "Certifications needed", ph: "e.g. organic, JAS" },
];
const detailLines = (d: Record<string, string>) => DETAIL_FIELDS.map((f) => (d[f.key]?.trim() ? `${f.label}: ${d[f.key].trim().replace(/\s+/g, " ").slice(0, 80)}` : "")).filter(Boolean);

const ERRORS: Record<string, string> = {
  name: "Please add your name.",
  business: "Please add your café's name.",
  length: "Please write a message of up to 900 characters.",
  rate: "You have sent a lot of requests. Please try again tomorrow.",
  cafes_only: "Requests can only be sent by cafés. This account is set up as another kind of business.",
};

export function SupplierRequestDialog({ suppliers, kind: initial, pickKind = false, onClose, draft, sampleTerms = null }: {
  sampleTerms?: string | null;   // what the supplier says about samples, shown when a café asks for one
  suppliers: { slug: string; name: string }[];
  kind: RequestKind;
  pickKind?: boolean;      // the quote board lets the café choose between a quote and a sample request
  onClose: () => void;
  draft?: RequestDraft;    // written before signing in: send it now
}) {
  const t = useT();
  const { user, ready, signIn } = useAuth();
  const uid = user?.id ?? null;
  const type = useAccountType();
  const [kind, setKind] = useState<RequestKind>(draft?.kind ?? initial);
  const [text, setText] = useState(draft?.text ?? "");
  const [name, setName] = useState(draft?.name ?? "");
  const [place, setPlace] = useState(draft?.place ?? "");
  const [details, setDetails] = useState<Record<string, string>>({});
  const [buyer, setBuyer] = useState<Buyer | null>(draft?.buyer ?? null);
  const [step, setStep] = useState<Step>(draft ? "write" : "find");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Result | null>(null);
  const resumed = useRef(false);
  const lines = kind === "message" ? [] : detailLines(details);
  // what is actually sent: the café's words, then the details as lines
  const composed = text.trim() + (lines.length ? `\n\n${lines.join("\n")}` : "");
  const tooLong = composed.length > 900;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // a verified café, or one already waiting for approval, goes straight to writing
  useEffect(() => {
    if (!uid) return;
    let live = true;
    void (async () => {
      const sb = supabase();
      const [card, claim] = await Promise.all([
        sb.from("buyer_cards").select("contact_name, place").eq("user_id", uid).maybeSingle(),
        sb.from("account_requests").select("business, cafe_id, website").eq("kind", "cafe_owner").eq("status", "pending").limit(1).maybeSingle(),
      ]);
      if (!live) return;
      const c = card.data as { contact_name: string | null; place: string | null } | null;
      if (c?.contact_name) setName((v) => v || c.contact_name!);
      if (c?.place) setPlace((v) => v || c.place!);
      const p = claim.data as { business: string; cafe_id: string | null; website: string | null } | null;
      if (p) {
        setBuyer((v) => v ?? { cafeId: p.cafe_id, business: p.business, website: p.website ?? "" });
        setStep("write");
      }
    })();
    return () => { live = false; };
  }, [uid]);
  useEffect(() => {
    if (type !== "cafe_owner" || !uid) return;
    let live = true;
    setStep("write");
    void (async () => {
      const { data } = await supabase().from("cafe_owners").select("cafe_id").eq("user_id", uid).limit(1).maybeSingle();
      const id = (data as { cafe_id: string } | null)?.cafe_id;
      if (!id) return;
      const hit = (await fetch(`/api/cafes/lookup?ids=${id}`).then((r) => r.json()).catch(() => [])) as { city: string }[];
      if (live && hit[0]?.city) setPlace((v) => v || hit[0].city);
    })();
    return () => { live = false; };
  }, [type, uid]);

  useEffect(() => {
    if (step !== "find" || q.trim().length < 3) { setFound(null); return; }
    let live = true;
    const timer = setTimeout(() => {
      fetch(`/api/cafes/find?q=${encodeURIComponent(q.trim())}`).then((r) => r.json()).then((j: Found[]) => live && setFound(j)).catch(() => live && setFound([]));
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [q, step]);

  const send = useCallback(async () => {
    setBusy(true);
    setErr(null);
    const sb = supabase();
    const { data, error } = await sb.rpc("buyer_request", {
      p_kind: kind, p_slugs: suppliers.map((s) => s.slug), p_body: composed, p_name: name, p_place: place,
      p_cafe_id: buyer?.cafeId ?? null, p_business: buyer?.business ?? null, p_website: buyer?.website || null,
    });
    let r = data as Result | null;
    if (error || !r?.ok) {
      setBusy(false);
      return setErr(ERRORS[r?.error ?? ""] ?? "That did not send. Please try again.");
    }
    clearDraft();
    // signed in with the café's own address: approved on the spot, and the held request goes out with it
    if (r.held && buyer?.cafeId) {
      const ok = await sb.rpc("auto_approve_my_request");
      if (ok.data === true) r = { ok: true, inbox: suppliers.length };
    }
    setBusy(false);
    setDone(r);
  }, [kind, suppliers, composed, name, place, buyer]);

  // back from signing in: send what was written
  useEffect(() => {
    if (!draft || !ready || !uid || resumed.current) return;
    resumed.current = true;
    void send();
  }, [draft, ready, uid, send]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || !name.trim() || busy || tooLong) return;
    if (uid) return void send();
    saveDraft({ suppliers, kind, text: composed, name, place, buyer });
    skipNamePrompt();
    onClose();
    signIn("Sign in to send your request. We kept what you wrote.");
  }

  const one = suppliers.length === 1 ? suppliers[0].name : null;
  const title = kind === "quote" ? t("c.wsr.quote.h") : kind === "sample" ? t("c.wsr.sample.h") : t("c.wsr.message.h");
  const to = one ? t("c.wsr.to.one", { name: one }) : t("c.wsr.to.many", { n: suppliers.length });
  const hint = kind === "quote" ? t("c.wsr.quote.ph") : kind === "sample" ? t("c.wsr.sample.ph") : t("c.wsr.message.ph");
  const primary = "rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-forest disabled:opacity-50";
  const quiet = "text-sm text-ink-muted underline hover:text-ink";
  const input = "mt-1 w-full rounded-sm border border-line-strong bg-paper px-3 py-2.5 text-base text-ink placeholder:text-ink-faint focus:border-matcha focus:outline-none sm:text-sm";
  const chip = (on: boolean) => `rounded-full border px-4 py-1.5 text-sm transition-colors ${on ? "border-matcha bg-matcha text-paper" : "border-line-strong bg-paper text-ink hover:bg-matcha-soft"}`;
  const sent = (done?.inbox ?? 0) + (done?.emailed ?? 0) + (done?.waiting ?? 0);
  const eyebrow = <p className="font-mono text-[0.65rem] uppercase tracking-[0.2em] text-forest">{to}</p>;
  const pick = (b: Buyer, town: string) => {
    setBuyer(b);
    if (town) setPlace(town);
    setStep("write");
  };

  let body: React.ReactNode;
  if (done) {
    body = (
      <div role="status">
        <h2 id="wsr-h" className="font-display text-xl font-semibold text-ink">
          {done.held ? "Saved. It sends once your café is confirmed." : sent > 0 ? t("c.wsr.done.h") : t("c.wsr.done.none")}
        </h2>
        {done.held ? (
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            We check that you are with {buyer?.business}, then your request goes out by itself and we email you. Replies arrive in your MatchaDB messages.
          </p>
        ) : (
          <>
            <ul className="mt-3 flex flex-col gap-1.5 text-sm leading-relaxed text-ink-muted">
              {(done.inbox ?? 0) > 0 && <li>{t("c.wsr.done.inbox", { n: done.inbox ?? 0 })}</li>}
              {(done.emailed ?? 0) > 0 && <li>{t("c.wsr.done.emailed", { n: done.emailed ?? 0 })}</li>}
              {(done.waiting ?? 0) > 0 && <li>{t("c.wsr.done.waiting", { n: done.waiting ?? 0 })}</li>}
              {(done.closed ?? 0) > 0 && <li>{t("c.wsr.done.closed", { n: done.closed ?? 0 })}</li>}
              {(done.already ?? 0) > 0 && <li>{t("c.wsr.done.already", { n: done.already ?? 0 })}</li>}
            </ul>
            {sent > 0 && <p className="mt-3 text-sm leading-relaxed text-ink-muted">{t("c.wsr.done.next")}</p>}
          </>
        )}
        {done.held && <ClaimProof kind="cafe_owner" />}
        <button type="button" onClick={onClose} className={`${primary} mt-5`}>OK</button>
      </div>
    );
  } else if (draft && !err) {
    body = <p id="wsr-h" className="text-sm text-ink-muted" role="status">Sending your request…</p>;
  } else if (uid && type === null) {
    body = <p id="wsr-h" className="text-sm text-ink-muted">One moment…</p>;
  } else if (step === "find") {
    body = (
      <div>
        {eyebrow}
        <h2 id="wsr-h" className="mt-1 font-display text-xl font-semibold text-ink">Let&apos;s find your café</h2>
        <label htmlFor="wsr-find" className="mt-3 block text-sm text-ink-muted">Café name, and town if the name is common</label>
        <input id="wsr-find" autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Blue Door Austin" className={input} />
        {found && (
          <ul className="mt-2 flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded-sm border border-line bg-paper">
            {found.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => pick({ cafeId: c.id, business: c.name, website: "" }, c.place)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-matcha-soft">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink">{c.name}</span>
                    <span className="block truncate text-xs text-ink-faint">{c.place}</span>
                  </span>
                  <span className="shrink-0 text-xs font-medium text-forest">This is mine</span>
                </button>
              </li>
            ))}
            {found.length === 0 && <li className="px-3 py-2.5 text-sm text-ink-muted">No café found by that name.</li>}
          </ul>
        )}
        <button type="button" onClick={() => { setBuyer({ cafeId: null, business: q.trim(), website: "" }); setStep("add"); }} className="mt-4 w-full rounded-full border border-matcha px-5 py-2.5 text-sm font-medium text-forest hover:bg-matcha-soft">
          My café isn&apos;t listed, add it
        </button>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <button type="button" onClick={() => setStep("none")} className="text-xs text-ink-faint underline hover:text-ink">I am not associated with a café</button>
          <button type="button" onClick={onClose} className={quiet}>{t("c.wsmsg.close")}</button>
        </div>
      </div>
    );
  } else if (step === "add") {
    body = (
      <form onSubmit={(e) => { e.preventDefault(); if (buyer && buyer.business.trim().length > 1 && place.trim()) setStep("write"); }}>
        {eyebrow}
        <h2 id="wsr-h" className="mt-1 font-display text-xl font-semibold text-ink">Tell us about your café</h2>
        <p className="mt-1 text-sm text-ink-muted">We&apos;ll add it to the map.</p>
        <label htmlFor="wsr-biz" className="mt-3 block text-sm text-ink-muted">Café name</label>
        <input id="wsr-biz" autoFocus required maxLength={80} value={buyer?.business ?? ""} onChange={(e) => setBuyer({ cafeId: null, business: e.target.value, website: buyer?.website ?? "" })} className={input} />
        <label htmlFor="wsr-town" className="mt-3 block text-sm text-ink-muted">Town and state or country</label>
        <input id="wsr-town" required maxLength={80} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Austin, TX" className={input} />
        <label htmlFor="wsr-site" className="mt-3 block text-sm text-ink-muted">Website (optional)</label>
        <input id="wsr-site" type="url" maxLength={160} value={buyer?.website ?? ""} onChange={(e) => setBuyer({ cafeId: null, business: buyer?.business ?? "", website: e.target.value })} placeholder="https://" className={input} />
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button type="submit" className={primary}>Continue</button>
          <button type="button" onClick={() => setStep("find")} className={quiet}>Back</button>
        </div>
      </form>
    );
  } else if (step === "none") {
    body = (
      <div>
        <h2 id="wsr-h" className="font-display text-xl font-semibold text-ink">Requests here are for cafés</h2>
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">You can still contact a supplier directly: their page links to their own website.</p>
        <ul className="mt-3 flex flex-col gap-1.5 text-sm">
          {suppliers.slice(0, 8).map((s) => (
            <li key={s.slug}><Link href={`/wholesale/${s.slug}`} onClick={onClose} className="font-medium text-forest underline">{s.name}</Link></li>
          ))}
        </ul>
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button type="button" onClick={onClose} className={primary}>OK</button>
          <button type="button" onClick={() => setStep("find")} className={quiet}>Back</button>
        </div>
      </div>
    );
  } else {
    body = (
      <form onSubmit={submit}>
        {eyebrow}
        <h2 id="wsr-h" className="mt-1 font-display text-xl font-semibold text-ink">{title}</h2>
        {buyer && type !== "cafe_owner" && (
          <p className="mt-1 text-sm text-ink-muted">
            From <strong className="text-ink">{buyer.business}</strong>{" "}
            <button type="button" onClick={() => setStep("find")} className="text-xs underline">change</button>
          </p>
        )}
        {pickKind && (
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("c.wsr.kind")}>
            <button type="button" aria-pressed={kind === "quote"} onClick={() => setKind("quote")} className={chip(kind === "quote")}>{t("c.wsr.quote.btn")}</button>
            <button type="button" aria-pressed={kind === "sample"} onClick={() => setKind("sample")} className={chip(kind === "sample")}>{t("c.wsr.sample.btn")}</button>
          </div>
        )}
        {kind === "sample" && one && sampleTerms && !/^\s*not stated/i.test(sampleTerms) && (
          <p className="mt-3 rounded-sm border border-line bg-paper px-3 py-2 text-sm text-ink"><span className="font-medium">Samples from {one}:</span> {sampleTerms}</p>
        )}
        <label htmlFor="wsr-text" className="mt-4 block text-sm text-ink-muted">{t("c.wsr.label")}</label>
        <textarea id="wsr-text" autoFocus required rows={5} maxLength={900} value={text} onChange={(e) => setText(e.target.value)} placeholder={hint} className={input} />
        {kind !== "message" && (
          <details className="mt-3 rounded-sm border border-line bg-paper px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium text-forest">Add details so they can answer in one reply (optional)</summary>
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {DETAIL_FIELDS.map((f) => (
                <label key={f.key} className="block text-sm text-ink-muted">{f.label}
                  {f.options ? (
                    <select value={details[f.key] ?? ""} onChange={(e) => setDetails({ ...details, [f.key]: e.target.value })} className={input}>
                      <option value="">Choose</option>
                      {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : (
                    <input maxLength={80} value={details[f.key] ?? ""} onChange={(e) => setDetails({ ...details, [f.key]: e.target.value })} placeholder={f.ph} className={input} />
                  )}
                </label>
              ))}
            </div>
          </details>
        )}
        {tooLong && <p className="mt-2 text-xs text-red-700" role="alert">Your message and details are {composed.length - 900} characters over the 900 limit. Shorten your message or clear a detail.</p>}
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-sm text-ink-muted">Your name<input required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
          <label className="block text-sm text-ink-muted">Town<input maxLength={80} value={place} onChange={(e) => setPlace(e.target.value)} className={input} /></label>
        </div>
        {!one && suppliers.length <= 8 && <p className="mt-2 text-xs leading-relaxed text-ink-faint">{suppliers.map((s) => s.name).join(", ")}</p>}
        <p className="mt-2 text-xs leading-relaxed text-ink-faint">The supplier sees your name, café and town, not your email address. Their reply arrives in your MatchaDB messages.</p>
        {err && <p className="mt-3 text-sm text-red-700" role="alert">{err}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button type="submit" disabled={busy || !text.trim() || !name.trim() || tooLong} className={primary}>{t("c.wsr.send")}</button>
          <button type="button" onClick={onClose} className={quiet}>{t("c.wsmsg.close")}</button>
        </div>
      </form>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/50 sm:items-center sm:px-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="wsr-h" className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-lg border-2 border-matcha bg-paper-raised p-5 text-left shadow-lg sm:rounded-md sm:p-6">
        {body}
      </div>
    </div>
  );
}
