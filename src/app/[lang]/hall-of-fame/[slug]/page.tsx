import type { Metadata } from "next";
import Link from "@/i18n/Link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { Figure, Nameplate, Niche } from "@/components/HallOfFame";
import { PersonMap } from "@/components/PersonMap";
import { PEOPLE, personBySlug, type Era } from "@/lib/matcha-people";
import { PERSON_IMAGES } from "@/lib/matcha-people-images";
import { SITE_URL } from "@/lib/site";
import { langOf } from "@/i18n/params";
import { isLocale, type Locale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { pageAlternates } from "@/i18n/seo";

// One person's full page in the Matcha Hall of Fame: everything we hold on them, with sources and every picture.
// Built on first visit and then kept for a day, like the wholesale pages: prebuilding every page family pushes the deploy
// over Amplify's size limit.
export const revalidate = 86400;
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string; slug: string }> }): Promise<Metadata> {
  const { slug, lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const p = personBySlug(slug);
  if (!p) return {};
  const t = getT(lang);
  const alternates = pageAlternates(lang, `/hall-of-fame/${p.slug}`);
  const title = `${p.name}: ${p.title} | ${t("c.menu.hof.label")}`;
  const description = p.bio.length > 158 ? `${p.bio.slice(0, p.bio.lastIndexOf(" ", 155))}…` : p.bio;
  return { title, description, alternates, openGraph: { title, description, url: alternates.canonical } };
}

export default async function HallOfFamePersonPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { slug } = await params;
  const lang = await langOf(params);
  const t = getT(lang);
  const p = personBySlug(slug);
  if (!p) notFound();
  const images = PERSON_IMAGES[p.slug] ?? [];
  const portrait = images[0];
  const i = PEOPLE.indexOf(p);
  const prev = PEOPLE[i - 1];
  const next = PEOPLE[i + 1];
  const eraLabel = (e: Era) => t(`hof.era.${e}` as "hof.era.china");
  const panel = "mt-6 overflow-hidden rounded-md border-2 border-line bg-paper-raised shadow-sm";
  const head = "border-b border-line bg-matcha-soft px-4 py-2.5 font-mono text-xs tracking-[0.2em] uppercase text-forest sm:px-6";
  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Matcha Hall of Fame", item: `${SITE_URL}/hall-of-fame` },
            { "@type": "ListItem", position: 2, name: p.name, item: `${SITE_URL}/hall-of-fame/${p.slug}` },
          ],
        }}
      />
      <nav aria-label={t("prod.crumb.aria")} className="flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
        <Link href="/" className="transition-colors hover:text-matcha">MatchaDB</Link>
        <span aria-hidden="true">/</span>
        <Link href="/hall-of-fame" className="transition-colors hover:text-matcha">{t("c.menu.hof.label")}</Link>
        <span aria-hidden="true">/</span>
        <span className="text-ink-faint">{p.name}</span>
      </nav>

      <header className="mt-4 rounded-md border-2 border-matcha bg-gradient-to-br from-matcha-soft to-paper-raised p-5 shadow-sm sm:grid sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-8 sm:p-8">
        <div className="mx-auto w-48 sm:w-full">
          <Niche img={portrait} className="mx-auto aspect-[4/5] w-[86%]" />
          <Nameplate p={p} big />
        </div>
        <div className="mt-5 text-center sm:mt-0 sm:text-left">
          <p className="font-mono text-xs tracking-[0.2em] uppercase text-forest">{t("hof.eyebrow")} · {eraLabel(p.era)}</p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-ink leading-tight text-balance">{p.name}</h1>
          <p className="mt-2 text-lg font-medium text-matcha text-balance">{p.title}</p>
          {portrait && (
            <p className="mt-3 text-xs leading-snug text-ink-faint">
              {portrait.caption}.{" "}
              <a href={portrait.page} target="_blank" rel="noopener noreferrer" className="underline hover:text-ink-muted">
                {portrait.credit}
              </a>
            </p>
          )}
        </div>
      </header>

      {p.facts && (
        <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
          {p.facts.map((f) => (
            <div key={f.label} className="rounded-md border-2 border-line bg-paper-raised px-4 py-3 shadow-sm">
              <dt className="font-mono text-[0.68rem] uppercase tracking-[0.14em] text-forest">{f.label}</dt>
              <dd className="mt-1 text-sm font-medium leading-snug text-ink sm:text-base">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <section className={panel} aria-labelledby="hof-story">
        <h2 id="hof-story" className={head}>{t("hof.about")}</h2>
        <p className="max-w-3xl p-4 text-base leading-relaxed text-ink-muted sm:p-6 sm:text-lg">{p.bio}</p>
      </section>

      <section className={panel} aria-labelledby="hof-contrib">
        <h2 id="hof-contrib" className={head}>{t("hof.contrib")}</h2>
        <ul className="flex max-w-3xl list-disc flex-col gap-2 p-4 pl-9 leading-relaxed text-ink-muted sm:p-6 sm:pl-11">
          {p.contributions.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>

      {p.timeline && (
        <section className={panel} aria-labelledby="hof-timeline">
          <h2 id="hof-timeline" className={head}>{t("hof.timeline")}</h2>
          <ol className="p-4 sm:p-6">
            {p.timeline.map((e, n) => (
              <li key={e.when} className="grid grid-cols-[1.25rem_1fr] gap-x-3 sm:grid-cols-[7.5rem_1.25rem_1fr] sm:gap-x-4">
                <p className="col-start-2 font-mono text-xs uppercase tracking-[0.12em] tabular-nums text-forest sm:col-start-1 sm:row-start-1 sm:pt-0.5 sm:text-right sm:text-sm">{e.when}</p>
                <div className="col-start-1 row-span-2 row-start-1 flex flex-col items-center sm:col-start-2 sm:row-span-1" aria-hidden="true">
                  <span className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[#7a5a2c] bg-[linear-gradient(160deg,#d9b877,#a07a40)]" />
                  {n < p.timeline!.length - 1 && <span className="w-0.5 flex-1 bg-line-strong" />}
                </div>
                <p className="col-start-2 pb-5 leading-relaxed text-ink-muted sm:col-start-3 sm:row-start-1">{e.text}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {p.places && (
        <section className={panel} aria-labelledby="hof-places">
          <h2 id="hof-places" className={head}>{t("hof.places")}</h2>
          <div className="p-4 sm:p-6">
            <PersonMap places={p.places} allLabel={t("hof.places.all")} label={t("hof.places")} />
          </div>
        </section>
      )}

      {p.note && (
        <section className={panel} aria-labelledby="hof-record">
          <h2 id="hof-record" className={head}>{t("hof.record")}</h2>
          <p className="max-w-3xl p-4 leading-relaxed text-ink-muted sm:p-6">{p.note}</p>
        </section>
      )}

      {images.length > 1 && (
        <section className={panel} aria-labelledby="hof-pictures">
          <h2 id="hof-pictures" className={head}>{t("hof.pictures")}</h2>
          <div className="grid gap-5 p-4 sm:grid-cols-2 sm:p-6">
            {images.slice(1).map((img) => (
              <Figure key={img.src} img={img} />
            ))}
          </div>
        </section>
      )}

      <p className="mt-6 text-sm text-ink-faint">
        {t("hof.sources")}{" "}
        {p.sources.map((s, n) => (
          <span key={s.url}>
            {n > 0 && ", "}
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-matcha underline hover:text-forest">
              {s.label}
            </a>
          </span>
        ))}
      </p>

      <nav aria-label={t("c.menu.hof.label")} className="mt-8 grid gap-3 sm:grid-cols-3">
        {prev ? (
          <Link href={`/hall-of-fame/${prev.slug}`} className="rounded-md border border-line bg-paper-raised px-4 py-3 transition-colors hover:border-matcha">
            <span className="block font-mono text-[0.68rem] uppercase tracking-[0.14em] text-ink-faint"><span aria-hidden="true">← </span>{t("hof.prev")}</span>
            <span className="mt-0.5 block font-medium text-ink">{prev.name}</span>
          </Link>
        ) : (
          <span className="hidden sm:block" />
        )}
        <Link href="/hall-of-fame" className="flex items-center justify-center rounded-md border border-matcha bg-matcha-soft px-4 py-3 text-center font-medium text-forest transition-colors hover:bg-paper-raised">
          {t("hof.back")}
        </Link>
        {next ? (
          <Link href={`/hall-of-fame/${next.slug}`} className="rounded-md border border-line bg-paper-raised px-4 py-3 text-right transition-colors hover:border-matcha">
            <span className="block font-mono text-[0.68rem] uppercase tracking-[0.14em] text-ink-faint">{t("hof.next")}<span aria-hidden="true"> →</span></span>
            <span className="mt-0.5 block font-medium text-ink">{next.name}</span>
          </Link>
        ) : (
          <span className="hidden sm:block" />
        )}
      </nav>
    </main>
  );
}
