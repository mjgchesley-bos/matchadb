import Link from "@/i18n/Link";
import type { Person } from "@/lib/matcha-people";
import type { HofImage } from "@/lib/matcha-people-images";

// The trophy-room pieces of the Matcha Hall of Fame: banners hung from a beam ("in the rafters"), and an arched niche on a
// bronze plinth for each person. All of it is drawn here; the only pictures are the public-domain / freely licensed ones
// already credited in matcha-people-images.ts. Bronze is used in this room only, on top of the site's cream and green.

const BRONZE = "bg-[linear-gradient(160deg,#c9a56a_0%,#a07a40_38%,#7a5a2c_70%,#a88449_100%)]";
const BEAM = "bg-[linear-gradient(180deg,#6b4a2a_0%,#4d3319_55%,#3a2611_100%)]";

// A bronze bust for anyone we have no free picture of.
export function Bust({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 150" role="img" aria-label="Bronze bust" className={className}>
      <defs>
        <linearGradient id="hof-bronze" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d9b877" />
          <stop offset="0.45" stopColor="#a47c41" />
          <stop offset="1" stopColor="#6b4d24" />
        </linearGradient>
      </defs>
      <ellipse cx="60" cy="50" rx="22" ry="27" fill="url(#hof-bronze)" />
      <path d="M50 72h20v12c0 4 4 7 10 9 14 4 24 12 26 30v9H14v-9c2-18 12-26 26-30 6-2 10-5 10-9z" fill="url(#hof-bronze)" />
      <rect x="20" y="132" width="80" height="8" rx="1.5" fill="#5c4120" />
      <rect x="12" y="140" width="96" height="10" rx="1.5" fill="#4a3318" />
      <path d="M46 36c4-10 20-12 28-4" fill="none" stroke="#f1dba6" strokeOpacity="0.45" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// The arched niche: a portrait if we have one, otherwise the bust.
export function Niche({ img, className = "" }: { img?: HofImage; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-t-full border-[5px] border-[#8a6a3b] bg-[#2b2417] shadow-[inset_0_0_18px_rgba(0,0,0,0.55)] ${className}`}>
      {img ? (
        // eslint-disable-next-line @next/next/no-img-element -- fixed, pre-sized files in /public
        <img src={img.src} width={img.w} height={img.h} alt={img.alt} loading="lazy" className="h-full w-full object-cover object-top" />
      ) : (
        <div className="flex h-full w-full items-end justify-center bg-[radial-gradient(circle_at_50%_35%,#4a3e27_0%,#2b2417_70%)] px-[14%] pt-[18%]">
          <Bust className="h-auto w-full" />
        </div>
      )}
    </div>
  );
}

// The nameplate fixed under a niche.
export function Nameplate({ p, big = false }: { p: Person; big?: boolean }) {
  return (
    <div className={`${BRONZE} rounded-sm border border-[#5c4120] px-3 text-center text-[#fff8e6] shadow-md [text-shadow:0_1px_0_rgba(60,40,10,0.7)] ${big ? "py-3.5" : "py-2.5"}`}>
      <p className={`font-display font-semibold leading-tight text-balance ${big ? "text-xl sm:text-2xl" : "text-base sm:text-lg"}`}>{p.name}</p>
      {p.native && <p className="mt-0.5 text-sm text-[#fff3d6]">{p.native}</p>}
      <p className="mt-1 font-mono text-[0.68rem] uppercase tracking-[0.14em] tabular-nums text-[#fff3d6]">{p.years}</p>
    </div>
  );
}

// One compact place in the gallery. The whole piece opens the person's own page.
export function PersonPlinth({ p, img, read }: { p: Person; img?: HofImage; read: string }) {
  const credit = img && img.credit !== "Public domain" ? img : null;
  return (
    <article id={p.slug} className="flex scroll-mt-24 flex-col">
      <Link href={`/hall-of-fame/${p.slug}`} className="group block rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-matcha">
        <Niche img={img} className="mx-auto aspect-[4/5] w-[82%] transition-transform duration-200 group-hover:-translate-y-1 motion-reduce:transition-none" />
        <Nameplate p={p} />
        <p className="mt-2.5 text-sm leading-snug text-ink-muted">{p.title}</p>
        <p className="mt-1.5 text-sm font-medium text-matcha group-hover:text-forest">
          {read} <span aria-hidden="true">→</span>
        </p>
      </Link>
      {credit && (
        <p className="mt-1 text-[0.68rem] leading-snug text-ink-faint">
          Photo:{" "}
          <a href={credit.page} target="_blank" rel="noopener noreferrer" className="underline hover:text-ink-muted">
            {credit.credit}
          </a>
        </p>
      )}
    </article>
  );
}

// Banners hung from the roof beam, one per person, like retired numbers in an arena.
export function Rafters({ people, label }: { people: Person[]; label: string }) {
  return (
    <nav aria-label={label} className="overflow-hidden rounded-sm border border-line bg-[linear-gradient(180deg,#efe7d2_0%,#f6f1e4_100%)]">
      <ul className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6">
        {people.map((p) => (
          <li key={p.slug} className="pb-5">
            {/* each cell carries its own length of beam, so the beam runs unbroken along every row */}
            <div className={`${BEAM} h-3.5 border-b border-[#2a1b0b] shadow-[0_3px_6px_rgba(40,25,10,0.35)]`} aria-hidden="true" />
            <Link href={`/hall-of-fame/${p.slug}`} className="group mx-auto block w-[78%] max-w-[9rem] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-matcha">
              <span className="mx-auto flex h-4 w-[70%] justify-between" aria-hidden="true">
                <span className="w-px bg-[#6b5a3a]" />
                <span className="w-px bg-[#6b5a3a]" />
              </span>
              <span className="block origin-top bg-[linear-gradient(180deg,#356c25_0%,#2b5a20_100%)] px-1.5 pb-6 pt-2.5 text-center text-[#fdf8ea] shadow-md transition-transform duration-300 [clip-path:polygon(0_0,100%_0,100%_84%,50%_100%,0_84%)] group-hover:rotate-2 motion-reduce:transition-none">
                <span className="mx-auto mb-1.5 block h-px w-3/4 bg-[#c9a56a]" aria-hidden="true" />
                <span className="block font-display text-sm font-semibold leading-tight text-balance sm:text-base">{p.banner}</span>
                <span className="mt-1 block font-mono text-[0.6rem] tabular-nums tracking-wide text-[#e4eed3] sm:text-[0.68rem]">{p.bannerYears ?? p.years}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// A picture with its caption and credit; every image is public domain or freely licensed.
export function Figure({ img, className = "" }: { img: HofImage; className?: string }) {
  return (
    <figure className={className}>
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed, pre-sized files in /public */}
      <img src={img.src} width={img.w} height={img.h} alt={img.alt} loading="lazy" className="h-auto w-full rounded-sm border border-line bg-paper" />
      <figcaption className="mt-1.5 text-xs leading-snug text-ink-faint">
        {img.caption}.{" "}
        <a href={img.page} target="_blank" rel="noopener noreferrer" className="underline hover:text-ink-muted">
          {img.credit}
        </a>
      </figcaption>
    </figure>
  );
}
