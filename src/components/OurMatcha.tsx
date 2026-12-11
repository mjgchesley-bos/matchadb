import Link from "@/i18n/Link";
import type { MatchaPick } from "@/lib/matcha-picks";

// "Our matcha", under the opening hours on a claimed café page: what the owner chose from the database, then anything they wrote about it.
export function OurMatcha({ picks, text }: { picks: MatchaPick[]; text?: string | null }) {
  if (!picks.length && !text) return null;
  return (
    <section aria-labelledby="our-matcha" className="rounded-md border-2 border-matcha/40 bg-gradient-to-b from-matcha-soft to-paper p-5">
      <h2 id="our-matcha" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Our matcha</h2>
      {picks.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {picks.map((p) => (
            <li key={`${p.brand}-${p.id}`}>
              <Link href={p.id ? `/products/${p.id}` : `/brands/${encodeURIComponent(p.brand)}`} className="flex items-center justify-between gap-3 rounded-md border border-matcha/40 bg-paper-raised px-3.5 py-2.5 transition-colors hover:border-matcha">
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{p.name ?? p.brand}</span>
                  <span className="block text-xs text-ink-muted">{p.name ? p.brand : "See their matcha"}</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-matcha">→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {text && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink">{text}</p>}
    </section>
  );
}
