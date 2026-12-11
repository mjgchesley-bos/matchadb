"use client";

import { useState } from "react";
import { FlavorIcon } from "@/components/FlavorIcon";
import { PackageArt } from "@/components/PackageArt";
import type { PackageOption } from "@/lib/package-options";

// A drawing of a matcha package for products with no photo: brand, name, the size on sale and its price, with the brand's own flavour words
// around it. Plainly a drawing (and captioned so), never made to look like the maker's real packaging.
type Props = {
  brand: string;
  name: string;
  grade: string | null;
  options: (PackageOption & { price: string | null })[];
  flavors: { key: string; label: string }[];
  words: { sizes: string; tin: string; bag: string; box: string; note: string; source: string | null; noPrice: string };
};

export function ProductPackage({ brand, name, grade, options, flavors, words }: Props) {
  // a bag is shown first when the seller offers one, else a tin
  const first = (k: PackageOption["kind"]) => options.findIndex((o) => o.kind === k);
  const start = Math.max(0, first("bag") >= 0 ? first("bag") : first("tin"));
  const [at, setAt] = useState(start);
  const o = options[at] as Props["options"][number] | undefined;
  // 200 g and up is drawn as a big bag whatever it is packed in (owner, 2026-12-11); the word "tin" is then left off rather than say "bag"
  const bulk = (o?.grams ?? 0) >= 200;
  const shape = bulk ? "bag" : o?.kind ?? "bag";   // else the seller's word for it; a bag when they do not say
  // bigger sizes are drawn bigger (gently: 20 g to 1 kg all fit the stage)
  const scale = o ? Math.min(1, Math.max(0.88, 0.88 + (0.12 * (Math.log(o.grams) - Math.log(20))) / (Math.log(200) - Math.log(20)))) : 0.9;
  const kindWord = (k: PackageOption["kind"], grams: number) => (grams >= 200 && k === "tin" ? "" : k === "tin" ? words.tin : k === "bag" ? words.bag : k === "box" ? words.box : "");

  return (
    <figure className="overflow-hidden rounded-xl border border-line bg-matcha-soft">
      <PackageArt kind={shape} brand={brand} name={name} grade={grade} grams={o ? Math.round(o.grams) : null} scale={shape === "bag" ? (bulk ? 1 : Math.min(scale, 0.86)) : scale} wide={bulk} alt={`${brand} ${name}. ${words.note}`} />

      {o && (
        <div className="border-t border-line bg-paper-raised px-4 py-4">
          <p aria-live="polite" className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-display text-3xl font-semibold tabular-nums text-ink">{o.price ?? <span className="text-base font-medium text-ink-muted">{words.noPrice}</span>}</span>
            <span className="text-sm font-medium text-ink-muted">{Math.round(o.grams)} g {kindWord(o.kind, o.grams)}</span>
          </p>
          {options.length > 1 && (
            <>
              <p className="mt-3 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-ink-faint">{words.sizes}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {options.map((x, i) => (
                  <button key={`${x.grams}${x.kind}`} type="button" aria-pressed={i === at} onClick={() => setAt(i)} className={`min-h-11 rounded-md border px-4 py-2 text-sm tabular-nums ${i === at ? "border-matcha bg-matcha text-paper" : "border-line-strong bg-paper text-ink hover:bg-matcha-soft"}`}>
                    <span className="font-semibold">{Math.round(x.grams)} g</span> {kindWord(x.kind, x.grams)}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {flavors.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-x-5 gap-y-3 border-t border-line bg-paper-raised px-4 py-4">
          {flavors.map((f) => (
            <li key={f.key} className="flex w-16 flex-col items-center gap-1.5 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-matcha bg-matcha-soft text-forest"><FlavorIcon name={f.key} /></span>
              <span className="text-xs font-medium text-ink">{f.label}</span>
            </li>
          ))}
        </ul>
      )}
      <figcaption className="border-t border-line bg-paper px-4 py-2 text-xs text-ink-faint">{words.note}{words.source ? ` ${words.source}` : ""}</figcaption>
    </figure>
  );
}
