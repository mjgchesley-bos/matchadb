"use client";

import { productKind } from "@/lib/product-kinds";
import { useId } from "react";

// The drawn package itself, on a table with a little powder and a bamboo scoop: a stand-up pouch with a press-seal top, a Japanese matcha can
// (short and wide up to 50 g, taller above; pale sage slip lid, paper label) or a carton. The words on it are ours (brand, name, size); nothing
// copies a maker's real design, and the price is shown under the picture, not printed on the pack.
type Props = { kind: "tin" | "bag" | "box"; brand: string; name: string; grade: string | null; grams: number | null; scale: number; wide?: boolean; alt: string };

// Break a name into at most `max` lines of about `width` characters; the last line is cut with … if it still does not fit.
function wrap(text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  const cut = lines.slice(0, max).map((l) => (l.length > width + 3 ? `${l.slice(0, width + 1)}…` : l));
  if (lines.length > max) cut[max - 1] = `${cut[max - 1].slice(0, width - 1)}…`;
  return cut;
}

export function PackageArt({ kind, brand, name, grade, grams, scale, wide, alt }: Props) {
  const id = useId().replace(/:/g, "");
  const g = (k: string) => `url(#${id}-${k})`;
  const big = wrap(name, 11, 3);
  const small = big.some((l) => l.endsWith("…"));
  const title = small ? wrap(name, 17, 3) : big;
  const size = small ? 15 : 24;
  const brandLines = wrap(brand.toUpperCase(), 18, 2);

  const teaKind = productKind(brand, name);
  const word = teaKind ? { hojicha: "HOJICHA", genmaicha: "GENMAICHA", mix: "MIX", flavoured: "FLAVOURED", blend: "TEA BLEND", set: "SET", other: "" }[teaKind] : null;
  const full = word ?? `${grade ? `${grade} · ` : ""}MATCHA`.toUpperCase();
  const line = word !== null || full.length <= 22 || !grade ? full : grade.toUpperCase();   // a long grade drops the word "matcha" to stay on the label

  // the printed label, centred on x=200; `top` is where it starts
  const label = (top: number) => (
    <g textAnchor="middle" fontFamily="inherit">
      {brandLines.map((l, i) => <text key={l} x="200" y={top + 22 + i * 13} fontSize="10" fontWeight="700" letterSpacing="1.6" fill="var(--color-forest)">{l}</text>)}
      <circle cx="200" cy={top + 62} r="17" fill="var(--color-matcha)" />
      <text x="200" y={top + 69} fontSize="19" fontWeight="700" fill="#fffdf6">茶</text>
      {title.map((l, i) => <text key={`${l}${i}`} x="200" y={top + 108 + i * (size + 3) - (title.length - 1) * 4} fontSize={size} fontWeight="700" fill="var(--color-ink)">{l}</text>)}
      <text x="200" y={top + 142 + (title.length > 1 ? 7 : 0)} fontSize="9" fontWeight="600" letterSpacing="1.4" fill="var(--color-ink-muted)" {...(line.length > 22 ? { textLength: 146, lengthAdjust: "spacingAndGlyphs" as const } : {})}>{line}</text>
      <line x1="170" x2="230" y1={top + 156} y2={top + 156} stroke="var(--color-gold)" strokeWidth="1.5" />
      {grams !== null && <text x="200" y={top + 177} fontSize="20" fontWeight="800" fill="var(--color-forest)">{`${grams} g`}</text>}
    </g>
  );

  // the can: squat for the small sizes, taller from 100 g
  const squat = (grams ?? 30) <= 50;
  const [x, w, lidTop, lidH] = squat ? [98, 204, 190, 52] : [108, 184, 112, 54];
  const [mid, right, lidEnd, foot] = [x + w / 2, x + w, lidTop + lidH, 378];
  const ry = 17;
  const canName = wrap(name, squat ? 13 : 12, squat ? 2 : 3);
  const canSize = canName.some((l) => l.length > 12) ? 16 : 21;
  const textX = x + 34 + (w - 34) / 2;   // the words sit right of the sage strip
  const labelTop = lidEnd + 12;
  const labelH = foot - 9 - labelTop;
  const body = `M${x} ${lidEnd}V${foot}c0 ${ry * 0.75} ${w * 0.22} ${ry} ${w / 2} ${ry}s${w / 2} ${-ry * 0.25} ${w / 2} ${-ry}V${lidEnd}Z`;
  const lid = `M${x - 2} ${lidTop}v${lidH}c0 ${ry * 0.75} ${w * 0.22} ${ry} ${w / 2 + 2} ${ry}s${w / 2 + 2} ${-ry * 0.25} ${w / 2 + 2} ${-ry}v${-lidH}Z`;
  const rim = (y: number, grow = 0) => `M${x - grow} ${y}c0 ${ry * 0.75} ${w * 0.22} ${ry} ${w / 2 + grow} ${ry}s${w / 2 + grow} ${-ry * 0.25} ${w / 2 + grow} ${-ry}`;
  const can = (
    <>
      {/* metal body, with the paper label wrapped round it */}
      <path d={body} fill="#cfd3cb" />
      <path d={`${rim(labelTop)}V${labelTop + labelH}c0 ${ry * 0.75} ${-w * 0.22} ${ry} ${-w / 2} ${ry}s${-w / 2} ${-ry * 0.25} ${-w / 2} ${-ry}Z`} fill="#fbf8ee" />
      <path d={`M${x + 9} ${labelTop + 10}q12 5 25 6V${labelTop + labelH + 13}q-13 -2 -25 -6Z`} fill="#8fa86a" />
      <g textAnchor="middle" fontFamily="inherit">
        {["抹", "茶"].map((c, i) => <text key={c} x={x + 21.5} y={labelTop + labelH / 2 + 6 + i * 20} fontSize="15" fontWeight="700" fill="#fbf8ee">{c}</text>)}
        <g transform={`translate(0 ${ry * 0.7})`}>
          {wrap(brand.toUpperCase(), squat ? 22 : 17, squat ? 1 : 2).map((l, i) => <text key={l} x={textX} y={labelTop + 17 + i * 11} fontSize="8.500" fontWeight="700" letterSpacing="1" fill="var(--color-forest)">{l}</text>)}
          {canName.map((l, i) => <text key={`${l}${i}`} x={textX} y={labelTop + (squat ? 48 : 78) + i * (canSize + 2) - (canName.length - 1) * (squat ? 7 : 9)} fontSize={canSize} fontWeight="700" fill="var(--color-ink)">{l}</text>)}
          {!squat && <text x={textX} y={labelTop + 118} fontSize="8" fontWeight="600" letterSpacing="1" fill="var(--color-ink-muted)" {...(line.length > 17 ? { textLength: w - 52, lengthAdjust: "spacingAndGlyphs" as const } : {})}>{line}</text>}
          {grams !== null && <text x={textX} y={labelTop + labelH - (squat ? 14 : 24)} fontSize="15" fontWeight="800" fill="var(--color-forest)">{`${grams} g`}</text>}
        </g>
      </g>
      <path d={body} fill={g("shade")} />
      <path d={rim(foot - 3)} stroke="#f4f5ef" strokeWidth="2.500" fill="none" opacity="0.9" />
      {/* slip lid: a touch wider than the body, matte pale sage */}
      <path d={lid} fill="#a9bd88" />
      <path d={lid} fill={g("shade")} />
      <path d={rim(lidEnd, 2)} stroke="#eef0e8" strokeWidth="2.500" fill="none" />
      <ellipse cx={mid} cy={lidTop} rx={w / 2 + 2} ry={ry} fill="#bdce9e" />
      <ellipse cx={mid} cy={lidTop} rx={w / 2 - 7} ry={ry - 4} fill="none" stroke="#8fa86a" strokeWidth="1.200" opacity="0.7" />
      <path d={`M${x + 18} ${lidTop - 5}q${w / 4} -9 ${w / 2} -7`} stroke="#fff" strokeOpacity="0.5" strokeWidth="2" fill="none" />
      <path d={`M${right - 24} ${lidTop + 24}v${lidH - 22}`} stroke="#fff" strokeOpacity="0.18" strokeWidth="3" />
    </>
  );

  return (
    <svg viewBox="0 20 400 420" className="block h-auto w-full" role="img" aria-label={alt}>
      <defs>
        {/* light from the upper left: edges fall into shade, one soft highlight */}
        <linearGradient id={`${id}-shade`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.38" /><stop offset="0.16" stopColor="#000" stopOpacity="0.06" /><stop offset="0.32" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" /><stop offset="0.82" stopColor="#000" stopOpacity="0.1" /><stop offset="1" stopColor="#000" stopOpacity="0.42" />
        </linearGradient>
        <linearGradient id={`${id}-wall`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#f6f2e4" /><stop offset="1" stopColor="#dfe8cc" />
        </linearGradient>
        <linearGradient id={`${id}-table`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#c9a878" /><stop offset="1" stopColor="#a9845a" />
        </linearGradient>
        <radialGradient id={`${id}-shadow`}>
          <stop offset="0" stopColor="#000" stopOpacity="0.45" /><stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-powder`} cx="0.4" cy="0.25" r="0.9">
          <stop offset="0" stopColor="#a9cc55" /><stop offset="1" stopColor="#5e8a26" />
        </radialGradient>
      </defs>

      <rect width="400" height="440" fill={g("wall")} />
      <rect y="372" width="400" height="68" fill={g("table")} />
      <path d="M0 391q100-5 200 0t200-2M0 418q120 6 220-1t180 3" stroke="#8a6a44" strokeWidth="1" fill="none" opacity="0.5" />
      <ellipse cx="212" cy="396" rx="150" ry="17" fill={g("shadow")} />

      <g transform={`translate(200 396) scale(${wide ? scale * 1.14 : scale} ${scale}) translate(-200 -396)`}>
        {kind === "box" ? (
          <>
            {/* a printed carton: front, side and lid */}
            <path d="M106 96l30-26h172l-30 26Z" fill="var(--color-matcha)" />
            <path d="M278 96l30-26v296l-30 30Z" fill="var(--color-forest)" />
            <path d="M278 96l30-26v296l-30 30Z" fill="#000" opacity="0.25" />
            <rect x="106" y="96" width="172" height="300" fill="var(--color-forest)" />
            <rect x="106" y="96" width="172" height="300" fill={g("shade")} />
            <g transform="translate(-8 0)">
              <rect x="124" y="136" width="152" height="214" rx="6" fill="#fffdf6" />
              {label(146)}
            </g>
          </>
        ) : kind === "tin" ? (
          can
        ) : (
          <>
            {/* the pouch is one piece of film: a flat heat seal across the top, then tear notches and the press-seal strip */}
            <path d="M108 40Q108 36 113 36H287Q292 36 292 40C291 130 314 270 318 372Q319 392 296 396Q248 384 200 396Q152 408 104 396Q81 392 82 372C86 270 109 130 108 40Z" fill="var(--color-forest)" />
            <path d="M108 40Q108 36 113 36H287Q292 36 292 40C291 130 314 270 318 372Q319 392 296 396Q248 384 200 396Q152 408 104 396Q81 392 82 372C86 270 109 130 108 40Z" fill={g("shade")} />
            <path d="M110 38H290V56H109Z" fill="#fff" opacity="0.07" />
            <path d="M110 44H290M110 50H290" stroke="#000" strokeOpacity="0.18" strokeWidth="1" />
            <path d="M109 57H291" stroke="#fff" strokeOpacity="0.28" strokeWidth="1" />
            <path d="M108 62l8 4-8 4M292 62l-8 4 8 4" fill="#e9efdc" />
            <path d="M110 82q90 5 180 0" stroke="#000" strokeOpacity="0.4" strokeWidth="2.500" fill="none" />
            <path d="M110 86q90 5 180 0" stroke="#fff" strokeOpacity="0.45" strokeWidth="2" fill="none" />
            <path d="M110 93q90 5 180 0" stroke="#000" strokeOpacity="0.4" strokeWidth="2.500" fill="none" />
            <path d="M110 97q90 5 180 0" stroke="#fff" strokeOpacity="0.3" strokeWidth="1.500" fill="none" />
            {/* creases where the bag stands */}
            <path d="M92 380q22-16 34-52M308 380q-22-16-34-52M150 390q14-12 18-30" stroke="#000" strokeOpacity="0.22" strokeWidth="2" fill="none" />
            <path d="M96 382q22-16 34-52M120 104q-8 60-14 130" stroke="#fff" strokeOpacity="0.2" strokeWidth="2" fill="none" />
            <rect x="119" y="128" width="162" height="208" rx="8" fill="#fffdf6" />
            <rect x="124" y="133" width="152" height="198" rx="5" fill="none" stroke="var(--color-gold)" />
            {label(136)}
          </>
        )}
      </g>

      {/* a spoonful of powder and the bamboo scoop in front */}
      <path d="M30 414q16-8 24-22 10-20 24-20t24 20q8 14 22 22-47 10-94 0Z" fill={g("powder")} />
      <g fill="#6f9c2e">{[[22, 418], [36, 424], [128, 420], [142, 414], [118, 426], [52, 428]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2" />)}</g>
      <path d="M262 428q60-6 100-30 10-6 15 1t-6 13q-44 28-108 26-9-4-1-10Z" fill="#d9b36c" stroke="#8a6a3a" strokeWidth="1.2" />
      <path d="M270 431q54-6 96-30" stroke="#8a6a3a" strokeOpacity="0.55" fill="none" />
      <path d="M262 428q10-9 28-6-8 10-27 12Z" fill="#7ba03a" />
    </svg>
  );
}
