import { Photo } from "@/components/PhotoViewer";
import { cafeMediaUrl } from "@/lib/cafe-owner-page";
import type { SupplierCertificate } from "@/lib/supplier-owner-page";

// The certificates a wholesaler uploaded, at the top of its page. They are the supplier's documents: MatchaDB has not checked them, and says so.
export function SupplierCertificates({ name, items }: { name: string; items: SupplierCertificate[] }) {
  if (!items.length) return null;
  const pictures = items.filter((c) => !c.path.endsWith(".pdf")).map((c) => ({ src: cafeMediaUrl(c.path), alt: `${name}: ${c.name}`, caption: c.name }));
  let n = 0;
  return (
    <section aria-labelledby="sup-certs" className="mt-4 border-t border-line pt-4">
      <h2 id="sup-certs" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Certificates</h2>
      <ul className="mt-3 flex flex-wrap gap-3">
        {items.map((c) => (
          <li key={c.path} className="w-28 sm:w-32">
            {c.path.endsWith(".pdf") ? (
              <a href={cafeMediaUrl(c.path)} target="_blank" rel="noopener noreferrer" className="flex h-28 items-center justify-center rounded-sm border border-line bg-paper font-mono text-sm text-forest hover:border-matcha">PDF</a>
            ) : (
              <Photo index={n++} photos={pictures} className="block w-full" imgClass="h-28 w-full rounded-sm border border-line bg-paper object-contain p-1 transition-opacity hover:opacity-90" />
            )}
            <p className="mt-1 break-words text-xs text-ink-muted">{c.name}</p>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-faint">Uploaded by {name}, not checked by MatchaDB.</p>
    </section>
  );
}
