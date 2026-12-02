import Link from "@/i18n/Link";
import { JsonLd } from "@/components/JsonLd";
import { getPlaceIndex, cityPath } from "@/lib/cafe-places";
import { countryName } from "@/lib/cafe-types";
import { SUPPLIERS } from "@/lib/suppliers";

// Home page, English: who we are in plain words (with FAQ structured data), and links into the city and country pages.
// Search engines and AI assistants had no clear statement of what "MatchaDB" is; city pages are what rank for "matcha near me".
// Every number is read from the live data. Server-rendered.
export function AboutMatchaDB() {
  const idx = getPlaceIndex();
  const total = [...idx.countries.values()].reduce((a, b) => a + b, 0);
  const countries = [...idx.countries.entries()].sort((a, b) => b[1] - a[1]);
  const cities = [...idx.cities.values()].filter((e) => e.cafes.length >= 3).sort((a, b) => b.cafes.length - a.cafes.length).slice(0, 36);
  const n = (x: number) => x.toLocaleString("en-US");
  const faq: [string, string][] = [
    ["What is MatchaDB?", `MatchaDB is a free online directory of cafés that serve matcha and a comparison database of matcha products. It lists ${n(total)} cafés in ${countries.length} countries, along with matcha brands, products and ${SUPPLIERS.length} wholesale suppliers.`],
    ["How does MatchaDB decide which cafés to list?", "A café is listed when matcha is shown on the café's own website or menu, or when it is on the store list of a brand that serves matcha. Each café page shows where that evidence came from. Listings are re-checked against the cafés' own websites every week."],
    ["Is MatchaDB free, and can a café pay to rank higher?", "MatchaDB is free to use. A café or supplier can claim and edit its own page at no cost. Nobody can pay for a listing or for a better position."],
    ["How do I find matcha near me?", "Open the matcha map and search a city or postcode, or allow your location. You can also browse by country and city from the links on this page."],
  ];
  return (
    <section className="border-t border-line bg-paper-raised" aria-labelledby="about-h">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }} />
      <div className="mx-auto max-w-6xl px-6 py-12">
        <p className="font-mono text-[0.65rem] uppercase tracking-[0.2em] text-forest">About</p>
        <h2 id="about-h" className="mt-1 font-display text-2xl font-semibold text-ink">What is MatchaDB?</h2>
        <dl className="mt-5 grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-2">
          {faq.map(([q, a], i) => (
            <div key={q}>
              <dt className={i === 0 ? "sr-only" : "font-medium text-ink"}>{q}</dt>
              <dd className={i === 0 ? "text-base leading-relaxed text-ink" : "mt-1 text-sm leading-relaxed text-ink-muted"}>{a}</dd>
            </div>
          ))}
        </dl>
        <h2 className="mt-10 font-display text-xl font-semibold text-ink">Matcha cafés by city</h2>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {cities.map((e) => (
            <li key={cityPath(e)}>
              <Link href={cityPath(e)} className="text-matcha underline-offset-4 hover:underline">
                {e.city}
              </Link>{" "}
              <span className="text-ink-faint">{e.cafes.length}</span>
            </li>
          ))}
        </ul>
        <h2 className="mt-8 font-display text-xl font-semibold text-ink">By country</h2>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {countries.map(([cc, c]) => (
            <li key={cc}>
              <Link href={`/cafes/in/${cc.toLowerCase()}`} className="text-matcha underline-offset-4 hover:underline">
                {countryName(cc)}
              </Link>{" "}
              <span className="text-ink-faint">{n(c)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
