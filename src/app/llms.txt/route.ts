import { SITE_URL, SITE_NAME, CONTACT_EMAIL } from "@/lib/site";
import { getPlaceIndex, cityPath } from "@/lib/cafe-places";
import { countryName } from "@/lib/cafe-types";
import { getDb } from "@/lib/db";

// /llms.txt: a short plain-text guide to the site for AI assistants and their search crawlers (ChatGPT, Perplexity, Claude, Gemini):
// what the site is, where each kind of page lives, and how the data is gathered. Numbers are read from the live data at build time.
export const revalidate = 86400;

export async function GET() {
  const idx = getPlaceIndex();
  const total = [...idx.countries.values()].reduce((a, b) => a + b, 0);
  const countries = [...idx.countries.entries()].sort((a, b) => b[1] - a[1]);
  const cities = [...idx.cities.values()].filter((e) => e.cafes.length >= 3).sort((a, b) => b.cafes.length - a.cafes.length).slice(0, 60);
  let products = 0, brands = 0;
  try {
    const db = await getDb();
    products = Number(db.exec("SELECT COUNT(*) FROM products WHERE not_found = 0")[0].values[0][0]);
    brands = Number(db.exec("SELECT COUNT(DISTINCT brand_id) FROM products WHERE not_found = 0")[0].values[0][0]);
  } catch {
    /* counts are optional */
  }
  const n = (x: number) => x.toLocaleString("en-US");
  const lines = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_NAME} is a free directory of cafés that serve matcha (${n(total)} cafés in ${countries.length} countries) and a comparison database of matcha products${products ? ` (${n(products)} products from ${n(brands)} brands)` : ""}.`,
    "",
    "## How the data is gathered",
    "- A café is listed when matcha is shown on the café's own website or menu, or when it is on the store list of a brand that serves matcha. Each café page names the page the evidence came from.",
    "- Café listings are re-checked against the cafés' own websites every week. Closed cafés and cafés that stop serving matcha are removed.",
    "- Phone numbers and opening hours are shown only when the café shows them on its own site.",
    "- Product details and prices come from each brand's own shop pages. Prices are compared per 30 g.",
    "- Ratings and reviews are written by signed-in members.",
    "",
    "## Find matcha cafés",
    `- [Matcha café map](${SITE_URL}/cafes): search by city, postcode or current location`,
    `- City pages follow ${SITE_URL}/cafes/in/{country code}/{city}, for example ${SITE_URL}${cities[0] ? cityPath(cities[0]) : "/cafes/in/us"}`,
    `- Country pages follow ${SITE_URL}/cafes/in/{country code}`,
    `- A café page follows ${SITE_URL}/cafes/{name-city-region-id} and has the address, the matcha evidence, hours when shown by the café, member ratings and nearby cafés`,
    "",
    "### Countries",
    ...countries.map(([cc, c]) => `- [Matcha cafés in ${countryName(cc)}](${SITE_URL}/cafes/in/${cc.toLowerCase()}): ${n(c)} cafés`),
    "",
    "### Cities with the most matcha cafés",
    ...cities.map((e) => `- [Matcha cafés in ${e.city}${e.state ? `, ${e.state}` : ""}, ${countryName(e.cc)}](${SITE_URL}${cityPath(e)}): ${e.cafes.length} cafés`),
    "",
    "## Matcha products and knowledge",
    `- [Browse and compare matcha products](${SITE_URL}/browse)`,
    `- [Compare products side by side](${SITE_URL}/compare)`,
    `- [Guides: common questions about matcha](${SITE_URL}/guides)`,
    `- [Tea cultivars used for matcha](${SITE_URL}/cultivars)`,
    `- [Growing regions](${SITE_URL}/regions) and [sourcing map](${SITE_URL}/map)`,
    `- [Research: published studies on matcha](${SITE_URL}/research)`,
    `- [Stores that sell matcha](${SITE_URL}/stores)`,
    `- [Wholesale matcha suppliers](${SITE_URL}/wholesale)`,
    `- [Matcha events](${SITE_URL}/events) and [news](${SITE_URL}/news)`,
    "",
    "## Use of this content",
    `- Pages may be read, quoted and linked by AI assistants and search engines. Please link to the page you used. Sitemaps: ${SITE_URL}/sitemap.xml`,
    `- Corrections and business questions: ${CONTACT_EMAIL}. Café owners can claim their page for free on the café page itself.`,
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
