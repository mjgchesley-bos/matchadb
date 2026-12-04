import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { Figure, PersonPlinth, Rafters } from "@/components/HallOfFame";
import { ERAS, PEOPLE, type Era } from "@/lib/matcha-people";
import { PERSON_IMAGES, SECTION_IMAGES } from "@/lib/matcha-people-images";
import { SITE_URL } from "@/lib/site";
import { langOf } from "@/i18n/params";
import { isLocale, type Locale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { pageAlternates } from "@/i18n/seo";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang: raw } = await params;
  const lang: Locale = isLocale(raw) ? raw : "en";
  const t = getT(lang);
  const alternates = pageAlternates(lang, "/hall-of-fame");
  const title = t("hof.title");
  const description = t("hof.desc");
  return { title, description, alternates, openGraph: { title, description, url: alternates.canonical } };
}

// The hall itself: banners in the rafters, then a compact niche for each person by era. The full story of each person
// lives on its own page (/hall-of-fame/<slug>).
export default async function HallOfFamePage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = await langOf(params);
  const t = getT(lang);
  const eraLabel = (e: Era) => t(`hof.era.${e}` as "hof.era.china");
  const eraNote = (e: Era) => t(`hof.era.${e}.note` as "hof.era.china.note");
  const archive = Object.values(SECTION_IMAGES);
  return (
    <main className="flex-1 max-w-5xl mx-auto w-full px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Matcha Hall of Fame",
          url: `${SITE_URL}/hall-of-fame`,
          description: t("hof.desc"),
          mainEntity: {
            "@type": "ItemList",
            itemListElement: PEOPLE.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.name, url: `${SITE_URL}/hall-of-fame/${p.slug}` })),
          },
        }}
      />
      <header className="rounded-md border-2 border-matcha bg-gradient-to-br from-matcha-soft to-paper-raised p-5 text-center shadow-sm sm:p-8">
        <p className="font-mono text-xs tracking-[0.3em] uppercase text-forest mb-2">{t("hof.eyebrow")}</p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold text-ink leading-tight text-balance">{t("hof.h1")}</h1>
        <p className="mx-auto mt-3 max-w-2xl text-base text-ink-muted leading-relaxed sm:text-lg">{t("hof.lead")}</p>
      </header>

      <section className="mt-6 rounded-md border-2 border-line bg-paper-raised p-4 shadow-sm sm:p-6" aria-labelledby="hof-rafters">
        <h2 id="hof-rafters" className="font-mono text-xs tracking-[0.2em] uppercase text-forest">{t("hof.rafters")}</h2>
        <p className="mt-1 mb-4 text-sm text-ink-muted">{t("hof.rafters.note")}</p>
        <Rafters people={PEOPLE} label={t("hof.rafters")} />
      </section>

      {ERAS.map((e) => {
        const list = PEOPLE.filter((p) => p.era === e);
        return (
          <section key={e} className="mt-6 overflow-hidden rounded-md border-2 border-line bg-paper-raised shadow-sm" aria-labelledby={`era-${e}`}>
            <div className="border-b border-line bg-matcha-soft px-4 py-3 sm:px-6">
              <h2 id={`era-${e}`} className="font-display text-xl font-semibold text-ink sm:text-2xl">{eraLabel(e)}</h2>
              <p className="mt-0.5 text-sm text-ink-muted">{eraNote(e)}</p>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-8 p-4 sm:grid-cols-3 sm:gap-x-6 sm:p-6 lg:grid-cols-4">
              {list.map((p) => (
                <PersonPlinth key={p.slug} p={p} img={(PERSON_IMAGES[p.slug] ?? [])[0]} read={t("hof.read")} />
              ))}
            </div>
          </section>
        );
      })}

      {archive.length > 0 && (
        <section className="mt-6 rounded-md border-2 border-line bg-paper-raised p-4 shadow-sm sm:p-6" aria-labelledby="hof-archive">
          <h2 id="hof-archive" className="font-mono text-xs tracking-[0.2em] uppercase text-forest">{t("hof.archive")}</h2>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            {archive.map((img) => (
              <Figure key={img.src} img={img} />
            ))}
          </div>
        </section>
      )}

      <p className="mt-8 text-sm text-ink-faint leading-relaxed">{t("hof.how")}</p>
      <p className="mt-2 text-sm text-ink-muted leading-relaxed">{t("hof.outro")}</p>
    </main>
  );
}
