// The pictures on the three home page cards (owner's brief, 2026-12-02): a map with a pin, an "A vs B" comparison, and a large bag
// of matcha arriving at a café. Drawn here in the site's own cream and green so there are no third-party images. Decorative only.
const M = "var(--color-matcha)";
const F = "var(--color-forest)";
const S = "var(--color-matcha-soft)";
const P = "var(--color-paper)";
const R = "var(--color-paper-raised)";
const L = "var(--color-line-strong)";
const G = "var(--color-gold)";

const frame = "block h-auto w-full";

function MapArt() {
  return (
    <svg viewBox="0 0 320 150" className={frame} aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <rect width="320" height="150" fill={S} />
      {/* a park and a river */}
      <rect x="18" y="14" width="74" height="46" rx="6" fill={M} opacity="0.18" />
      <path d="M-10 128 C 60 96, 120 150, 190 118 S 290 96, 340 112 L 340 160 L -10 160 Z" fill={M} opacity="0.14" />
      {/* streets */}
      <g stroke={R} strokeWidth="9" strokeLinecap="round" fill="none">
        <path d="M-10 74 L 330 52" />
        <path d="M110 -10 L 128 160" />
        <path d="M214 -10 L 236 160" />
        <path d="M-10 26 L 110 20" />
        <path d="M122 104 L 330 96" />
      </g>
      <g stroke={R} strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.8">
        <path d="M60 -10 L 70 76" />
        <path d="M168 60 L 176 160" />
        <path d="M280 -10 L 290 100" />
        <path d="M-10 108 L 118 98" />
      </g>
      {/* other cafés */}
      <g fill={M} opacity="0.55">
        <circle cx="64" cy="94" r="5" />
        <circle cx="262" cy="34" r="5" />
        <circle cx="286" cy="124" r="5" />
        <circle cx="150" cy="30" r="5" />
      </g>
      {/* the pin */}
      <ellipse cx="172" cy="100" rx="13" ry="4" fill={F} opacity="0.25" />
      <path d="M172 98 C 152 72, 146 62, 146 50 a 26 26 0 0 1 52 0 C 198 62, 192 72, 172 98 Z" fill={M} stroke={F} strokeWidth="1.5" />
      <circle cx="172" cy="50" r="13" fill={R} />
      {/* a cup of matcha inside the pin */}
      <path d="M163 46 h 15 v 3 a 7.5 7.5 0 0 1 -15 0 Z" fill={M} />
      <path d="M178 47 h 2.500 a 2.500 2.500 0 0 1 0 5 h -3" fill="none" stroke={M} strokeWidth="1.600" />
    </svg>
  );
}

function tin(x: number, letter: string, lid: string, body: string, ink: string) {
  return (
    <g>
      <ellipse cx={x} cy="122" rx="34" ry="5" fill={F} opacity="0.15" />
      <rect x={x - 30} y="44" width="60" height="78" rx="7" fill={body} stroke={F} strokeWidth="1.5" />
      <rect x={x - 32} y="34" width="64" height="16" rx="5" fill={lid} stroke={F} strokeWidth="1.5" />
      <circle cx={x} cy="80" r="15" fill={R} stroke={F} strokeWidth="1.2" />
      <text x={x} y="86" textAnchor="middle" fontSize="18" fontWeight="700" fill={ink} fontFamily="inherit">{letter}</text>
      <rect x={x - 16} y="104" width="32" height="3.500" rx="1.750" fill={R} opacity="0.75" />
    </g>
  );
}

function CompareArt() {
  return (
    <svg viewBox="0 0 320 150" className={frame} aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <rect width="320" height="150" fill={S} />
      <rect x="0" y="0" width="160" height="150" fill={M} opacity="0.1" />
      {tin(84, "A", F, M, F)}
      {tin(236, "B", G, P, F)}
      {/* what is being compared: three short bars a side */}
      <g fill={F} opacity="0.5">
        <rect x="18" y="20" width="26" height="4" rx="2" />
        <rect x="18" y="29" width="18" height="4" rx="2" />
        <rect x="276" y="20" width="26" height="4" rx="2" />
        <rect x="284" y="29" width="18" height="4" rx="2" />
      </g>
      <line x1="160" y1="12" x2="160" y2="52" stroke={L} strokeWidth="1.5" />
      <line x1="160" y1="98" x2="160" y2="138" stroke={L} strokeWidth="1.5" />
      <circle cx="160" cy="75" r="19" fill={R} stroke={F} strokeWidth="1.5" />
      <text x="160" y="80" textAnchor="middle" fontSize="14" fontWeight="700" fill={F} fontFamily="inherit">vs</text>
    </svg>
  );
}

function WholesaleArt() {
  return (
    <svg viewBox="0 0 320 150" className={frame} aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <rect width="320" height="150" fill={S} />
      <rect x="0" y="126" width="320" height="24" fill={M} opacity="0.16" />
      {/* the café */}
      <rect x="186" y="40" width="116" height="86" fill={R} stroke={F} strokeWidth="1.5" />
      <path d="M180 40 h 128 l -8 -16 h -112 Z" fill={F} />
      <g>
        <path d="M180 40 h 128 v 12 a 8 8 0 0 1 -16 0 a 8 8 0 0 1 -16 0 a 8 8 0 0 1 -16 0 a 8 8 0 0 1 -16 0 a 8 8 0 0 1 -16 0 a 8 8 0 0 1 -16 0 a 8 8 0 0 1 -16 0 a 8 8 0 0 1 -16 0 Z" fill={M} />
      </g>
      <rect x="198" y="72" width="34" height="54" rx="2" fill={S} stroke={F} strokeWidth="1.5" />
      <circle cx="226" cy="100" r="2" fill={F} />
      <rect x="244" y="72" width="46" height="34" rx="2" fill={S} stroke={F} strokeWidth="1.5" />
      {/* a cup in the window */}
      <path d="M258 84 h 16 v 4 a 8 8 0 0 1 -16 0 Z" fill={M} />
      <path d="M274 85 h 3 a 2.500 2.500 0 0 1 0 5 h -3.500" fill="none" stroke={M} strokeWidth="1.600" />
      {/* the delivery: a large bag on a hand truck, heading for the door */}
      <path d="M24 136 H 170" stroke={F} strokeWidth="1.5" strokeDasharray="3 6" strokeLinecap="round" opacity="0.5" />
      <path d="M70 34 L 92 126 H 142" fill="none" stroke={F} strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="96" cy="130" r="9" fill={R} stroke={F} strokeWidth="3" />
      <path d="M100 58 q 22 -10 44 0 l 6 60 q -28 8 -56 0 Z" fill={P} stroke={F} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M106 56 q 16 -12 32 0" fill="none" stroke={F} strokeWidth="1.5" />
      <path d="M112 50 q 10 -7 20 0" fill="none" stroke={G} strokeWidth="2.500" strokeLinecap="round" />
      <circle cx="122" cy="88" r="14" fill={M} />
      <text x="122" y="93" textAnchor="middle" fontSize="14" fontWeight="700" fill={R} fontFamily="inherit">茶</text>
      <text x="122" y="114" textAnchor="middle" fontSize="8.500" fontWeight="700" fill={F} fontFamily="inherit" letterSpacing="0.5">1 KG</text>
    </svg>
  );
}

export function HomeCardArt({ kind }: { kind: "map" | "compare" | "wholesale" }) {
  return kind === "map" ? <MapArt /> : kind === "compare" ? <CompareArt /> : <WholesaleArt />;
}
