"use client";

import Link from "@/i18n/Link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";
import { useAccountType } from "@/lib/use-account-type";
import { usePayConfig } from "@/lib/use-pay";
import { money } from "@/lib/pay-money";

// One screen for a business: finish the public page first, then what needs doing today. It only reads; every action lives on
// the page it links to.
type Order = { id: string; number: number; side: "cafe" | "supplier"; other: string; other_handle: string; total_cents: number; currency?: string; status: string; reorder_asked_at: string | null };
type Convo = { handle?: string; name: string; last: string; unread: number };
type Check = { label: string; done: boolean };
type Sent = { id: number; slug: string; kind: string; created_at: string; via?: string; delivered_at?: string | null };
type Data = { checks: Check[]; orders: Order[]; convos: Convo[]; sent: Sent[]; rating: { average: number; count: number } | null };

type Row = { key: string; title: string; sub: string; href: string; action: string };

function Panel({ title, rows, empty }: { title: string; rows: Row[]; empty: string }) {
  return (
    <section className="rounded-sm border border-line bg-paper-raised">
      <h2 className="flex items-center justify-between border-b border-line px-4 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-forest">
        {title}
        {rows.length > 0 && <span className="rounded-full bg-matcha px-2 text-paper">{rows.length}</span>}
      </h2>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-ink-faint">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.slice(0, 6).map((r) => (
            <li key={r.key}>
              <Link href={r.href} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-matcha-soft">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-ink">{r.title}</span>
                  <span className="block truncate text-xs text-ink-faint">{r.sub}</span>
                </span>
                <span className="shrink-0 text-xs font-medium text-forest">{r.action} →</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DashboardClient() {
  const { user, ready, signIn } = useAuth();
  const uid = user?.id ?? null;
  const type = useAccountType();
  const { enabled: payments } = usePayConfig();
  const [data, setData] = useState<Data | null>(null);

  useEffect(() => {
    if (!uid || (type !== "cafe_owner" && type !== "wholesaler")) return;
    let live = true;
    void (async () => {
      const sb = supabase();
      const wholesale = type === "wholesaler";
      const own = await sb.from(wholesale ? "supplier_owners" : "cafe_owners").select(wholesale ? "slug" : "cafe_id").eq("user_id", uid).limit(1).maybeSingle();
      const key = Object.values((own.data as Record<string, string> | null) ?? {})[0] ?? "";
      const column = wholesale ? "slug" : "cafe_id";
      const [page, photos, products, orders, inbox, sent, stats] = await Promise.all([
        sb.from(wholesale ? "supplier_pages" : "cafe_pages").select("*").eq(column, key).maybeSingle(),
        sb.from(wholesale ? "supplier_photos" : "cafe_photos").select("id").eq(column, key).limit(3),
        sb.from("business_products").select("id").eq("user_id", uid).limit(1),
        sb.rpc("orders_mine"),
        sb.rpc("inbox"),
        wholesale ? Promise.resolve({ data: [] }) : sb.from("supplier_requests").select("id, slug, kind, created_at, via, delivered_at").order("created_at", { ascending: false }).limit(6),
        wholesale || !key ? Promise.resolve({ data: null }) : sb.from("cafe_rating_stats").select("rating_count, average").eq("cafe_id", key).maybeSingle(),
      ]);
      if (!live) return;
      const p = (page.data as Record<string, unknown> | null) ?? {};
      setData({
        checks: [
          { label: "Add a logo", done: !!p.logo_path },
          { label: "Add a cover photo", done: !!p.cover_path },
          { label: "Tell your story", done: !!p.bio },
          { label: "Add at least 3 photos", done: (photos.data?.length ?? 0) >= 3 },
          wholesale
            ? { label: "List what you sell (it fills your quotes)", done: (products.data?.length ?? 0) > 0 }
            : { label: "Add your hours", done: Object.keys((p.hours as object) ?? {}).length > 0 },
          wholesale
            ? { label: "State your minimum, samples and shipping", done: !!(p.minimum_order || p.samples || p.shipping) }
            : { label: "Say which matcha you use", done: !!p.matcha_info },
        ],
        orders: (orders.data as Order[] | null) ?? [],
        convos: (inbox.data as Convo[] | null) ?? [],
        sent: (sent.data as Sent[] | null) ?? [],
        rating: (() => { const r = stats.data as { rating_count: number; average: number | null } | null; return r && r.average != null && r.rating_count > 0 ? { average: Number(r.average), count: r.rating_count } : null; })(),
      });
    })();
    return () => { live = false; };
  }, [uid, type]);

  if (!ready) return null;
  if (!user) {
    return (
      <div className="mt-6">
        <p className="text-ink-muted">Sign in to see your dashboard.</p>
        <button type="button" onClick={() => signIn()} className="mt-4 rounded-full bg-matcha px-5 py-2.5 text-sm font-medium text-paper hover:bg-forest">Sign in</button>
      </div>
    );
  }
  if (type === "general") {
    return <p className="mt-6 text-ink-muted">The dashboard is for cafés and wholesalers. Find your business and press &ldquo;Are you the owner?&rdquo; on its page. <Link href="/business" className="text-forest underline">More</Link></p>;
  }
  if (!data) return <p className="mt-6 text-sm text-ink-faint">Loading…</p>;

  const wholesale = type === "wholesaler";
  const talk = (handle: string) => `/messages?with=${encodeURIComponent(handle)}`;
  const orderRow = (o: Order, action: string): Row => ({ key: o.id, title: o.other, sub: `#${o.number} · ${money(o.total_cents, o.currency)}`, href: `/orders?id=${o.id}`, action });
  const left = data.checks.filter((c) => !c.done);
  const unread = data.convos.filter((c) => c.unread > 0).map((c): Row => ({ key: c.handle ?? c.name, title: c.name, sub: c.last, href: talk(c.handle ?? c.name), action: "Read" }));
  const mine = data.orders.filter((o) => o.side === (wholesale ? "supplier" : "cafe"));

  const panels = wholesale ? (
    <>
      <Panel title="Requests to answer" empty="No requests waiting. A complete page gets more of them."
        rows={data.convos.filter((c) => /^(Quote|Sample) request/.test(c.last)).map((c) => ({ key: c.handle ?? c.name, title: c.name, sub: c.last.replace(/\s+/g, " "), href: talk(c.handle ?? c.name), action: "Reply" }))} />
      {payments && (
        <>
          <Panel title="Reorders" empty="No reorders waiting."
            rows={mine.filter((o) => o.reorder_asked_at).map((o) => ({ ...orderRow(o, "Quote"), href: `${talk(o.other_handle)}&quote=${o.id}` }))} />
          <Panel title="To ship" empty="Nothing to ship." rows={mine.filter((o) => o.status === "paid").map((o) => orderRow(o, "Ship"))} />
          <Panel title="Quotes awaiting payment" empty="No open quotes." rows={mine.filter((o) => ["sent", "failed", "processing"].includes(o.status)).map((o) => orderRow(o, "View"))} />
        </>
      )}
    </>
  ) : (
    <>
      {payments && (
        <>
          <Panel title="Quotes to pay" empty="No quotes waiting." rows={mine.filter((o) => o.status === "sent" || o.status === "failed").map((o) => orderRow(o, "Review"))} />
          <Panel title="Your orders" empty="No orders yet." rows={mine.filter((o) => ["processing", "paid", "shipped"].includes(o.status)).map((o) => orderRow(o, "View"))} />
        </>
      )}
      <Panel title="Requests you sent" empty="Nothing sent yet. Find a supplier below."
        rows={data.sent.map((s) => ({ key: String(s.id), title: s.slug.replace(/-/g, " "), sub: `${s.kind} · ${new Date(s.created_at).toLocaleDateString("en-US", { dateStyle: "medium" })} · ${s.delivered_at ? "In their inbox, replies arrive in Messages" : "Held: they have not joined MatchaDB yet. It reaches their inbox the day they do"}`, href: `/wholesale/${s.slug}`, action: "View" }))} />
    </>
  );

  const label = (a: number) => (a >= 4.5 ? "Exceptional" : a >= 4 ? "Very good" : a >= 3.5 ? "Good" : a >= 3 ? "Mixed" : "Poor");
  const unreadCount = data.convos.reduce((n, c) => n + (c.unread > 0 ? 1 : 0), 0);
  const nav: { href: string; label: string; badge?: number }[] = [
    { href: "/dashboard", label: "Overview" },
    { href: "/messages", label: "Messages", badge: unreadCount },
    ...(payments ? [{ href: "/orders", label: "Orders" }] : []),
    ...(!wholesale ? [{ href: "/wholesale", label: "Find a supplier" }] : []),
    { href: "/business", label: "Your public page" },
  ];
  return (
    <div className="mt-6 grid gap-6 md:grid-cols-[13rem_1fr]">
      <nav aria-label="Dashboard" className="md:sticky md:top-20 md:self-start">
        <ul className="flex gap-1 overflow-x-auto md:flex-col">
          {nav.map((n, i) => (
            <li key={n.href} className="shrink-0">
              <Link href={n.href} className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm font-medium ${i === 0 ? "bg-matcha-soft text-forest" : "text-ink-muted hover:bg-matcha-soft hover:text-forest"}`}>
                {n.label}
                {n.badge ? <span className="rounded-full bg-matcha px-2 text-xs text-paper">{n.badge}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex min-w-0 flex-col gap-4">
        {wholesale && (() => {
          const asks = data.convos.filter((c) => c.unread > 0 && /^(Quote|Sample) request/.test(c.last));
          if (asks.length === 0) return null;
          const samples = asks.filter((c) => /^Sample request/.test(c.last)).length;
          return (
            <section role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-md border-2 border-matcha bg-matcha-soft px-5 py-4">
              <p className="text-ink">
                <span className="font-display text-lg font-semibold">{asks.length === 1 ? "A café has sent you a request" : `${asks.length} cafés have sent you requests`}</span>
                {samples > 0 && <span className="text-ink-muted"> · {samples === 1 ? "1 asks for samples" : `${samples} ask for samples`}</span>}
              </p>
              <Link href={asks.length === 1 ? talk(asks[0].handle ?? asks[0].name) : "/messages"} className="rounded-md bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest">Read and reply</Link>
            </section>
          );
        })()}
        {left.length > 0 && (
          <section className="rounded-md border border-line bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-ink">Finish your page</h2>
              <p className="text-sm text-ink-muted tabular-nums">{data.checks.length - left.length} of {data.checks.length} done</p>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-matcha-soft">
              <div className="h-full bg-matcha" style={{ width: `${((data.checks.length - left.length) / data.checks.length) * 100}%` }} />
            </div>
            <ul className="mt-4 grid grid-cols-1 gap-1.5 text-sm sm:grid-cols-2">
              {data.checks.map((c) => (
                <li key={c.label} className={c.done ? "text-ink-faint line-through" : "text-ink"}>{c.done ? "✓" : "○"} {c.label}</li>
              ))}
            </ul>
            <Link href="/business" className="mt-4 inline-block rounded-md bg-matcha px-5 py-2 text-sm font-medium text-paper hover:bg-forest">Edit your page</Link>
          </section>
        )}
        {!wholesale && (
          <section className="rounded-md border border-line bg-white p-5">
            <h2 className="font-display text-xl font-semibold text-ink">Your rating</h2>
            {data.rating ? (
              <p className="mt-2 flex items-baseline gap-3">
                <span className="font-display text-4xl font-semibold leading-none text-ink tabular-nums">{data.rating.average.toFixed(1)}</span>
                <span className="text-sm font-semibold text-forest">{label(data.rating.average)}</span>
                <span className="text-sm text-ink-muted">from {data.rating.count} {data.rating.count === 1 ? "rating" : "ratings"}</span>
              </p>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">No ratings yet. Members rate your café from its public page.</p>
            )}
          </section>
        )}
        <Panel title="Unread messages" empty="You're all caught up." rows={unread} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{panels}</div>
      </div>
    </div>
  );
}
