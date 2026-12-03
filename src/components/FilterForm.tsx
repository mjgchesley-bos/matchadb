import Link from "@/i18n/Link";
import type { BrowseFilters, FacetCounts } from "@/lib/db";
import { gradeLabel } from "./product-cards";
import { AutoFilterForm } from "./AutoFilterForm";
import { SHIP_REGIONS } from "@/lib/shipping";
import { shipRegionLabel } from "./ShippingNote";
import { getT, getTV } from "@/i18n/server";
import type { Locale } from "@/i18n/config";

// The Product database's filter rail (chosen design, 2026-12-02): every filter visible in a quiet column with no box around it,
// a count beside each tick box, and results that update as you choose. Counts are the number of products carrying that tag among
// those that ship to the chosen region; they do not shrink as other filters are added.
//
// Usucha/Koicha are brewing styles, not a quality tier -- both still filter
// on the same underlying `grade` column, but get their own labeled section
// so they don't read as competing with Ceremonial/Culinary for one slot.
// "Latte grade" is excluded -- only one product uses that literal label, and
// the real "good for lattes" signal lives in the Use facet instead.
const QUALITY_ORDER = ["Ceremonial", "Culinary"];
const PREP_ORDER = ["Usucha", "Koicha"];
const USE_ORDER = ["Tea", "Lattes", "Culinary"];
function sortByOrder(values: string[], order: string[]): string[] {
  return [...values].sort((a, b) => {
    const ai = order.indexOf(a);
    const bi = order.indexOf(b);
    return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
  });
}

const fieldClass =
  "w-full rounded-lg border border-line-strong bg-paper-raised px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-matcha focus:ring-2 focus:ring-matcha/20 transition-colors";
const labelClass = "mb-2 block text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-forest";
const groupClass = "border-t border-line py-4 first:border-t-0 first:pt-0";

export type FilterOptions = {
  brands: string[];
  grades: string[];
  regions: string[];
  flavors: string[];
  uses: string[];
};

function Tick({ name, value, label, checked, count }: { name: string; value: string; label: string; checked: boolean; count?: number }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 py-1 text-[0.95rem] text-ink hover:text-matcha md:min-h-0">
      <span className="flex items-center gap-2.5">
        <input type="checkbox" name={name} value={value} defaultChecked={checked} className="h-5 w-5 shrink-0 accent-matcha md:h-4 md:w-4" />
        {label}
      </span>
      {count != null && <span className="text-xs tabular-nums text-ink-faint">{count}</span>}
    </label>
  );
}

export function FilterForm({
  filters,
  options,
  counts,
  clearHref,
  sort,
  lang = "en",
}: {
  filters: BrowseFilters;
  options: FilterOptions;
  counts?: FacetCounts;
  clearHref: string;
  // The chosen sort order rides along, so changing a filter does not reset it.
  sort?: string;
  lang?: Locale;
}) {
  const t = getT(lang);
  const tv = getTV(lang);
  const grades = (order: string[]) => sortByOrder(options.grades.filter((g) => order.includes(g)), order);
  return (
    <AutoFilterForm className="text-sm">
      {sort && <input type="hidden" name="sort" value={sort} />}
      <div className={groupClass}>
        <label className={labelClass} htmlFor="q">{t("f.search")}</label>
        <input id="q" name="q" defaultValue={filters.q} placeholder={t("f.searchPh")} className={fieldClass} />
      </div>
      <div className={groupClass}>
        <label className={labelClass} htmlFor="ships">{t("f.ships")}</label>
        <select id="ships" name="ships" defaultValue={filters.shipsTo || "any"} className={fieldClass}>
          <option value="any">{t("f.any")}</option>
          {SHIP_REGIONS.map((r) => (
            <option key={r} value={r}>{shipRegionLabel(r, lang)}</option>
          ))}
        </select>
      </div>
      <div className={groupClass}>
        <span className={labelClass}>{t("f.grade")}</span>
        {grades(QUALITY_ORDER).map((g) => (
          <Tick key={g} name="grade" value={g} label={gradeLabel(g, tv)} checked={filters.grades?.includes(g) ?? false} count={counts?.grades[g]} />
        ))}
      </div>
      {options.grades.some((g) => PREP_ORDER.includes(g)) && (
        <div className={groupClass}>
          <span className={labelClass}>{t("f.prep")}</span>
          {grades(PREP_ORDER).map((g) => (
            <Tick key={g} name="grade" value={g} label={gradeLabel(g, tv)} checked={filters.grades?.includes(g) ?? false} count={counts?.grades[g]} />
          ))}
        </div>
      )}
      <div className={groupClass}>
        <span className={labelClass}>{t("f.use")}</span>
        {sortByOrder(options.uses, USE_ORDER).map((u) => (
          <Tick key={u} name="use" value={u} label={tv("use", u)} checked={filters.uses?.includes(u) ?? false} count={counts?.uses[u]} />
        ))}
      </div>
      <div className={groupClass}>
        <label className={labelClass} htmlFor="region">{t("f.region")}</label>
        <select id="region" name="region" defaultValue={filters.region || ""} className={fieldClass}>
          <option value="">{t("f.anyRegion")}</option>
          {options.regions.map((r) => (
            <option key={r} value={r}>{tv("region", r)}</option>
          ))}
        </select>
      </div>
      <div className={groupClass}>
        <label className={labelClass} htmlFor="brand">{t("f.brand")}</label>
        <select id="brand" name="brand" defaultValue={filters.brand || ""} className={fieldClass}>
          <option value="">{t("f.allBrands")}</option>
          {options.brands.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
      </div>
      <div className={groupClass}>
        <span className={labelClass}>{t("f.flavor")}</span>
        {options.flavors.map((f) => (
          <Tick key={f} name="flavor" value={f} label={tv("flavor", f)} checked={filters.flavors?.includes(f) ?? false} count={counts?.flavors[f]} />
        ))}
      </div>
      <div className={groupClass}>
        <span className={labelClass}>{t("f.price")}</span>
        <div className="flex gap-3">
          <div className="flex-1">
            <label className="mb-1 block text-xs text-ink-muted" htmlFor="minPrice">{t("f.min")}</label>
            <input id="minPrice" name="minPrice" type="number" step="0.01" defaultValue={filters.minPrice} className={fieldClass} />
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-xs text-ink-muted" htmlFor="maxPrice">{t("f.max")}</label>
            <input id="maxPrice" name="maxPrice" type="number" step="0.01" defaultValue={filters.maxPrice} className={fieldClass} />
          </div>
        </div>
      </div>
      <div className={groupClass}>
        <span className={labelClass}>{t("f.only")}</span>
        <Tick name="organicOnly" value="1" label={t("f.organic")} checked={!!filters.organicOnly} />
        <Tick name="wholesaleOnly" value="1" label={t("f.wholesale")} checked={!!filters.wholesaleOnly} />
      </div>
      <div className="border-t border-line pt-4">
        <noscript>
          <button type="submit" className="mb-3 w-full rounded-full bg-matcha py-2 text-sm font-medium text-paper">{t("f.apply")}</button>
        </noscript>
        <Link href={clearHref} className="inline-flex min-h-10 items-center text-sm text-ink-faint underline md:min-h-0 underline-offset-2 transition-colors hover:text-matcha">{t("f.clear")}</Link>
      </div>
    </AutoFilterForm>
  );
}
