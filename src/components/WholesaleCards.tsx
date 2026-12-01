// The product cards on a wholesaler's page. Each kind of fact has its own place and look, so they can be told apart at a glance:
// type = the coloured band across the top; organic = a seal; growing region and cultivar = two labelled tiles; taste = round green chips;
// texture = square gold chips; what it's for = outlined chips with an icon. Anything a product doesn't state is left out, except the growing
// region, which says "Not stated" so its absence is visible.
import Link from "@/i18n/Link";
import { ShippingChip } from "@/components/ShippingNote";
import { getExternalLinkInfo } from "@/lib/links";
import { formatPrice } from "@/lib/price";
import { statedOrigin } from "@/lib/stated-origin";
import { itemGrade, itemRegion, type CatalogItem } from "@/lib/suppliers";
import { usd30 } from "@/lib/unit-price";
import type { ProductRow } from "@/lib/db";
import type { getT, getTV } from "@/i18n/server";
import type { Locale } from "@/i18n/config";

type T = ReturnType<typeof getT>;
type TV = ReturnType<typeof getTV>;
const TEXTURE = new Set(["Creamy", "Smooth", "Rich", "Delicate", "Astringent"]);   // how it feels; every other tag is how it tastes

const ICON = {
  pin: <path d="M12 21s-6.500-5.800-6.500-10.800a6.500 6.500 0 0113 0C18.500 15.200 12 21 12 21zm0-8.500a2.300 2.300 0 100-4.600 2.300 2.300 0 000 4.600z" />,
  leaf: <path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14H5zm0 0c3-4 6-6 9-8" />,
  seal: <path d="M12 3l2.200 2.100 3-.200.700 2.900 2.500 1.700-1.200 2.700 1.200 2.700-2.500 1.700-.700 2.900-3-.200L12 21l-2.200-2.100-3 .200-.700-2.900-2.500-1.700 1.200-2.700-1.200-2.700 2.500-1.700.700-2.900 3 .200L12 3zm-3 9l2.200 2.200 4-4.200" />,
  Tea: <path d="M4 9h13v3a6.500 6.500 0 01-13 0V9zm13 1h1.500a2.500 2.500 0 010 5H16M6 21h9M8 3v3m4-3v3" />,
  Lattes: <path d="M7 5h10l-1.500 16h-7L7 5zm.500 5h9M12 5l2-3" />,
  Culinary: <path d="M5 10h14v10H5V10zm2-3h10l2 3H5l2-3zm3 7h4" />,
  other: <path d="M5 12.500l4.500 4.500L19 7.500" />,
};
function Icon({ d, size = 16 }: { d: React.ReactNode; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">{d}</svg>;
}

const LABEL = "font-mono text-[0.62rem] uppercase tracking-[0.18em] text-ink-faint";
const band = (grade: string | null | undefined) =>
  grade === "Ceremonial" || grade === "Koicha" || grade === "Usucha" ? "bg-forest text-paper" : grade ? "bg-gold text-paper" : "bg-matcha-soft text-forest";
const CARD = "flex h-full flex-col overflow-hidden rounded-md border-2 border-line bg-paper-raised shadow-sm transition-colors hover:border-matcha";

function Band({ grade, label, organic }: { grade?: string | null; label: string; organic?: string }) {
  return (
    <div className={`flex items-center justify-between gap-2 px-3.5 py-1.5 ${band(grade)}`}>
      <span className="font-mono text-[0.68rem] font-semibold uppercase tracking-[0.2em]">{label}</span>
      {organic && <span className="inline-flex items-center gap-1 rounded-full border border-gold bg-gold-soft px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-wide text-gold"><Icon d={ICON.seal} size={13} />{organic}</span>}
    </div>
  );
}
function Tile({ icon, label, value, missing }: { icon: React.ReactNode; label: string; value: string | null; missing?: string }) {
  return (
    <div className={`flex min-w-0 items-start gap-2 rounded-sm border px-2.5 py-2 ${value ? "border-matcha/50 bg-matcha-soft text-forest" : "border-dashed border-line-strong bg-paper text-ink-faint"}`}>
      <Icon d={icon} size={18} />
      <span className="min-w-0">
        <span className={`block ${LABEL}`}>{label}</span>
        <span className={`block break-words text-sm leading-snug ${value ? "font-semibold text-ink" : ""}`}>{value ?? missing}</span>
      </span>
    </div>
  );
}
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-start gap-2">
      <span className={`pt-1 ${LABEL}`}>{label}</span>
      <div className="flex min-w-0 flex-wrap gap-1.5">{children}</div>
    </div>
  );
}
const TASTE_CHIP = "rounded-full bg-matcha-soft px-2.5 py-0.5 text-xs font-medium text-forest";
const TEXTURE_CHIP = "rounded-sm border border-gold/60 bg-gold-soft px-2 py-0.5 text-xs font-medium text-gold";
const USE_CHIP = "inline-flex items-center gap-1 rounded-sm border border-ink/30 bg-paper px-2 py-0.5 text-xs text-ink";

export function WholesaleProductCard({ product: p, lang, t, tv }: { product: ProductRow; lang: Locale; t: T; tv: TV }) {
  const link = getExternalLinkInfo(p.source_url);
  const price = formatPrice(p, t("price.converted"));
  const flavors = JSON.parse(p.flavor_tags || "[]") as string[];
  const uses = JSON.parse(p.use_tags || "[]") as string[];
  const taste = flavors.filter((f) => !TEXTURE.has(f)), texture = flavors.filter((f) => TEXTURE.has(f));
  const region = p.region ? tv("region", p.region) : statedOrigin(p.disclosed_json, p.product_name);
  const symbol: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", AUD: "A$", CAD: "C$" };
  const native = p.fx_converted === 1 && p.price_native != null ? `${symbol[p.price_currency ?? ""] ?? ""}${p.price_currency === "JPY" ? Number(p.price_native) : Number(p.price_native).toFixed(2)}` : null;
  return (
    <article className={CARD}>
      <Band grade={p.grade} label={p.grade ? tv("grade", p.grade) : t("ws.card.matcha")} organic={p.organic_certified === 1 ? t("ws.card.organic") : undefined} />
      <div className="flex flex-1 flex-col gap-3 p-3.5">
        <div>
          <h3 className="font-display text-lg font-semibold leading-snug text-ink">
            <Link href={`/products/${p.id}`} className="hover:text-matcha">{p.product_name}</Link>
          </h3>
          {price.kind === "resolved" && p.price_usd != null ? (
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <span className="font-display text-2xl font-semibold text-forest">{native ?? `$${p.price_usd.toFixed(2)}`}</span>
              {p.price_size_grams != null && <span className="text-sm text-ink-muted">/ {Number(p.price_size_grams)} g</span>}
              {native && <span className="text-xs text-ink-faint">≈ ${p.price_usd.toFixed(2)} USD</span>}
              {p.price_per_gram != null && Number(p.price_size_grams) !== 30 && <span className="ml-auto rounded-sm bg-paper px-2 py-0.5 text-xs text-ink-muted">{t("ws.card.per30", { price: usd30(p.price_per_gram) })}</span>}
              {price.caution && <span className="text-amber-600">&#9888;</span>}
            </p>
          ) : (
            <p className="mt-1 text-sm italic text-ink-faint">{price.kind === "linkOnly" ? t("pc.pricingOnPage") : t("pc.seeWebsite")}</p>
          )}
        </div>
        <div className={`grid gap-2 ${p.cultivar ? "grid-cols-2" : "grid-cols-1"}`}>
          <Tile icon={ICON.pin} label={t("ws.card.grown")} value={region} missing={t("ws.card.notStated")} />
          {p.cultivar && <Tile icon={ICON.leaf} label={t("ws.card.cultivar")} value={p.cultivar} />}
        </div>
        {taste.length > 0 && <Row label={t("ws.card.taste")}>{taste.map((f) => <span key={f} className={TASTE_CHIP}>{tv("flavor", f)}</span>)}</Row>}
        {texture.length > 0 && <Row label={t("ws.card.texture")}>{texture.map((f) => <span key={f} className={TEXTURE_CHIP}>{tv("flavor", f)}</span>)}</Row>}
        {uses.length > 0 && <Row label={t("ws.card.use")}>{uses.map((u) => <span key={u} className={USE_CHIP}><Icon d={ICON[u as "Tea"] ?? ICON.other} size={13} />{tv("use", u)}</span>)}</Row>}
        {p.provided_by_brand === 1 && <p className="text-xs font-medium text-forest">{p.owner_seller ? t("pc.bySeller", { name: p.owner_seller }) : t("pc.byBrand")}</p>}
        <ShippingChip brand={p.brand_name} lang={lang} />
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3">
          {link && <a href={link.url} target="_blank" rel="noopener noreferrer" className="rounded-full bg-matcha px-4 py-1.5 text-xs font-medium text-paper hover:bg-forest">{t("pc.viewProduct")} ↗</a>}
          <Link href={`/products/${p.id}`} className="text-xs font-medium text-matcha underline underline-offset-2 hover:text-forest">{t("ws.card.details")}</Link>
        </div>
      </div>
    </article>
  );
}

// One product, product line or option a supplier lists on its own site, in the same layout.
export function CatalogCard({ item, t, tv }: { item: CatalogItem; t: T; tv: TV }) {
  const grade = itemGrade(item);
  const key = itemRegion(item);
  const origin = item.origin && key && item.origin !== key ? item.origin : null;
  const region = key ? tv("region", key) : item.origin ?? null;
  const growing = [item.shading, item.harvest, item.picking].filter(Boolean) as string[];
  const flavor = item.flavor
    ? ([[t("ws.slug.f.sweet"), item.flavor.sweetness], [t("ws.slug.f.bitter"), item.flavor.bitterness], [t("ws.slug.f.aroma"), item.flavor.aroma], [t("ws.slug.f.foam"), item.flavor.foam], [t("ws.slug.f.finish"), item.flavor.finish]] as [string, number][])
    : null;
  return (
    <li>
      <article className={CARD}>
        <Band grade={grade} label={grade ? tv("grade", grade) : t("ws.card.option")} />
        <div className="flex flex-1 flex-col gap-3 p-3.5">
          <div>
            <h3 className="font-display text-lg font-semibold leading-snug text-ink">{item.name}</h3>
            {item.price && <p className="mt-1 font-display text-xl font-semibold tabular-nums text-forest">{item.price}</p>}
            {item.priceNote && <p className="mt-0.5 text-xs leading-snug text-ink-faint">{item.priceNote}</p>}
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{item.notes}</p>
          </div>
          <div className={`grid gap-2 ${item.cultivar ? "grid-cols-2" : "grid-cols-1"}`}>
            <Tile icon={ICON.pin} label={t("ws.card.grown")} value={region && origin ? `${region} · ${origin}` : region} missing={t("ws.card.notStated")} />
            {item.cultivar && <Tile icon={ICON.leaf} label={t("ws.card.cultivar")} value={item.cultivar} />}
          </div>
          {growing.length > 0 && <Row label={t("ws.card.growing")}>{growing.map((g) => <span key={g} className="text-xs leading-6 text-ink">{g}</span>).flatMap((el, i) => (i ? [<span key={`s${i}`} aria-hidden="true" className="text-xs leading-6 text-ink-faint">·</span>, el] : [el]))}</Row>}
          {(item.badges?.length ?? 0) > 0 && <Row label={t("ws.card.claims")}>{item.badges!.map((b) => <span key={b} className="inline-flex items-center gap-1 rounded-full border border-gold bg-gold-soft px-2 py-0.5 text-xs font-medium text-gold"><Icon d={ICON.seal} size={12} />{b}</span>)}</Row>}
          {(item.uses?.length ?? 0) > 0 && <Row label={t("ws.card.use")}>{item.uses!.map((u) => <span key={u} className={USE_CHIP}>{u}</span>)}</Row>}
          {flavor && (
            <Row label={t("ws.card.taste")}>
              <dl className="grid w-full grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                {flavor.map(([label, n]) => (
                  <div key={label} className="contents">
                    <dt>{label}</dt>
                    <dd className="flex gap-1" role="img" aria-label={`${label}: ${n} / 5`}>{[1, 2, 3, 4, 5].map((i) => <span key={i} aria-hidden="true" className={`h-2 w-4 rounded-sm ${i <= n ? "bg-matcha" : "bg-line"}`} />)}</dd>
                  </div>
                ))}
              </dl>
            </Row>
          )}
          {(item.options?.length ?? 0) > 0 && <Row label={t("ws.card.sizes")}>{item.options!.map((o) => <span key={o} className="rounded-sm border border-line bg-paper px-2 py-0.5 text-xs text-ink-muted">{o}</span>)}</Row>}
          {item.url && (
            <div className="mt-auto border-t border-line pt-3">
              <a href={item.url} target="_blank" rel="noopener noreferrer" className="inline-block rounded-full bg-matcha px-4 py-1.5 text-xs font-medium text-paper hover:bg-forest">{t("ws.slug.p.view")} ↗</a>
            </div>
          )}
        </div>
      </article>
    </li>
  );
}
