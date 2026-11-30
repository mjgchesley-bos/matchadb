import { AboutCard } from "@/components/AboutCard";
import { Photo } from "@/components/PhotoViewer";
import { ProductFacts } from "@/components/ProductFacts";
import { productPhotoUrl } from "@/lib/business-products";
import { cafeMediaUrl } from "@/lib/cafe-owner-page";
import { SUPPLIER_NETWORKS, SUPPLIER_TERMS, type SupplierOwnerData } from "@/lib/supplier-owner-page";

// The wholesale page sections the verified owner controls: about, their stated ordering terms, contact, photos, catalog files and products. Plain server markup.
const box = "rounded-sm border-2 border-line bg-paper-raised p-5 sm:p-6";
const h2 = "font-mono text-xs uppercase tracking-[0.2em] text-forest";

type Part = "about" | "terms" | "products" | "photos" | "files" | "contact";

export function SupplierOwnerSections({ name, data, part }: { name: string; data: SupplierOwnerData; part?: Part }) {
  const on = (x: Part) => !part || part === x;
  const { page, photos, files, products } = data;
  const terms = SUPPLIER_TERMS.filter((t) => page[t.key]);
  const networks = SUPPLIER_NETWORKS.filter((n) => page.links?.[n.key]);
  const hasContact = page.public_email || page.phone || page.order_url || networks.length > 0;
  return (
    <>
      {on("about") && page.bio && (
        <AboutCard id="sup-about" name={name} story={page.bio} logo={page.logo_path ? cafeMediaUrl(page.logo_path) : null} />
      )}

      {on("terms") && terms.length > 0 && (
        <section aria-labelledby="sup-terms" className={`mt-6 ${box}`}>
          <h2 id="sup-terms" className={h2}>Ordering terms, as {name} states them</h2>
          <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {terms.map((t) => (
              <div key={t.key}>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-faint">{t.label}</dt>
                <dd className="text-sm text-ink">{page[t.key] as string}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {on("products") && products.length > 0 && (
        <section aria-labelledby="sup-products" className="mt-6 rounded-md border-2 border-gold bg-gradient-to-br from-gold-soft to-paper-raised p-5 shadow-sm sm:p-6">
          <h2 id="sup-products" className={h2}>Products from {name}</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {products.map((p) => (
              <li key={p.id} className="rounded-sm border border-line bg-paper-raised p-4">
                {p.photo_path && <Photo index={0} photos={[{ src: productPhotoUrl(p.photo_path), alt: p.name }]} className="mb-3 block w-full" imgClass="aspect-[4/3] w-full rounded-sm object-cover" />}
                <p className="font-medium text-ink">{p.name}</p>
                {p.price && <p className="text-sm font-semibold text-forest">{p.price}</p>}
                <ProductFacts p={p} />
                {p.description && <p className="mt-1 text-sm text-ink-muted">{p.description}</p>}
                {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-matcha underline hover:text-forest">View product</a>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {on("photos") && photos.length > 0 && (
        <section aria-labelledby="sup-photos" className={`mt-6 ${box}`}>
          <h2 id="sup-photos" className={h2}>Photos</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((p, i) => (
              <li key={p.id} className="overflow-hidden rounded-sm border border-line">
                <Photo index={i} photos={photos.map((x) => ({ src: cafeMediaUrl(x.path), alt: x.caption ?? name, caption: x.caption }))} className="block w-full" imgClass="aspect-[4/3] w-full object-cover transition-opacity hover:opacity-90" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {on("files") && files.length > 0 && (
        <section aria-labelledby="sup-files" className={`mt-6 ${box}`}>
          <h2 id="sup-files" className={h2}>Catalogs and price lists</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {files.map((f) => (
              <li key={f.id}>
                <a href={cafeMediaUrl(f.path)} target="_blank" rel="noopener noreferrer" className="text-matcha underline hover:text-forest">{f.label}</a>{" "}
                <span className="text-xs text-ink-faint">{f.kind === "pdf" ? "PDF" : "Picture"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {on("contact") && hasContact && (
        <section aria-labelledby="sup-contact" className={`mt-6 ${box}`}>
          <h2 id="sup-contact" className={h2}>Contact {name}</h2>
          <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            {page.order_url && <a href={page.order_url} target="_blank" rel="noopener noreferrer" className="rounded-full bg-matcha px-5 py-2 font-medium text-paper hover:bg-forest">Apply or order</a>}
            {page.public_email && <a href={`mailto:${page.public_email}`} className="text-matcha underline hover:text-forest">{page.public_email}</a>}
            {page.phone && <a href={`tel:${page.phone}`} className="text-ink-muted hover:text-ink">{page.phone}</a>}
            {networks.map((n) => <a key={n.key} href={page.links[n.key]} target="_blank" rel="noopener noreferrer" className="text-matcha underline hover:text-forest">{n.label}</a>)}
          </p>
        </section>
      )}
    </>
  );
}
