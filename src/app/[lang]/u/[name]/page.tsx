import { Photo } from "@/components/PhotoViewer";
import type { Metadata } from "next";
import Link from "@/i18n/Link";
import { notFound, redirect } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { AvatarFigure } from "@/components/AvatarFigure";
import { parseDesign } from "@/lib/avatar-design";
import { FollowBar } from "@/components/Friends";
import { MessageLink } from "@/components/MessageLink";
import { ProfileActions } from "@/components/ProfileActions";
import { FeedbackButton } from "@/components/FeedbackButton";
import { CONTACT_EMAIL } from "@/lib/site";
import { BrandLogo } from "@/components/product-cards";
import { Stars } from "@/components/Stars";
import { TierIcon, hasTierIcon } from "@/components/TierIcon";
import { getProductById } from "@/lib/db";
import { getCafeSlimIndex } from "@/lib/cafes";
import { bannerUrl } from "@/lib/business";
import { TopCafes } from "@/components/TopCafes";
import { cafeSlug } from "@/lib/cafe-types";
import { removedIndex } from "@/lib/cafes-removed";
import { BADGES } from "@/lib/badges";
import { formatPrice } from "@/lib/price";
import { supabaseAnon } from "@/lib/supabase-server";
import type { MemberStats } from "@/components/AuthProvider";
import { langOf } from "@/i18n/params";
import { localePath, INTL_LANG, isLocale, type Locale } from "@/i18n/config";
import { getT, getTV } from "@/i18n/server";

// A member's public page. It exists only if the member switched "public profile" on in My matcha;
// otherwise the page is a plain 404, so nobody can tell whether a username exists.
export const revalidate = 60;

type Profile = {
  name: string;
  bio: string;
  avatar: string | null;
  avatar_path: string | null;
  how: string | null;
  since: string;
  stats: MemberStats;
  shelf: { product_id: number; status: "want" | "using" | "tried" }[];
  ratings: { product_id: number; score: number }[];
  brands: string[];
  cafes?: string[];
  cafe_ratings?: { cafe_id: string; score: number }[]; // present once public_profile_cafe_ratings.sql has been run
  cafe_rating_count?: number;
  lists: { name: string; items: number[] }[];
  reviews: { target_type?: "product" | "cafe" | "brand"; target_key?: string; product_id?: number | null; body: string; created_at: string }[];
  photos: string[];
};

async function load(name: string): Promise<Profile | null> {
  const { data } = await supabaseAnon().rpc("public_profile", { p_name: decodeURIComponent(name) });
  return (data as Profile | null) ?? null;
}

type Info = { name: string; brand: string; region: string | null; price: string | null };

export async function generateMetadata({ params }: { params: Promise<{ lang: string; name: string }> }): Promise<Metadata> {
  const { name, lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  const p = await load(name);
  if (!p) return {};
  return { title: t("u.title", { name: p.name }), description: t("u.desc", { name: p.name }), robots: { index: false, follow: false } };
}

const PHOTO_BASE = `${process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co"}/storage/v1/object/public/comment-photos/`;

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="mt-5 rounded-sm border border-line bg-paper-raised p-5 sm:p-6">
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      {note && <p className="mt-1 text-sm text-ink-faint">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

// A long list tucked into a closed section: the title and how many are inside stay visible, one click opens it.
function Fold({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <details className="group mt-3 rounded-sm border border-line bg-paper-raised">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 hover:bg-matcha-soft">
        <span className="font-display text-lg font-semibold text-ink">{title}</span>
        <span className="flex items-center gap-2 text-sm tabular-nums text-ink-faint">
          {count}
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="transition-transform group-open:rotate-180" aria-hidden="true"><path d="M3 6l5 5 5-5" /></svg>
        </span>
      </summary>
      <div className="px-5 pb-5">{children}</div>
    </details>
  );
}

// A small heading above a highlight block near the top of the page.
const Hl = ({ children }: { children: React.ReactNode }) => <h2 className="mb-3 font-mono text-xs font-medium uppercase tracking-[0.18em] text-forest">{children}</h2>;

export default async function PublicProfilePage({ params }: { params: Promise<{ lang: string; name: string }> }) {
  const { name } = await params;
  const lang = await langOf(params);
  const t = getT(lang);
  const tv = getTV(lang);
  const monthFmt = new Intl.DateTimeFormat(INTL_LANG[lang], { year: "numeric", month: "long", timeZone: "UTC" });
  const p = await load(name);
  if (!p) notFound();
  const { data: bizData } = await supabaseAnon().rpc("public_business", { p_name: p.name });
  const biz = (bizData as { account_type: string; business_name: string | null; website: string | null; about: string | null; banner_path?: string | null; cafe_ids?: string[]; products?: { name: string; description: string; price: string; url: string | null }[] } | null) ?? null;
  const bizType = biz && biz.account_type !== "general" ? biz : null;

  const ids = [...new Set([...p.shelf.map((x) => x.product_id), ...p.ratings.map((x) => x.product_id), ...p.lists.flatMap((l) => l.items), ...p.reviews.flatMap((r) => (r.product_id ? [r.product_id] : []))])].slice(0, 160);
  const found = await Promise.all(ids.map((id) => getProductById(id)));
  const info = new Map<number, Info>();
  for (const prod of found) {
    if (!prod) continue;
    const price = formatPrice(prod, t("price.converted"));
    info.set(prod.id, { name: prod.product_name, brand: prod.brand_name, region: prod.region, price: price.kind === "resolved" ? price.text : null });
  }

  // One product is "Using now" (the most recent one); everything else is on the shelf.
  const using = p.shelf.filter((x) => x.status === "using").slice(0, 1);
  const want = p.shelf.filter((x) => x.status !== "using" || x !== using[0]);
  const tried: typeof p.shelf = [];
  const top = p.ratings.slice(0, 10);
  // Average of every rating we have for the member, matcha products and cafés together, from the first one.
  // (A member with more than 40 product ratings only has their 40 highest here, so that average is a little high.)
  const allScores = [...p.ratings.map((r) => Number(r.score)), ...(p.cafe_ratings ?? []).map((r) => Number(r.score))];
  const avg = allScores.length > 0 ? allScores.reduce((n, x) => n + x, 0) / allScores.length : null;
  const earned = BADGES.filter((b) => b.test(p.stats));

  const row = (id: number, extra?: React.ReactNode) => {
    const i = info.get(id);
    return (
      <li key={id} className="flex items-center justify-between gap-4 py-3">
        <Link href={`/products/${id}`} className="text-ink hover:text-matcha">
          <span className="block text-xs text-ink-faint">{i?.brand ?? ""}</span>
          <span className="font-medium">{i?.name ?? t("c.acct.product", { id })}</span>
        </Link>
        <span className="flex items-center gap-3 text-sm text-ink-muted">
          {extra}
          {i?.price}
        </span>
      </li>
    );
  };
  const list = (items: React.ReactNode[]) => <ul className="divide-y divide-line">{items}</ul>;

  // Cafés: a café that left the map after being favorited or rated is still shown (not linked): the member really went there.
  const cafeIdx = getCafeSlimIndex();
  const gone = removedIndex();
  const find = (id: string) => {
    const r = cafeIdx.get(id);
    if (r) return { id, name: r[1], place: !r[9] || r[9] === "US" ? `${r[3]}, ${r[4]}` : r[3], href: `/cafes/${cafeSlug({ id: r[0], name: r[1], city: r[3], state: r[4], cc: r[9] })}` };
    const g = gone[id];
    return g ? { id, name: g[0], place: g[1], href: null as string | null } : null;
  };
  // A café owner's profile adds nothing beyond their café page, so visitors go straight there (their comments and reviews still link to this name).
  if (bizType?.account_type === "cafe_owner") {
    const home = (bizType.cafe_ids ?? []).map(find).find((x) => x?.href);
    if (home?.href) redirect(localePath(lang, home.href));
  }
  const cardCls = "flex h-full items-center justify-between gap-4 rounded-md border-2 border-line bg-paper p-5 text-ink";
  const hover = " transition-colors hover:border-matcha hover:bg-matcha-soft";
  const favs = (p.cafes ?? []).map(find).filter((x): x is NonNullable<typeof x> => !!x);
  const rated = (p.cafe_ratings ?? []).flatMap((x) => {
    const c = find(x.cafe_id);
    return c ? [{ c, score: Number(x.score) }] : [];
  });
  const body = (c: { name: string; place: string }, right: React.ReactNode) => (
    <>
      <span className="min-w-0">
        <span className="block font-display text-xl font-semibold leading-snug">{c.name}</span>
        <span className="block text-sm text-ink-muted">{c.place}</span>
      </span>
      {right}
    </>
  );

  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-10">
      {bizType?.banner_path && (
        // eslint-disable-next-line @next/next/no-img-element -- business banner from storage
        <img src={bannerUrl(bizType.banner_path)} alt={`${bizType.business_name ?? p.name} banner`} className="mb-4 h-36 w-full rounded-md border-2 border-matcha object-cover sm:h-52" />
      )}
      <header className="flex flex-col gap-5 rounded-md border-2 border-matcha bg-gradient-to-br from-matcha-soft to-paper-raised p-5 shadow-sm sm:flex-row sm:items-start sm:p-6">
        {parseDesign(p.avatar) ? (
          <div className="mx-auto shrink-0 sm:mx-0"><AvatarFigure code={p.avatar} height={260} /></div>
        ) : (
          <Avatar avatar={p.avatar} photoPath={p.avatar_path} name={p.name} size={88} />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-ink leading-tight">{p.name}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
            {hasTierIcon(p.stats.tier) && (
              <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                <TierIcon tier={p.stats.tier} size={20} />
                {tv("tier", p.stats.tier)}
              </span>
            )}
            <span>{t("u.since", { date: monthFmt.format(new Date(p.since)) })}</span>
            {p.how && <span>{t("u.drinks", { how: tv("how", p.how) })}</span>}
          </p>
          {bizType && (
            <div className="mt-3 max-w-xl rounded-sm border border-matcha bg-matcha-soft px-4 py-3 text-sm text-ink">
              <p className="font-medium">
                <span className="mr-2 rounded-full bg-matcha px-2.5 py-0.5 text-xs text-paper">{t(bizType.account_type === "cafe_owner" ? "c.ty.cafe_owner" : "c.ty.wholesaler")}</span>
                {bizType.business_name}
              </p>
              {bizType.about && <p className="mt-2 whitespace-pre-line text-ink-muted">{bizType.about}</p>}
              {bizType.website && (
                <p className="mt-2">
                  <a href={bizType.website} target="_blank" rel="nofollow noopener noreferrer" className="text-matcha underline hover:text-forest">{bizType.website.replace(/^https:\/\//, "")}</a>
                </p>
              )}
            </div>
          )}
          {p.bio && <p className="mt-3 max-w-xl text-ink-muted">{p.bio}</p>}
          {!bizType && <TopCafes items={rated.map(({ c, score }) => ({ id: c.id, name: c.name, place: c.place, href: c.href, score }))} />}
          {!bizType && earned.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label={t("c.acct.badges")}>
              {earned.map((b) => (
                <li key={b.name} className="rounded-full border border-matcha bg-matcha-soft px-3 py-1 text-sm font-medium text-forest">
                  {"✓ "}
                  {t(`c.badge.${BADGES.indexOf(b)}.n` as "c.badge.0.n")}
                </li>
              ))}
            </ul>
          )}
          {!bizType && <FollowBar name={p.name} />}
          <div className="mt-3"><MessageLink name={p.name} /></div>
          <p className="mt-3">
            <ProfileActions name={p.name} />
          </p>
        </div>
        {!bizType && using[0] && (
          <section aria-labelledby="using-now-h" className="w-full shrink-0 rounded-sm border-2 border-matcha bg-paper-raised p-4 sm:w-60 sm:ml-auto">
            <h2 id="using-now-h" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{t("c.mp.using")}</h2>
            <Link href={`/products/${using[0].product_id}`} className="mt-3 block text-ink hover:text-matcha">
              <span className="block text-xs text-ink-faint">{info.get(using[0].product_id)?.brand ?? ""}</span>
              <span className="font-display text-lg font-semibold leading-snug">{info.get(using[0].product_id)?.name ?? t("c.acct.product", { id: using[0].product_id })}</span>
            </Link>
            {info.get(using[0].product_id)?.price && <p className="mt-1 text-sm tabular-nums text-ink-muted">{info.get(using[0].product_id)?.price}</p>}
          </section>
        )}
      </header>

      {bizType?.cafe_ids && bizType.cafe_ids.length > 0 && (() => {
        const owned = bizType.cafe_ids.map(find).filter((x): x is NonNullable<typeof x> & { href: string } => !!x && !!x.href);
        if (!owned.length) return null;
        return (
          <section className="mt-6" aria-label="Café page">
            <Hl>{owned.length > 1 ? "Café pages" : "Café page"}</Hl>
            <ul className="grid gap-3 sm:grid-cols-2">
              {owned.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-4 rounded-md border-2 border-matcha bg-gradient-to-br from-matcha-soft to-paper-raised p-4 shadow-sm">
                  <div className="min-w-0">
                    <p className="truncate font-display text-lg font-semibold text-ink">{c.name}</p>
                    <p className="text-sm text-ink-muted">{c.place}</p>
                  </div>
                  <Link href={c.href} className="shrink-0 rounded-full border-2 border-matcha px-4 py-1.5 text-sm font-medium text-matcha hover:bg-matcha-soft">View café →</Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })()}

      {bizType?.products && bizType.products.length > 0 && (
        <section className="mt-6" aria-label="Products">
          <Hl>Products</Hl>
          <ul className="grid gap-3 sm:grid-cols-2">
            {bizType.products.map((b) => (
              <li key={b.name} className="flex flex-col rounded-md border-2 border-line bg-paper-raised p-4">
                <p className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-display text-lg font-semibold text-ink">{b.name}</span>{b.price && <span className="tabular-nums text-ink-muted">{b.price}</span>}</p>
                {b.description && <p className="mt-1 whitespace-pre-line text-sm text-ink-muted">{b.description}</p>}
                {b.url && <a href={b.url} target="_blank" rel="nofollow noopener noreferrer" className="mt-auto pt-3 text-sm text-matcha underline hover:text-forest">View</a>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!bizType && <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {[
          [t("u.s.tried"), String(tried.length)],
          [t("u.s.rated"), String(p.stats.ratings + Number(p.cafe_rating_count ?? 0))],
          [t("u.s.avg"), avg != null ? avg.toFixed(1) : "–"],
          [t("c.acct.cafes"), String(favs.length)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-md border-2 border-matcha/50 bg-matcha-soft px-4 py-4 text-center shadow-sm">
            <dd className="font-display text-4xl font-semibold leading-none text-forest tabular-nums">{v}</dd>
            <dt className="mt-2 text-xs uppercase tracking-wide text-ink-muted">{k}</dt>
          </div>
        ))}
      </dl>}

      {!bizType && top.length > 0 && (
        <section className="mt-6" aria-label={t("u.top")}>
          <Hl>{t("u.top")}</Hl>
          <ul className="grid gap-3 sm:grid-cols-3">
            {top.slice(0, 3).map((r, i) => {
              const inf = info.get(r.product_id);
              return (
                <li key={r.product_id}>
                  <Link href={`/products/${r.product_id}`} className="flex h-full flex-col gap-1.5 rounded-md border-2 border-gold bg-gold-soft p-4 transition-shadow hover:shadow-md">
                    <span className="font-mono text-xs text-ink-faint">#{i + 1}{inf?.brand ? ` · ${inf.brand}` : ""}</span>
                    <span className="font-display text-lg font-semibold leading-snug text-ink">{inf?.name ?? t("c.acct.product", { id: r.product_id })}</span>
                    <span className="mt-auto flex items-center gap-2 tabular-nums"><Stars value={Number(r.score)} size={18} /><span className="font-semibold text-forest">{Number(r.score).toFixed(1)}</span></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!bizType && rated.length > 0 && (() => {
        const sorted = [...rated].sort((a, b) => b.score - a.score);
        const card = ({ c, score }: (typeof rated)[number]) => {
          const right = (
            <span className="flex shrink-0 flex-col items-end gap-1 tabular-nums">
              <Stars value={score} size={18} />
              <span className="text-lg font-semibold text-forest">{score.toFixed(1)}</span>
            </span>
          );
          return <li key={c.id}>{c.href ? <Link href={c.href} className={cardCls + hover}>{body(c, right)}</Link> : <div className={cardCls}>{body(c, right)}</div>}</li>;
        };
        return (
          <section className="mt-6" aria-label={t("u.cafeRatings")}>
            <Hl>{t("u.cafeRatings")} ({rated.length})</Hl>
            <ul className="grid gap-3 sm:grid-cols-2">{sorted.slice(0, 4).map(card)}</ul>
            {sorted.length > 4 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-matcha underline hover:text-forest">{t("c.mp.allRatings", { n: sorted.length })}</summary>
                <ul className="mt-3 grid gap-3 sm:grid-cols-2">{sorted.slice(4).map(card)}</ul>
              </details>
            )}
          </section>
        );
      })()}

      {!bizType && p.brands.length > 0 && (
        <section className="mt-6" aria-label={t("u.brands")}>
          <Hl>{t("u.brands")}</Hl>
          <ul className="flex flex-wrap gap-2.5">
            {p.brands.slice(0, 12).map((b) => (
              <li key={b}>
                <Link href={`/brands/${encodeURIComponent(b)}`} className="inline-flex items-center gap-2 rounded-full border-2 border-matcha/40 bg-paper-raised py-1.5 pl-2.5 pr-4 text-sm font-medium text-ink hover:border-matcha hover:bg-matcha-soft">
                  <BrandLogo brandName={b} size={24} maxWidth={72} />
                  {b}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {p.photos.length > 0 && (
        <section className="mt-6" aria-label={t("u.photos")}>
          <Hl>{t("u.photos")}</Hl>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {p.photos.slice(0, 4).map((ph, i) => (
              <Photo key={ph} index={i} photos={p.photos.slice(0, 4).map((x) => ({ src: `${PHOTO_BASE}${x}`, alt: t("c.cm.photoBy", { who: p.name }) }))} className="block w-full" imgClass="aspect-square w-full rounded-md border-2 border-line object-cover transition-opacity hover:opacity-90" />
            ))}
          </div>
        </section>
      )}

      <div className="mt-8">
        {!bizType && top.length > 3 && (
          <Fold title={t("u.top")} count={top.length}>
            {list(top.map((r) => row(r.product_id, <span className="flex items-center gap-1.5 tabular-nums"><Stars value={Number(r.score)} size={14} />{Number(r.score).toFixed(1)}</span>)))}
          </Fold>
        )}
        {!bizType && want.length > 0 && <Fold title={t("c.acct.shelf")} count={want.length}>{list(want.slice(0, 12).map((x) => row(x.product_id)))}{want.length > 12 && <p className="mt-2 text-sm text-ink-faint">{t("u.showing", { n: want.length })}</p>}</Fold>}
        {!bizType && tried.length > 0 && (
          <Fold title={t("c.shelf.tried")} count={tried.length}>
            {list(tried.slice(0, 12).map((x) => row(x.product_id)))}
            {tried.length > 12 && <p className="mt-2 text-sm text-ink-faint">{t("u.showing", { n: tried.length })}</p>}
          </Fold>
        )}
        {!bizType && p.lists.filter((l) => l.items.length > 0).map((l) => (
          <Fold key={l.name} title={l.name} count={l.items.length}>{list(l.items.slice(0, 20).map((id) => row(id)))}</Fold>
        ))}
        {!bizType && favs.length > 0 && (
          <Fold title={t("c.acct.cafes")} count={favs.length}>
            <ul className="grid gap-4 sm:grid-cols-2">
              {favs.map((c) => (
                <li key={c.id}>
                  {c.href ? <Link href={c.href} className={cardCls + hover}>{body(c, <span className="text-2xl text-matcha" aria-hidden="true">♥</span>)}</Link> : <div className={cardCls}>{body(c, <span className="text-2xl text-ink-faint" aria-hidden="true">♥</span>)}</div>}
                </li>
              ))}
            </ul>
          </Fold>
        )}
        {p.reviews.length > 0 && (
          <Fold title={t("c.rv.heading")} count={p.reviews.length}>
            <ul className="flex flex-col gap-4">
              {p.reviews.map((r) => {
                const cafe = r.target_type === "cafe" ? find(r.target_key ?? "") : null;
                const to =
                  r.target_type === "cafe" ? { href: cafe?.href ?? null, label: cafe?.name ?? t("c.acct.aCafe") }
                  : r.target_type === "brand" ? { href: `/brands/${encodeURIComponent(r.target_key ?? "")}`, label: r.target_key ?? "" }
                  : { href: `/products/${r.product_id}`, label: info.get(r.product_id ?? 0)?.name ?? t("c.acct.product", { id: r.product_id ?? 0 }) };
                return (
                  <li key={`${to.label}-${r.created_at}`} className="border-t border-line pt-3">
                    {to.href ? <Link href={to.href} className="font-medium text-ink hover:text-matcha">{to.label}</Link> : <span className="font-medium text-ink">{to.label}</span>}
                    <p className="mt-1 whitespace-pre-line text-sm text-ink-muted">{r.body}</p>
                  </li>
                );
              })}
            </ul>
          </Fold>
        )}
        {p.photos.length > 4 && (
          <Fold title={t("u.photos")} count={p.photos.length}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {p.photos.map((ph, i) => (
                <Photo key={ph} index={i} photos={p.photos.map((x) => ({ src: `${PHOTO_BASE}${x}`, alt: t("c.cm.photoBy", { who: p.name }) }))} className="block w-full" imgClass="aspect-square w-full rounded-sm border border-line object-cover transition-opacity hover:opacity-90" />
              ))}
            </div>
          </Fold>
        )}
      </div>

      <div className="mt-8">
        <FeedbackButton contactEmail={CONTACT_EMAIL} />
      </div>
    </main>
  );
}
