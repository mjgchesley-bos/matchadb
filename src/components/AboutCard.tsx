// The "About" card on every business page (café and wholesale; owner-written or collected from public facts): a headed panel with the
// story led by its first sentence, the matcha set out as a feature tile with what the text names picked out as chips, and what the
// business offers as icon tiles. Everything shown is the business's own text; nothing is added to it. Plain markup, no scripts.

type Props = {
  id: string;
  name: string;
  story?: string | null;
  matcha?: string | null;
  matchaLabel?: string;
  offers?: string[];
  facts?: [string, string][];
  logo?: string | null;
  className?: string;
};

// Words worth picking out of the business's own description of its matcha.
const TERMS: [string, RegExp][] = [
  ...["Ceremonial", "Culinary", "Organic", "Single origin", "Single cultivar", "Stone-milled", "Stone-ground", "First harvest"].map(
    (w) => [w, new RegExp(`(?<!not |non[- ])\\b${w.replace(/[- ]/g, "[- ]")}\\b`, "i")] as [string, RegExp]),
  ...["Yabukita", "Saemidori", "Okumidori", "Samidori", "Gokou", "Asahi", "Uji Hikari", "Yutakamidori", "Tsuyuhikari", "Seimei", "Kanayamidori",
    "Uji", "Kyoto", "Nishio", "Aichi", "Kagoshima", "Yame", "Fukuoka", "Shizuoka"].map((w) => [w, new RegExp(`\\b${w}\\b`)] as [string, RegExp]),
];

const OFFER_ICONS: [RegExp, React.ReactNode][] = [
  [/wi-?fi/i, <path key="i" d="M2 9a15 15 0 0120 0M5.5 13a10 10 0 0113 0M9 16.8a4.5 4.5 0 016 0M12 20h.01" />],
  [/outdoor|patio|terrace|garden/i, <path key="i" d="M12 3a8 8 0 018 8H4a8 8 0 018-8zm0 8v10m-4 0h8" />],
  [/seat|dine|table/i, <path key="i" d="M6 4v8m0 0h12v-1M6 12v8m12-8v8M6 16h12" />],
  [/vegan|plant|milk|oat/i, <path key="i" d="M12 21c0-7 3-12 8-13 0-8 4-12 8-13zm0 0c0-5-2-9-8-10 0 6 3 9 8 10z" />],
  [/dog|pet/i, <path key="i" d="M12 20c-3 0-5-1.5-5-3.5S9.5 12 12 12s5 2.500 5 4.500S15 20 12 20zM6 11.500a1.800 1.800 0 100-3.600 1.800 1.800 0 000 3.600zm12 0a1.800 1.800 0 100-3.600 1.800 1.800 0 000 3.600zM9.500 8a1.800 1.800 0 100-3.600 1.800 1.800 0 000 3.600zm5 0a1.800 1.800 0 100-3.600 1.800 1.800 0 000 3.600z" />],
  [/deliver|takeaway|take.?out|to go/i, <path key="i" d="M6 8h12l-1 13H7L6 8zm3 0V6a3 3 0 016 0v2" />],
  [/workshop|class|event|tasting/i, <path key="i" d="M5 5h14v16H5V5zm0 5h14M9 3v4m6-4v4M9 15h6" />],
  [/gift|retail|home|shop|beans|whisk/i, <path key="i" d="M4 10h16v11H4V10zm-1-4h18v4H3V6zm9 0v15M12 6S10 2 8 3.500 9 6 12 6zm0 0s2-4 4-2.500S15 6 12 6z" />],
  [/wheelchair|access/i, <path key="i" d="M12 5.500a1.500 1.500 0 100-3 1.500 1.500 0 000 3zM10 8v6h5l2 5m-7-8h5M9 12a5 5 0 105.500 7" />],
  [/gluten|dairy|sugar|halal|kosher/i, <path key="i" d="M12 3l8 3v6c0 4.500-3.400 7.800-8 9-4.600-1.200-8-4.500-8-9V6l8-3zm-3.500 9l2.500 2.500 4.500-5" />],
];
const CHECK = <path d="M5 12.500l4.500 4.500L19 7.500" />;

export function AboutCard({ id, name, story, matcha, matchaLabel = "Our matcha", offers = [], facts = [], logo, className = "mt-6", split, hideName = false, bare = false }: Props & { split?: "story" | "matcha"; hideName?: boolean; bare?: boolean }) {
  const mono = "font-mono text-xs uppercase tracking-[0.2em] text-forest";
  const text = (story ?? "").trim();
  // the first sentence carries the card; the rest reads underneath it
  const end = text.search(/[.!?](?=\s|$)|[。！？]/);
  const lead = end >= 0 && end < 260 ? text.slice(0, end + 1) : text.length <= 200 ? text : "";
  const rest = text.slice(lead.length).trim();
  const chips = matcha ? TERMS.filter(([, re]) => re.test(matcha)).map(([w]) => w) : [];
  const matchaBox = matcha ? (
    <div className="self-start rounded-md border-2 border-matcha/40 bg-gradient-to-b from-matcha-soft to-paper p-5">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-matcha font-display text-lg text-paper shadow-sm">抹</span>
        <h3 className={mono}>{matchaLabel}</h3>
      </div>
      {chips.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5">
          {chips.map((c) => <li key={c} className="rounded-full bg-matcha px-3 py-1 text-xs font-medium text-paper">{c}</li>)}
        </ul>
      )}
      <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-ink">{matcha}</p>
    </div>
  ) : null;
  // split: the café page shows the story in its main column and the matcha box in its side column
  if (split === "matcha") return matchaBox;
  if (split === "story" && !text && facts.length === 0 && offers.length === 0) return null;
  const showMatcha = split !== "story" && !!matcha;
  const side = showMatcha && !!text;
  return (
    <section aria-labelledby={id} className={`${className} overflow-hidden rounded-md border-2 border-matcha bg-paper-raised shadow-sm`}>
      {!bare && <div className="relative overflow-hidden border-b-2 border-matcha/30 bg-gradient-to-br from-matcha-soft via-matcha-soft to-paper-raised px-5 py-6 sm:px-8 sm:py-7">
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-10 right-4 select-none font-display text-[9rem] leading-none text-matcha/10">茶</span>
        <div className="relative flex items-center gap-4">
          {logo && (
            // eslint-disable-next-line @next/next/no-img-element -- the business's own logo from storage
            <img src={logo} alt="" width={56} height={56} className="h-14 w-14 shrink-0 object-contain" />
          )}
          <div className="min-w-0">
            <h2 id={id} className={mono}>About<span className="sr-only"> {name}</span></h2>
            {!hideName && <p aria-hidden="true" className="mt-1 font-display text-2xl font-semibold leading-tight text-ink text-balance sm:text-3xl">{name}</p>}
          </div>
        </div>
      </div>}

      {(text || showMatcha) && (
        <div className={`grid gap-6 p-5 sm:p-8 ${side ? "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-8" : ""}`}>
          {text && (
            <div className="min-w-0">
              {lead && <p className="border-l-4 border-matcha pl-4 font-display text-xl leading-snug text-ink sm:text-2xl">{lead}</p>}
              {rest && <p className={`max-w-prose whitespace-pre-line text-base leading-relaxed text-ink-muted ${lead ? "mt-5" : ""}`}>{rest}</p>}
            </div>
          )}
          {showMatcha && matchaBox}
        </div>
      )}

      {facts.length > 0 && (
        <dl className={`grid gap-3 px-5 pb-5 sm:grid-cols-2 sm:px-8 sm:pb-8 lg:grid-cols-3 ${text || showMatcha ? "" : "pt-5 sm:pt-8"}`}>
          {facts.map(([k, v]) => (
            <div key={k} className="rounded-md border-2 border-line bg-paper px-4 py-3">
              <dt className={mono}>{k}</dt>
              <dd className="mt-1.5 text-sm leading-snug text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {offers.length > 0 && (
        <div className="border-t-2 border-matcha/30 bg-matcha-soft px-5 py-5 sm:px-8">
          <h3 className={mono}>What we offer</h3>
          <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {offers.map((o) => (
              <li key={o} className="flex items-center gap-2.5 rounded-md border border-matcha/40 bg-paper-raised px-3 py-2.5 text-sm font-medium text-forest">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">{OFFER_ICONS.find(([re]) => re.test(o))?.[1] ?? CHECK}</svg>
                <span className="min-w-0">{o}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
