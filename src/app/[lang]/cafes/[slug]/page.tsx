import { AboutCard } from "@/components/AboutCard";
import type { Metadata } from "next";
import Link from "@/i18n/Link";
import { notFound, permanentRedirect } from "next/navigation";
import { Comments } from "@/components/Comments";
import { LazyMount } from "@/components/LazyMount";
import { FavoriteCafeButton } from "@/components/FavoriteCafeButton";
import { ShareButton } from "@/components/ShareButton";
import { ReportNoMatchaButton } from "@/components/ReportNoMatchaButton";
import { CafeMenuManager } from "@/components/CafeMenuManager";
import { JsonLd } from "@/components/JsonLd";
import { ProductRating } from "@/components/ProductRating";
import { cityLabel, cityPath, citySlug, MIN_CAFES_FOR_CITY_PAGE, getPlaceIndex } from "@/lib/cafe-places";
import { DEMO_CAFE_ID } from "@/lib/demo-cafe-data";
import { publishedPhone, visiblePhone } from "@/lib/blocked-phones";
import { chainSiblings, getCafeBySlug, nearbyCafes, redirectedCafeSlug } from "@/lib/cafes";
import { countryName, cafeSlug, directionsUrl, formatPlace, japanPhone } from "@/lib/cafe-types";
import { ClaimButton } from "@/components/ClaimButton";
import { BusinessMessageButton } from "@/components/BusinessMessageButton";
import { Fragment } from "react";
import { CAFE_SECTIONS, sectionOrder, type CafeSection } from "@/lib/section-order";
import { getCafeProfile, getCafeExtras, isTakeHome } from "@/lib/cafe-profiles";
import { jpHours, jpMenu, prefLabel, prefPath, type JpHours, type JpMenu } from "@/lib/jp-places";
import { euHours, euMenu, LOCAL_LANG } from "@/lib/eu-pages";
import { MiniMap } from "@/components/MiniMap";
import { CafeHero, CafeSideMap } from "@/components/CafePhotoStrip";
import { DrinkIcon } from "@/components/DrinkIcon";
import { OwnerCafeSections } from "@/components/OwnerCafeSections";
import { getCafeEvents } from "@/lib/cafe-events";
import { CafeEventsCard } from "@/components/CafeEventsCard";
import { cafeHasOwner, getCafeSuppliers, getOwnerData, ownedPageFreshness } from "@/lib/cafe-owner-page-server";
import { supplierBySlug } from "@/lib/suppliers";
import { accentStyle, cafeMediaUrl, DAYS } from "@/lib/cafe-owner-page";
import { SocialIcons } from "@/components/SocialIcons";
import { formatHours } from "@/lib/hours-format";
import { checkedHours } from "@/lib/checked-hours";
import { goneCafe } from "@/lib/cafe-gone";
import { CafeGone } from "@/components/CafeGone";
import { OwnerFreshness } from "@/components/OwnerFreshness";
import { matchaItem, menuLines, saysNothing } from "@/lib/cafe-snippet";
import { CONTACT_EMAIL, SITE_URL } from "@/lib/site";
import { getT } from "@/i18n/server";
import { getCafeMatchaBrands } from "@/lib/cafe-matcha-brands";
import { OurMatcha } from "@/components/OurMatcha";
import { HoursList } from "@/components/HoursList";
import { MAX_PICKS } from "@/lib/matcha-picks";
import { getBrandProducts } from "@/lib/db";
import { INTL_LANG, isLocale, localePath, type Locale } from "@/i18n/config";
import { pageAlternates } from "@/i18n/seo";
import { rich } from "@/i18n/rich";
import type { Key } from "@/i18n/dictionaries";

const fmtDate = (iso: string, lang: Locale) => new Date(iso + "T12:00:00").toLocaleDateString(INTL_LANG[lang], { year: "numeric", month: "short", day: "numeric" });
// Café pages are built the first time someone asks for them, then kept for a day.
// A week: this page's data only changes when the site is rebuilt, and a rebuild clears the cache anyway. Shorter lifetimes just made
// the host re-render every crawled page daily (hosting bill). Pages a business owns still lower themselves to 5 minutes.
export const revalidate = 604800;
export const dynamicParams = true;
// Needed for the line above to take effect: a dynamic route with no generateStaticParams is rendered on every request and never cached.
export function generateStaticParams() {
  return [];
}

type Params = { lang: string; slug: string };
// Section label: small, spaced capitals over a hairline (the restrained look).
const KICK = "text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-forest";
// One look for every link-out under the name (website, menu, order, reserve): an outlined button. Directions alone is filled.
const BTN = "self-center rounded-full border border-matcha px-4 py-1.5 font-medium text-matcha transition-colors hover:bg-matcha-soft";

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};
// "Austin, TX" in the US, "Kyoto, Japan" elsewhere.
const loc = (c: { city: string; state: string; cc?: string }, lang: Locale) => c.cc === "JP" && lang === "ja" ? c.city || countryName("JP", lang) : (!c.cc || c.cc === "US" ? [c.city, c.state] : [c.city, countryName(c.cc, lang)]).filter(Boolean).join(", ");

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { lang: raw, slug } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  const c = getCafeBySlug(slug);
  if (!c) {
    const gone = redirectedCafeSlug(slug) ? null : goneCafe(slug);
    if (gone) return { title: `${gone.name ?? (gone.hub ? `A café in ${gone.hub.city}` : "This café")}${gone.name && gone.hub ? ` (${gone.hub.city})` : ""}: no longer on the matcha map`, description: gone.hub ? `Matcha cafés in ${gone.hub.city} that are on the map.` : undefined, robots: { index: false, follow: true } };
    return { title: t("cafe.notFound"), robots: { index: false } };
  }
  let title = t("cafe.meta.title", { name: c.name, loc: loc(c, lang) });
  let description = t(c.via === "name" ? "cafe.meta.desc.name" : c.via === "reported" ? "cafe.meta.desc.reported" : c.via === "owner" ? "cafe.meta.desc.owner" : "cafe.meta.desc.web", { name: c.name, where: formatPlace(c, lang) });
  if (lang === "en") {
    // People search "{café} menu"; say so in the title, and when the café's own menu shows a clean matcha item with a price, quote it.
    // 2026-12-08: only where the page has a menu or a link to one. Titles promised it on every café and visitors found none.
    const hasMenu = !!(c.menu || c.pdf || c.platform || c.ev.some((e) => e.k === "menu") || getCafeProfile(c.id)?.menu?.length || euMenu(c.id) || jpMenu(c.id));
    title = hasMenu ? `${c.name} Menu: Matcha in ${loc(c, lang)}` : `${c.name}: Matcha in ${loc(c, lang)}`;
    const item = c.via === "web" || !c.via ? matchaItem(c) : null;
    const tail = hasMenu ? "Menu, directions, and member ratings and reviews." : "Address, directions, and member ratings and reviews.";
    if (item) description = `${c.name} in ${c.city || loc(c, lang)} lists ${item.name} at ${item.price} on its own menu. ${tail}`;
    else if (c.via === "name") description = `${c.name} at ${formatPlace(c, lang)} is named for matcha. ${tail}`;
    else if (c.via === "owner") description = `${c.name} at ${formatPlace(c, lang)} told us it serves matcha. ${tail}`;
    else if (c.via === "reported") description = `${c.name} at ${formatPlace(c, lang)} is reported by locals to serve matcha. ${tail}`;
    else description = `${c.name} at ${formatPlace(c, lang)} lists matcha on its own website. ${tail}`;
    // Japanese cafés are searched for by their Japanese name, so the title and snippet carry the Japanese words too.
    if (c.cc === "JP" && /[぀-ヿ一-鿿]/.test(c.name)) {
      title = hasMenu ? `${c.name} メニュー・抹茶 | Matcha menu in ${c.city || "Japan"}` : `${c.name} 抹茶 | Matcha in ${c.city || "Japan"}`;
      description = `${c.name}の${hasMenu ? "抹茶メニュー、" : ""}住所、地図。${description}`;
    }
  }
  // People in Japan search "{店名} メニュー" (2026-12-04: most Japanese searches that reach the site are a shop's name, often with メニュー).
  if (lang === "ja") {
    title = `${c.name} メニュー・抹茶｜${loc(c, lang)}`;
    description = `${c.name}の抹茶メニュー、住所、地図。${description}`;
    // When we hold the café's own menu (jp_menus.py), the title and snippet say what the page now has. No price words for a shared website.
    const m = c.cc === "JP" ? jpMenu(c.id) : null;
    if (m) {
      title = m.sh ? `${c.name} メニュー一覧・抹茶｜${loc(c, lang)}` : `${c.name} メニュー・値段・抹茶｜${loc(c, lang)}`;
      description = `${c.name}のメニュー${m.i.length}品${m.sh ? "" : "と値段"}（公式サイトの表記のまま）、抹茶メニュー、住所、地図。${m.i.slice(0, 3).map((x) => x[1]).join("、")}など。`;
    }
  }
  // Europe (2026-12-04): when we hold the café's own menu or hours, the title and snippet say so, in the local language where we have it.
  const eu = euMenu(c.id);
  if (lang === "en" && eu) description = `${c.name} in ${c.city || loc(c, lang)}: ${eu.i.length} menu items with prices${euHours(c.id) ? ", opening hours" : ""}, as on its own website, plus directions and member ratings.`;
  // Asia and Oceania (2026-12-05): "<café> menu" is what people there search, so the English title says menu when we hold it.
  if (lang === "en" && eu && AP.includes(c.cc ?? "")) title = `${c.name} menu, prices & matcha | ${loc(c, lang)}`;
  if (lang !== "en" && LOCAL_LANG[c.cc ?? ""] === lang) {
    const h = !!euHours(c.id);
    if (lang === "de") title = `${c.name}: ${eu ? "Speisekarte, Preise" : h ? "Öffnungszeiten" : "Infos"} & Matcha | ${loc(c, lang)}`;
    if (lang === "fr") title = `${c.name} : ${eu ? "carte, prix" : h ? "horaires" : "infos"} et matcha | ${loc(c, lang)}`;
    if (lang === "ko") title = `${c.name} ${eu ? "메뉴·가격" : h ? "영업시간" : "정보"} · 말차 | ${loc(c, lang)}`;
    if (lang === "es") title = `${c.name}: ${eu ? "carta, precios" : h ? "horario" : "información"} y matcha | ${loc(c, lang)}`;
  }
  const alternates = pageAlternates(lang, `/cafes/${cafeSlug(c)}`);
  return { title, description, alternates, openGraph: { title, description, url: alternates.canonical }, ...(c.id === DEMO_CAFE_ID ? { robots: { index: false, follow: false } } : {}) };
}

// The café's own menu (Japan): item names and prices exactly as its website writes them, under its own headings.
// The first groups are open; a long menu continues inside a fold, still in the page for search engines.
// Matcha items are marked, since that is what this site is about. A shared website's prices are left off.
const AP = ["AU", "NZ", "SG", "MY", "TH", "PH", "VN", "ID", "KH", "KR"];
const MATCHA_WORD = /抹茶|まっちゃ|マッチャ|matcha|maccha/i;
function SiteMenu({ m, t, host, date }: { m: JpMenu; t: (k: never, v?: Record<string, string | number>) => string; host: string; date: string }) {
  const tt = t as unknown as (k: string, v?: Record<string, string | number>) => string;
  const groups: { head: string; items: [string, string, string][] }[] = [];
  for (const it of m.i) {
    const g = groups[groups.length - 1];
    if (g && g.head === it[0]) g.items.push(it);
    else groups.push({ head: it[0], items: [it] });
  }
  const OPEN = 24;
  const open: typeof groups = [];
  const rest: typeof groups = [];
  let n = 0;
  for (const g of groups) {
    (n < OPEN ? open : rest).push(g);
    n += g.items.length;
  }
  const list = (gs: typeof groups) =>
    gs.map((g, gi) => (
      <div key={`${g.head}-${gi}`} className="mt-4 first:mt-3">
        {g.head && <h4 className="text-[0.8rem] font-semibold tracking-wide text-ink-muted">{g.head}</h4>}
        <ul className="mt-1 grid grid-cols-1 gap-x-10 sm:grid-cols-2">
          {g.items.map(([, name, price]) => (
            <li key={name} className="flex items-baseline justify-between gap-4 border-b border-line py-2">
              <span className={`min-w-0 break-words text-[0.95rem] leading-snug ${MATCHA_WORD.test(name) ? "font-semibold text-forest" : "text-ink"}`}>{name}</span>
              {!m.sh && <span className="max-w-[55%] text-right text-sm tabular-nums text-ink-muted">{price}</span>}
            </li>
          ))}
        </ul>
      </div>
    ));
  return (
    <section aria-labelledby="cafe-site-menu" className="mt-6 max-w-4xl rounded-[10px] border border-line bg-paper-raised p-4 sm:p-5">
      <h3 id="cafe-site-menu" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{tt(m.sh ? "cafe.sitemenu.h.shared" : "cafe.sitemenu.h")}</h3>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
        {tt(m.sh ? "cafe.sitemenu.note.shared" : "cafe.sitemenu.note", { n: m.i.length, date })}{" "}
        <a href={m.u} target="_blank" rel="noopener nofollow" className="underline hover:text-ink-muted">{tt("cafe.hours.source", { host })}</a>
      </p>
      {list(open)}
      {rest.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-matcha hover:underline">{tt("cafe.sitemenu.more", { n: m.i.length })}</summary>
          {list(rest)}
        </details>
      )}
    </section>
  );
}

// What a saved menu quote looks like once shortened for the page; used to show the same lines only once.
function evKey(e: { s: string[]; st?: number }): string {
  if (e.st === 1) return e.s.join("|");
  if (saysNothing(e.s)) return "says-nothing";
  const lines = menuLines(e.s);
  return lines.length ? JSON.stringify(lines) : e.s.slice(0, 2).join("|");
}

// The saved quotes to show: each distinct one once; quotes that say nothing (a bare "抹茶" from a shop's navigation) are left
// out when another quote has something to show, and otherwise one of them stays as a source link with no quote.
function evShown<E extends { s: string[]; st?: number }>(ev: E[]): E[] {
  const distinct = ev.filter((e, i, all) => all.findIndex((x) => evKey(x) === evKey(e)) === i);
  const useful = distinct.filter((e) => evKey(e) !== "says-nothing");
  return useful.length ? useful : distinct.slice(0, 1);
}

export default async function CafePage({ params }: { params: Promise<Params> }) {
  const { lang: rawLang, slug } = await params;
  if (!isLocale(rawLang)) notFound();
  const lang: Locale = rawLang;
  const t = getT(lang);
  const c = getCafeBySlug(slug);
  if (!c) {
    const to = redirectedCafeSlug(slug);
    if (to) permanentRedirect(localePath(lang, `/cafes/${to}`));
    const gone = goneCafe(slug);
    if (!gone) notFound();
    return <CafeGone gone={gone} lang={lang} />;
  }
  // A venue renamed with its place in brackets keeps working at its old address, which now forwards to the current one (one page for Google, not two).
  if (slug !== cafeSlug(c)) permanentRedirect(localePath(lang, `/cafes/${cafeSlug(c)}`));
  const where = formatPlace(c, lang);
  const near = nearbyCafes(c, 6);
  const cc = (c.cc || "US").toUpperCase();
  const cityEntry = c.city ? getPlaceIndex().cities.get(`${cc}/${citySlug(c.city, cc === "US" ? c.state : "")}`) : undefined;
  const cityHub = cityEntry && cityEntry.cafes.length >= MIN_CAFES_FOR_CITY_PAGE ? cityEntry : null;
  const siblings = chainSiblings(c);
  const photoIds = [c.id, ...siblings.map((x) => x.id)];
  const profile = getCafeProfile(c.id);
  const events = await getCafeEvents(c.id);  // only what the café's owner made in the dashboard
  const owner = await getOwnerData(c.id);  // set when the verified owner has customised the page
  const claimed = !!owner || (await cafeHasOwner(c.id));  // an account already owns this café: no "claim" prompt
  // the owner's "Our matcha" choices, looked up again so the page only ever shows what the database holds
  const ourPicks = (
    await Promise.all(
      (Array.isArray(owner?.page.matcha_picks) ? owner.page.matcha_picks : []).slice(0, MAX_PICKS).map(async (p) => {
        const rows = typeof p?.brand === "string" ? await getBrandProducts(p.brand) : [];
        const hit = rows.find((x) => x.id === p.id);
        return rows.length ? [{ brand: rows[0].brand_name, id: hit?.id ?? null, name: hit?.product_name ?? null }] : [];
      })
    )
  ).flat();
  // "Matcha supplied by": only a café's own account can name its wholesalers
  const suppliedBy = claimed ? (await getCafeSuppliers(c.id)).flatMap((x) => { const w = supplierBySlug(x); return w ? [w] : []; }) : [];
  if (claimed || events.length > 0) await ownedPageFreshness(c.id);  // an owner edits this page: keep its cached copy for minutes, not a day
  const link = "text-matcha hover:text-forest underline";
  // The café's other pages and handles (Instagram, Yelp, TikTok...): every source host that is not its own website.
  const ownHost = c.url ? hostOf(c.url) : "";
  const extra = getCafeExtras(c.id);
  const socialKey = (u: string) => {
    const h = hostOf(u);
    return h === "instagram.com" ? "instagram" : h === "facebook.com" ? "facebook" : h === "tiktok.com" ? "tiktok" : h === "x.com" || h === "twitter.com" ? "x" : h === "youtube.com" ? "youtube" : null;
  };
  const socialLinks: Record<string, string> = { ...(extra?.social ?? {}) };
  for (const u of [...c.ev.map((e) => e.u), ...(profile?.links ?? []).map((l) => l.url)]) {
    const k = socialKey(u);
    if (k && !socialLinks[k]) socialLinks[k] = u;
  }
  // Link-in-bio pages (Linktree and friends) are shown as their own "All links" icon, not as the café's website.
  const HUBS = /(^|\.)(linktr\.ee|beacons\.ai|bio\.link|lnk\.bio|linkin\.bio|campsite\.bio|taplink\.cc|solo\.to|msha\.ke|stan\.store|carrd\.co)$/i;
  const isHub = (u: string | null | undefined) => !!u && HUBS.test(hostOf(u));
  const hubUrl = [c.url, ...c.ev.map((e) => e.u), ...(profile?.links ?? []).map((l) => l.url)].find((u) => isHub(u)) ?? null;
  if (hubUrl) socialLinks.linkinbio = hubUrl;
  // The owner's own website and ordering links replace the ones we found by crawling; they never sit side by side.
  const siteUrl = owner?.page.website_url || (c.url && !isHub(c.url) ? c.url : null);
  for (const [k, v] of Object.entries(owner?.page.links ?? {})) socialLinks[k] = v;
  if (owner?.page.website_url) socialLinks.website = owner.page.website_url;
  const phone = visiblePhone(owner?.page.phone) ?? publishedPhone(c.id, c.phone) ?? publishedPhone(c.id, extra?.phone);
  const ownerHours = owner ? DAYS.filter(([k]) => owner.page.hours[k]).map(([k, name]) => `${name}: ${owner.page.hours[k]}`) : [];
  const hours = ownerHours.length ? ownerHours : (profile?.hours ?? extra?.hours ?? null);
  // Japan: the hours as the café's own website writes them, when no other source has them (scripts/cafes/weekly/jp_hours.py)
  const siteHours: JpHours | null = !(hours && hours.length) ? ((cc === "JP" ? jpHours(c.id) : euHours(c.id)) ?? checkedHours(c.id)) : null;
  // Japan: the café's own menu, item names and prices as its website writes them (scripts/cafes/weekly/jp_menus.py).
  // An owner's page and a researched profile menu come first: ours is only shown when neither has one.
  const siteMenu: JpMenu | null = !owner && !(profile?.menu && profile.menu.length > 0) ? (cc === "JP" ? jpMenu(c.id) : euMenu(c.id)) : null;
  const prefHref = cc === "JP" ? prefPath(c.state) : null;
  const specialist = c.focus || c.via === "name";
  // The About card (the owner's own, else the researched profile) sits beside the opening hours.
  const hasAbout =
    (!!owner && !!(owner.page.bio || owner.page.matcha_info || ourPicks.length > 0 || owner.page.amenities.length > 0)) ||
    (!!profile && !!(profile.about || profile.matcha || (profile.facts?.length ?? 0) > 0) && !owner?.page.bio);

  // On a wide screen the matcha menu sits under the opening hours (owner 2026-12-10). A claimed page keeps the owner's own order.
  // A full menu read from the café's site is too wide for that column, so it stays in the page body.
  const menuUnderHours = !claimed;
  const fullMenu = siteMenu ? <SiteMenu m={siteMenu} t={t} host={hostOf(siteMenu.u)} date={fmtDate(siteMenu.d, lang)} /> : null;
  const menuBox = (
          <CafeMenuManager cafeId={c.id} fallbackTitle={t("cafe.menu.h2")}>
            <>
            {/* an owned page that shows its menu doesn't also say we haven't seen one */}
            {/* A menu we read from the café's site makes "we could not read a menu" untrue, so that note is left out. */}
            {!(!!profile?.menu?.length && (c.via === "name" || (claimed && c.via === "reported"))) && (
              <p className="text-sm text-ink-muted">
                {c.via === "name" ? t("cafe.menu.name") : c.via === "reported" ? t("cafe.menu.reported") : c.via === "owner" ? t("cafe.menu.owner") : t("cafe.menu.web", { date: fmtDate(c.checked, lang) })}
              </p>
            )}
            {/* a short menu is drawn as tiles, each with a small picture of the kind of drink; a long one stays a compact list */}
            {profile?.menu && profile.menu.length > 0 && profile.menu.length <= 8 && (
              <ul className={`mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 ${menuUnderHours ? "lg:grid-cols-1" : ""}`}>
                {profile.menu.map((m) => (
                  <li key={m.name} className="flex items-start gap-3.5 rounded-[10px] border border-line bg-paper p-3.5">
                    <DrinkIcon name={m.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="font-semibold leading-snug text-ink">{m.name}</span>
                        {(m.price ?? null) !== null && <span className="shrink-0 text-sm tabular-nums text-ink-muted">{m.price}</span>}
                      </div>
                      {m.note && <p className="mt-0.5 text-[0.85rem] leading-relaxed text-ink-muted">{m.note}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {profile?.menu && profile.menu.length > 8 && (
              <ul className={`mt-4 grid max-w-4xl grid-cols-1 gap-x-10 border-t border-line sm:grid-cols-2 ${menuUnderHours ? "lg:grid-cols-1" : ""}`}>
                {/* a compact menu list: name and price on one line, the café's own note under it */}
                {profile.menu.map((m) => (
                  <li key={m.name} className="border-b border-line py-2.5">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-[0.95rem] font-semibold leading-snug text-ink">{m.name}</span>
                      {(m.price ?? null) !== null && <span className="shrink-0 text-sm tabular-nums text-ink-muted">{m.price}</span>}
                    </div>
                    {m.note && <p className="mt-0.5 text-[0.8rem] leading-relaxed text-ink-muted">{m.note}</p>}
                  </li>
                ))}
              </ul>
            )}
            {!(profile?.menu && profile.menu.length > 0) && c.ev.length > 0 && (<ul className="mt-4 flex flex-col gap-3">
              {/* two pages of one site often carry the same words (its navigation); the same quote is shown once */}
              {/* compared as shown: two different saved quotes can shorten to the same lines (seen on Japanese pages, 2026-12-04) */}
              {evShown(c.ev).map((e) => (
                <li key={e.u} className="max-w-2xl rounded-[10px] border border-line bg-paper-raised px-4 py-3">
                  {(() => {
                    // Short form: the item and its price when both can be read with certainty, else only the few words around "matcha".
                    // (Menu text we could not shorten safely is shown as saved.)
                    if (e.st !== 1 && saysNothing(e.s)) return null;
                    const lines = e.st === 1 ? [] : menuLines(e.s);
                    const bold = (q: string) =>
                      q.split(/(\bmatchas?\b|\bmaccha\b|抹茶|まっちゃ|マッチャ|말차)/i).map((part, i) => (/^(matchas?|maccha|抹茶|まっちゃ|マッチャ|말차)$/i.test(part) ? <strong key={i}>{part}</strong> : part));
                    if (e.st === 1)
                      return e.s.map((q) => (
                        <p key={q} className="text-sm text-ink leading-relaxed [&:not(:first-of-type)]:mt-2">
                          {rich(t("cafe.menuItem", { item: "{item}" }), { item: <strong>{q}</strong> })}
                        </p>
                      ));
                    if (lines.length === 0)
                      return e.s.slice(0, 2).map((q) => (
                        <p key={q} className="text-sm text-ink leading-relaxed [&:not(:first-of-type)]:mt-2">
                          &ldquo;&hellip;{bold(q.replace(/<!--|-->/g, " ").replace(/\s+/g, " ").trim())}&hellip;&rdquo;
                        </p>
                      ));
                    return (
                      <ul className="flex flex-col gap-1.5">
                        {lines.map((l) =>
                          "name" in l ? (
                            <li key={l.name} className="flex items-baseline justify-between gap-4 text-[0.95rem] text-ink">
                              <span className="font-semibold">{l.name}</span>
                              {/* a shared site's prices may belong to another location, so they are left off */}
                              {l.price && c.shared <= 1 && <span className="tabular-nums text-ink-muted">{l.price}</span>}
                            </li>
                          ) : (
                            <li key={l.excerpt} className="text-[0.95rem] leading-relaxed text-ink">
                              &ldquo;&hellip;{bold(l.excerpt)}&hellip;&rdquo;
                            </li>
                          )
                        )}
                      </ul>
                    );
                  })()}
                  <p className={`${e.st !== 1 && saysNothing(e.s) ? "" : "mt-1.5 "}text-xs text-ink-faint`}>
                    {rich(t(e.k === "menu" ? "cafe.from.menu" : e.k === "home" ? "cafe.from.home" : "cafe.from.other", { link: "{link}" }), {
                      link: (
                        <a href={e.u} target="_blank" rel="noopener noreferrer" className={link}>
                          {hostOf(e.u)}
                        </a>
                      ),
                    })}
                  </p>
                </li>
              ))}
            </ul>)}
            {c.shared > 1 && <p className="mt-3 text-xs text-ink-faint">{t("cafe.shared", { count: c.shared })}</p>}
            {!menuUnderHours && fullMenu}
            </>
          </CafeMenuManager>
  );

  // Unclaimed pages run the reviews down the left column, beside the hours and menu, so the page has no empty half.
  const cardsBelow = (() => {
        const cards: Record<CafeSection, React.ReactNode> = {
          photos: (
            <>
          {owner && <OwnerCafeSections part="photos" name={c.name} page={owner.page} photos={owner.photos} files={owner.files} products={owner.products} />}
            </>
          ),
          menu: (
            <>
          {owner && <OwnerCafeSections part="menu" name={c.name} page={owner.page} photos={owner.photos} files={owner.files} products={owner.products} />}

          {!menuUnderHours && menuBox}
          {menuUnderHours && fullMenu}

          {ourPicks.length === 0 && getCafeMatchaBrands(c.id).length > 0 && (
            <section aria-labelledby="cafe-matcha-used" className="mt-6 overflow-hidden rounded-md border-2 border-line bg-paper-raised shadow-sm">
              <div className="border-b-2 border-line px-5 py-4 sm:px-7">
                <h2 id="cafe-matcha-used" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">The matcha they use</h2>
                <p className="mt-1 text-sm text-ink-muted">Named on their own website. Tap through to see the matcha itself.</p>
              </div>
              <ul className="grid gap-3 p-5 sm:p-7">
                {getCafeMatchaBrands(c.id).map((m) => (
                  <li key={`${m.brand}-${m.product ?? ""}`} className="rounded-md border-2 border-line bg-paper px-4 py-3">
                    <p className="font-display text-lg font-semibold text-ink">
                      <Link href={`/brands/${encodeURIComponent(m.brand)}`} className="text-matcha underline hover:text-forest">{m.brand}</Link>
                      {m.product && <> &middot; <Link href={`/products/${m.product}`} className="text-matcha underline hover:text-forest">{m.name ?? "see the matcha"}</Link></>}
                    </p>
                    <p className="mt-1 text-sm text-ink-muted">&ldquo;{m.quote}&rdquo;</p>
                    <p className="mt-1 text-xs text-ink-muted">Source: <a href={m.page} target="_blank" rel="nofollow noopener noreferrer" className="underline hover:text-forest">their website ↗</a>{m.locations > 1 ? ` · their site covers ${m.locations} locations` : ""}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
            </>
          ),
          shop: (
            <>
          {owner && <OwnerCafeSections part="shop" name={c.name} page={owner.page} photos={owner.photos} files={owner.files} products={owner.products} />}

          {profile?.shop && profile.shop.length > 0 && (
            <section aria-labelledby="cafe-shop" className="mt-6 overflow-hidden rounded-md border-2 border-gold bg-gradient-to-br from-gold-soft to-paper-raised shadow-sm">
              <div className="border-b-2 border-gold/40 px-5 py-4 sm:px-7">
                <h2 id="cafe-shop" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Shop</h2>
                <p className="mt-1 text-sm text-ink-muted">{profile.shopFrom ? <>Sold in the online shop at {profile.shopFrom}, shared by all of their locations. Prices and stock are theirs, so check the product page.</> : <>Sold in {c.name}&rsquo;s own online shop. Prices and stock are theirs, so check the product page.</>}</p>
              </div>
              <ul className="grid gap-3 p-5 sm:grid-cols-2 sm:p-7 lg:grid-cols-3">
                {profile.shop.map((x) => (
                  <li key={x.url} className="flex flex-col rounded-md border-2 border-line bg-paper-raised px-4 py-3 shadow-sm">
                    <p className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-display text-lg font-semibold text-ink">{x.name}</span>{x.price && <span className="tabular-nums text-ink-muted">{x.price}</span>}</p>
                    {x.note && <p className="mt-1 text-sm text-ink-muted">{x.note}</p>}
                    <a href={x.url} target="_blank" rel="nofollow noopener noreferrer" className="mt-auto pt-3 text-sm text-matcha underline hover:text-forest">View in their shop ↗</a>
                  </li>
                ))}
              </ul>
            </section>
          )}
            </>
          ),
          reviews: (
            <>
          <LazyMount><Comments alwaysOpen targetType="cafe" targetKey={c.id} subject={c.name} heading={t("cafe.reviews.heading")} placeholder={t("cafe.reviews.ph")} siblings={siblings} /></LazyMount>
            </>
          ),
          about: (
            <>
          {/* shown beside the opening hours at the top of the page */}
            </>
          ),
        };
        return sectionOrder(owner?.page.section_order ?? (claimed ? undefined : ["photos", "menu", "shop", "reviews", "about"]), CAFE_SECTIONS).map((k) => <Fragment key={k}>{cards[k]}</Fragment>);
      })();

  return (
    <main style={owner ? accentStyle(owner.page.accent) : undefined} className="cafe-look flex-1 max-w-6xl mx-auto w-full px-6 py-8">
      {!claimed && c.id !== DEMO_CAFE_ID && <OwnerFreshness kind="cafe" id={c.id} />}
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CafeOrCoffeeShop",
              "@id": `${SITE_URL}/cafes/${cafeSlug(c)}#cafe`,
              name: c.name,
              url: siteUrl ?? undefined,
              telephone: phone ?? undefined,
              hasMenu: c.menu ?? undefined,
              image: owner?.page.cover_path ? cafeMediaUrl(owner.page.cover_path) : undefined,
              logo: owner?.page.logo_path ? cafeMediaUrl(owner.page.logo_path) : undefined,
              sameAs: Object.entries(socialLinks).filter(([k]) => k !== "website" && k !== "linkinbio").map(([, v]) => v),
              address: { "@type": "PostalAddress", streetAddress: c.address, addressLocality: c.city, addressRegion: c.state || undefined, postalCode: c.zip, addressCountry: c.cc ?? "US" },
              geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lng },
            },
            {
              // the trail Google shows above the result: Matcha cafés > country > city > café
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Matcha cafés", item: `${SITE_URL}/cafes` },
                { "@type": "ListItem", position: 2, name: countryName(cc, "en"), item: `${SITE_URL}/cafes/in/${cc.toLowerCase()}` },
                ...(cityHub ? [{ "@type": "ListItem", position: 3, name: cityLabel(cityHub, "en"), item: `${SITE_URL}${cityPath(cityHub)}` }] : []),
                { "@type": "ListItem", position: cityHub ? 4 : 3, name: c.name, item: `${SITE_URL}/cafes/${cafeSlug(c)}` },
              ],
            },
          ],
        }}
      />

      {c.id === DEMO_CAFE_ID && <p className="mb-3 rounded-sm border-2 border-gold bg-gold-soft px-4 py-2 text-sm text-ink">Demo page: a made-up café that MatchaDB staff use to preview what a café owner&apos;s page looks like. It is not a real business.</p>}
      <nav aria-label={t("prod.crumb.aria")} className="text-sm text-ink-faint">
        <Link href="/matcha-map" className="hover:text-ink-muted">
          {t("cafe.crumb")}
        </Link>{" "}
        / <Link href={`/cafes/in/${cc.toLowerCase()}`} className="hover:text-ink-muted">{countryName(cc, lang)}</Link>
        {prefHref && (
          <>
            {" "}/ <Link href={prefHref} className="hover:text-ink-muted">{prefLabel(c.state, lang, false)}</Link>
          </>
        )}
        {cityHub && (
          <>
            {" "}/ <Link href={cityPath(cityHub)} className="hover:text-ink-muted">{cityLabel(cityHub, lang)}</Link>
          </>
        )}{" "}
        / {c.name}
      </nav>

      {owner?.page.cover_path && (
        // eslint-disable-next-line @next/next/no-img-element -- owner cover photo from storage
        <img src={cafeMediaUrl(owner.page.cover_path)} alt={`${c.name}`} className="mt-3 h-40 w-full rounded-[10px] border border-line object-cover sm:h-64" />
      )}
      {owner?.page.announcement && (
        <p className="mt-3 rounded-[10px] border border-matcha bg-matcha-soft px-4 py-3 text-sm font-medium text-forest" role="status">{owner.page.announcement}</p>
      )}
      <header className="mt-6">
        {/* an owner's page without a cover photo opens on the map, never on bare text */}
        {owner && !owner.page.cover_path && <div className="mb-8"><MiniMap lat={c.lat} lng={c.lng} label={`Map of ${c.name}`} hero /></div>}
        {!owner && c.id !== DEMO_CAFE_ID && <div className="mb-8"><CafeHero ids={photoIds} name={c.name} lat={c.lat} lng={c.lng} /></div>}
        {/* On a phone the order is: name and buttons, hours, then rating and story. On a wide screen the hours stand at the right. */}
        <div className="flex flex-col gap-y-7 lg:grid lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start lg:gap-x-12">
          <div className="contents lg:block lg:min-w-0">
          <div className="order-1 min-w-0">
            <div className="flex items-center gap-4">
              {owner?.page.logo_path && (
                // eslint-disable-next-line @next/next/no-img-element -- owner logo from storage
                <img src={cafeMediaUrl(owner.page.logo_path)} alt={`${c.name} logo`} width={96} height={96} className="h-20 w-20 shrink-0 object-contain sm:h-24 sm:w-24" />
              )}
              <h1 className="font-display text-4xl sm:text-6xl font-semibold text-ink leading-[1.02] text-balance">{c.name}</h1>
            </div>
            <p className="mt-2 text-ink-muted">{where}</p>
            {cityHub && (
              <p className="mt-1 text-sm">
                <Link href={cityPath(cityHub)} className="font-medium text-matcha underline hover:text-forest">
                  {lang === "en" ? `See all ${cityHub.cafes.length} matcha cafés in ${cityLabel(cityHub, lang)}` : `${cityLabel(cityHub, lang)} (${cityHub.cafes.length})`}
                </Link>
              </p>
            )}
            {owner?.page.tagline && <p className="mt-2 font-display text-lg text-forest">{owner.page.tagline}</p>}
            {(owner || specialist || isTakeHome(c.id)) && (
              <p className="mt-3 flex flex-wrap gap-2">
                {specialist && <span className="inline-flex items-center rounded-full bg-matcha px-3 py-0.5 text-xs font-semibold text-paper">{t("cafe.chip.specialist")}</span>}
                {owner && <span className="inline-flex items-center gap-1.5 rounded-full border border-matcha bg-matcha-soft px-3 py-0.5 text-xs font-medium text-forest">✓ Verified owner</span>}
                {isTakeHome(c.id) && <span className="inline-flex items-center gap-1.5 rounded-full border border-gold bg-gold-soft px-3 py-0.5 text-xs font-medium text-ink">{t("cafe.takehome")}</span>}
              </p>
            )}
            <div className="cafe-actions mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 border-y border-line py-3 text-sm">
              <a data-primary href={directionsUrl(c)} target="_blank" rel="noopener noreferrer" className="rounded-full bg-matcha px-5 py-2 font-medium text-paper hover:bg-forest transition-colors">
                {t("cafe.directions")}
              </a>
              <FavoriteCafeButton cafeId={c.id} name={c.name} />
              <ShareButton name={c.name} />
              {/* social profiles sit on the same line as the main buttons */}
              <span className="contents [&_a]:h-9 [&_a]:w-9 [&_svg]:scale-90"><SocialIcons links={socialLinks} /></span>
              {!claimed && c.id !== DEMO_CAFE_ID && <ClaimButton kind="cafe" id={c.id} name={c.name} />}
              {c.id !== DEMO_CAFE_ID && <BusinessMessageButton handle={`cafe:${c.id}`} />}
              {siteUrl && (
                <a href={siteUrl} target="_blank" rel="noopener noreferrer" className={BTN}>
                  {t("cafe.website", { host: hostOf(siteUrl) })}
                </a>
              )}
              {c.menu && (
                <a href={c.menu} target="_blank" rel="noopener noreferrer" className={BTN}>
                  {t("cafe.fullMenu")}
                </a>
              )}
              {c.platform && !owner?.page.order_url && (
                <a href={c.platform} target="_blank" rel="noopener noreferrer" className={BTN}>
                  {t("cafe.order")}
                </a>
              )}
              {c.pdf && (
                <a href={c.pdf} target="_blank" rel="noopener noreferrer" className={BTN}>
                  {t("cafe.pdf")}
                </a>
              )}
              {owner?.page.order_url && (
                <a href={owner.page.order_url} target="_blank" rel="noopener noreferrer" className={BTN}>Order online</a>
              )}
              {owner?.page.reservation_url && (
                <a href={owner.page.reservation_url} target="_blank" rel="noopener noreferrer" className={BTN}>Reserve a table</a>
              )}
            </div>
            {/* contact details read as plain lines with an icon, the way the sites we model list them; every link-out above is the same outlined button */}
            {(phone || owner?.page.public_email) && (
              <p className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[0.95rem]">
                {phone && (
                  <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-2 text-ink hover:text-matcha">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-matcha"><path d="M5 4h4l2 5-2.5 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" /></svg>
                    {cc === "JP" && lang === "ja" ? japanPhone(phone) : phone.replace(/^\+?1?[\s-]*(\d{3})[\s.-]*(\d{3})[\s.-]*(\d{4})$/, "($1) $2-$3")}
                  </a>
                )}
                {owner?.page.public_email && (
                  <a href={`mailto:${owner.page.public_email}`} className="inline-flex items-center gap-2 text-ink hover:text-matcha">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-matcha"><path d="M3 6h18v12H3zM3 7l9 6 9-6" /></svg>
                    {owner.page.public_email}
                  </a>
                )}
              </p>
            )}
            <div className="mt-6 max-w-md">
              <h2 className={KICK}>{t("cafe.k.hours")}</h2>
              {siteHours ? (
                <>
                  <HoursList
                    lang={cc === "JP" ? "ja" : undefined}
                    rows={[...siteHours.h.map((h) => ({ value: h })), ...(siteHours.c ? [{ label: t("pref.closed"), value: siteHours.c }] : [])]}
                    more={t("cafe.hours.more")}
                    less={t("cafe.hours.less")}
                  />
                  <p className="mt-2 text-xs text-ink-faint">
                    {t("cafe.hours.site", { date: siteHours.d })}{" "}
                    <a href={siteHours.u} target="_blank" rel="noopener nofollow" className="underline hover:text-ink-muted">{t("cafe.hours.source", { host: hostOf(siteHours.u) })}</a>
                  </p>
                </>
              ) : hours && hours.length > 0 ? (
                <>
                  <HoursList rows={formatHours(hours, c.cc).map((h) => ({ label: h.days || undefined, value: h.time }))} more={t("cafe.hours.more")} less={t("cafe.hours.less")} />
                  <p className="mt-2 text-xs text-ink-faint">{ownerHours.length ? "Set by the owner." : profile?.hours && profile.hoursFrom !== "website" ? "As reported at opening; check before you go." : "From their website; check before you go."}</p>
                </>
              ) : (
                <p className="mt-3 text-sm text-ink-muted">{t("cafe.hours.none")}</p>
              )}
            </div>
          </div>
          <div className="order-3 min-w-0">
            <ProductRating key={c.id} cafeId={c.id} productName={c.name} className="mt-4 rounded-[10px] border border-line bg-paper-raised px-4 py-3 max-w-md" />
            {extra?.desc && !profile?.about && (
              <p className="mt-4 max-w-prose text-sm italic leading-relaxed text-ink-muted">
                &ldquo;{extra.desc}&rdquo; <span className="not-italic text-ink-faint">· {ownHost}</span>
              </p>
            )}
            {suppliedBy.length > 0 && (
              <p className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-2 rounded-md border border-line bg-paper-raised px-4 py-3 text-sm text-ink-muted">
                <span className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Matcha supplied by</span>
                {suppliedBy.map((w) => (
                  <Link key={w.slug} href={`/wholesale/${w.slug}`} className="rounded-full border border-matcha bg-matcha-soft px-3 py-1 font-medium text-forest transition-colors hover:bg-matcha hover:text-paper">{w.name}</Link>
                ))}
              </p>
            )}
            {hasAbout && (
              <div className="mt-8 [&>section]:mt-0">
          {owner && <OwnerCafeSections part="about" aboutSplit="story" name={c.name} page={owner.page} photos={owner.photos} files={owner.files} products={owner.products} />}

          {profile && (profile.about || profile.matcha || (profile.facts?.length ?? 0) > 0) && !owner?.page.bio && (
            <AboutCard id="cafe-about" split="story" name={c.name} story={profile.about} matcha={profile.matcha} matchaLabel="The matcha" facts={(profile.facts ?? []) as [string, string][]} />
          )}
              </div>
            )}
          </div>
            {menuUnderHours && <div className="order-5 min-w-0 lg:mt-8">{cardsBelow}</div>}
          </div>
          <div className="contents lg:block lg:min-w-0">
          <div className="order-2 min-w-0">
            {/* on a phone the Directions button above already does this, so the address bar is kept for wide screens and cover-photo pages */}
            <div className="overflow-hidden border border-line bg-paper-raised">
              {owner || c.id === DEMO_CAFE_ID
                ? (owner && !owner.page.cover_path ? null : <MiniMap lat={c.lat} lng={c.lng} label={`Map of ${c.name}`} />)
                : <CafeSideMap ids={photoIds} name={c.name} lat={c.lat} lng={c.lng} />}
              <a href={directionsUrl(c)} target="_blank" rel="noopener noreferrer" className="group flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-matcha-soft">
                <span className="min-w-0 truncate font-medium text-ink">{c.address || loc(c, lang)}</span>
                <span className="shrink-0 font-medium text-matcha">{t("cafe.directions")} →</span>
              </a>
            </div>
            {/* under the map: what a visitor decides on. Every line is a fact we hold or the owner set. */}
            {!hasAbout && events.length > 0 && <div className="mt-7"><CafeEventsCard events={events} lang={lang} /></div>}
            {hasAbout && <div className="mt-7 flex flex-col gap-7 [&>div]:w-full">
              <div>
          {events.length > 0 && <div className="mb-6"><CafeEventsCard events={events} lang={lang} /></div>}
          {owner && <OurMatcha picks={ourPicks} text={owner.page.matcha_info} />}

          {profile && (profile.about || profile.matcha || (profile.facts?.length ?? 0) > 0) && !owner?.page.bio && (
            <AboutCard id="cafe-matcha" split="matcha" name={c.name} story={profile.about} matcha={profile.matcha} matchaLabel="The matcha" facts={(profile.facts ?? []) as [string, string][]} />
          )}
              </div>
            </div>}
          </div>
          {menuUnderHours && <div className="order-4 min-w-0">{menuBox}</div>}
          </div>
        </div>

      </header>

      {!menuUnderHours && cardsBelow}

      {near.length > 0 && (
        <section className="mt-10 border-t border-line pt-7" aria-labelledby="cafe-near">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="cafe-near" className={KICK}>
              {t("cafe.near")}
            </h2>
            {/* the city page is what people searching "matcha near me" land on: link every café to its own town's list */}
            {cityHub && (
              <Link href={cityPath(cityHub)} className="text-sm font-medium text-matcha underline hover:text-forest">
                {lang === "en" ? `All ${cityHub.cafes.length} matcha cafés in ${cityLabel(cityHub, lang)} →` : `${cityLabel(cityHub, lang)} (${cityHub.cafes.length}) →`}
              </Link>
            )}
          </div>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {near.map((n) => {
              const d = !n.cc || n.cc === "US" ? n.miles : n.miles * 1.609344;
              const it = matchaItem(n);
              return (
                <li key={n.id} className="rounded-[10px] border border-line bg-paper-raised p-5 transition-colors hover:border-matcha">
                  <Link href={`/cafes/${cafeSlug(n)}`} className="font-semibold text-ink hover:text-matcha">{n.name}</Link>
                  <span className="mt-0.5 block text-[0.8rem] tabular-nums text-ink-faint">
                    {`${d < 10 ? d.toFixed(1) : Math.round(d)} ${!n.cc || n.cc === "US" ? "mi" : "km"}`} · {loc(n, lang)}
                  </span>
                  {(n.focus || n.via === "name" || it) && (
                    <span className="mt-3 flex flex-wrap gap-1.5">
                      {(n.focus || n.via === "name") && <span className="rounded-full bg-matcha px-3 py-0.5 text-[0.8rem] font-semibold text-paper">{t("cafe.chip.specialist")}</span>}
                      {it && <span className="rounded-full bg-matcha-soft px-3 py-0.5 text-[0.8rem] font-medium text-forest">{it.name}, {it.price}</span>}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="mt-10 border-t border-line pt-5 text-sm text-ink-muted">
        {rich(t("cafe.correct", { link: "{link}" }), {
          link: (
            <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`MatchaDB café correction: ${c.name}`)}`} className={link}>
              {t("cafe.correct.link")}
            </a>
          ),
        })}
      </p>

      <div className="mt-4 flex justify-center">
        <ReportNoMatchaButton cafeId={c.id} name={c.name} />
      </div>
    </main>
  );
}
