import Link from "@/i18n/Link";
import { PageHero } from "@/components/PageUI";
import { MIN_CAFES_FOR_CITY_PAGE, cityPath } from "@/lib/cafe-places";
import { cafeSlug, countryName, formatPlace } from "@/lib/cafe-types";
import { matchaItem } from "@/lib/cafe-snippet";
import { CONTACT_EMAIL } from "@/lib/site";
import type { GoneCafe } from "@/lib/cafe-gone";
import type { Locale } from "@/i18n/config";

// Shown at the address of a café that has left the map (see lib/cafe-gone.ts): why, in one line, and where to get matcha in the same town.
export function CafeGone({ gone, lang }: { gone: GoneCafe; lang: Locale }) {
  const { hub, cafes } = gone;
  const place = hub ? `${hub.city}, ${hub.cc === "US" ? hub.state : countryName(hub.cc, lang)}` : null;
  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-10">
      <PageHero
        eyebrow="No longer on the matcha map"
        title={gone.name ?? "This café is no longer listed"}
        lede={<>{gone.why}{hub ? (hub.cafes.length === 1 ? ` One café in ${hub.city} is on the map.` : ` Here are matcha cafés in ${hub.city} that are on the map.`) : " You can still find matcha cafés near you on the map."}</>}
      >
        <p className="mt-5 flex flex-wrap gap-3 text-sm">
          {hub && hub.cafes.length >= MIN_CAFES_FOR_CITY_PAGE && <Link href={cityPath(hub)} className="rounded-full bg-matcha px-5 py-2 font-medium text-paper hover:bg-forest">All {hub.cafes.length} matcha cafés in {hub.city}</Link>}
          <Link href="/matcha-map" className={`rounded-full px-5 py-2 font-medium ${hub && hub.cafes.length >= MIN_CAFES_FOR_CITY_PAGE ? "border-2 border-matcha text-matcha hover:bg-matcha-soft" : "bg-matcha text-paper hover:bg-forest"}`}>Open the matcha map</Link>
          {!hub && <Link href="/cafes/in" className="rounded-full border-2 border-matcha px-5 py-2 font-medium text-matcha hover:bg-matcha-soft">Browse cafés by country</Link>}
        </p>
      </PageHero>

      {hub && cafes.length > 0 && (
        <section className="mt-6 rounded-md border-2 border-line bg-paper-raised p-5 shadow-sm sm:p-6" aria-labelledby="gone-near">
          <h2 id="gone-near" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Matcha in {place}</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {cafes.map((c) => {
              const it = matchaItem(c);
              return (
                <li key={c.id} className="rounded-sm border-2 border-line bg-paper p-4 hover:border-matcha hover:bg-matcha-soft">
                  <Link href={`/cafes/${cafeSlug(c)}`} className="font-medium text-ink hover:text-matcha">{c.name}</Link>
                  <span className="block text-sm text-ink-faint">{formatPlace(c, lang)}</span>
                  {it && <span className="mt-1 block text-sm text-ink-muted">{it.name}, {it.price}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="mt-6 rounded-sm border border-line bg-paper-raised px-5 py-4 text-sm text-ink-muted">
        Does this place serve matcha drinks today?{" "}
        <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`MatchaDB café correction: ${gone.name ?? gone.id}`)}`} className="text-matcha underline hover:text-forest">Tell us</a>{" "}
        and we will look at its menu again.
      </p>
    </main>
  );
}
