// A small drawn picture for a menu line on a café page, picked from the drink's own name: a tea bowl and whisk, a latte cup,
// a tall iced glass, or a glass with a foam top. Our own line art in the site's green, so a page with no photos still has
// something to look at. Decorative only: the words beside it carry the information.
type Kind = "bowl" | "latte" | "iced" | "cloud";

export function drinkKind(name: string): Kind {
  const n = name.toLowerCase();
  if (/cloud|foam|float|cream top|einsp/.test(n)) return "cloud";
  if (/tonic|soda|refresher|lemonade|spritz|iced|ice |cold|frapp|smoothie|ade\b|sparkling/.test(n)) return "iced";
  if (/latte|cappuccino|milk|au lait|flat white|mocha|oat/.test(n)) return "latte";
  return "bowl";
}

export function DrinkIcon({ name }: { name: string }) {
  const kind = drinkKind(name);
  return (
    <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-matcha-soft text-forest">
      <svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {kind === "bowl" && (
          <>
            <path d="M5 15h18a9 9 0 0 1-18 0Z" fill="var(--color-matcha)" fillOpacity="0.35" />
            <path d="M10 26h8" />
            {/* the whisk */}
            <path d="M25 4l-3 9" />
            <path d="M20.500 12.500l3.500 1.200M21 11l3.500 1.200" />
          </>
        )}
        {kind === "latte" && (
          <>
            <path d="M6 12h17v5a8.500 8.500 0 0 1-17 0Z" fill="var(--color-matcha)" fillOpacity="0.35" />
            <path d="M23 13.500h2.500a3 3 0 0 1 0 6H22" />
            <path d="M5 27h19" />
            <path d="M11 8c0-1.500 1.500-1.500 1.500-3M16 8c0-1.500 1.500-1.500 1.500-3" />
          </>
        )}
        {kind === "iced" && (
          <>
            <path d="M9 7h14l-2 20H11Z" />
            <path d="M10 14h12l-1.300 13H11.300Z" fill="var(--color-matcha)" fillOpacity="0.35" stroke="none" />
            <rect x="12.500" y="16" width="4" height="4" rx="0.8" />
            <rect x="16.500" y="20.500" width="3.500" height="3.500" rx="0.8" />
            <path d="M18 3l-2 11" />
          </>
        )}
        {kind === "cloud" && (
          <>
            <path d="M9 12h14l-2 15H11Z" />
            <path d="M9.800 18h12.400l-1.200 9H11Z" fill="var(--color-matcha)" fillOpacity="0.35" stroke="none" />
            <path d="M8 12a3 3 0 0 1 3-4 4 4 0 0 1 7.500-1A3.500 3.500 0 0 1 24 12Z" fill="var(--color-paper-raised)" />
          </>
        )}
      </svg>
    </span>
  );
}
