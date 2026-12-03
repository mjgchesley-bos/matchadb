"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

// The "Sort by" list above the Product database results. Choosing an order reloads the results in place, keeps every filter,
// and goes back to page one. The choice lives in the address (?sort=), so it can be shared and survives the back button.
export function SortSelect({ value, label, options }: { value: string; label: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  return (
    <label className="flex w-full items-center gap-2.5 text-sm text-ink-muted sm:w-auto">
      <span className="shrink-0 font-medium">{label}</span>
      <select
        value={value}
        onChange={(e) => {
          const qs = new URLSearchParams(sp.toString());
          qs.delete("page");
          if (e.target.value) qs.set("sort", e.target.value);
          else qs.delete("sort");
          const s = qs.toString();
          router.push(s ? `${pathname}?${s}` : pathname, { scroll: false });
        }}
        className="min-h-10 min-w-0 flex-1 rounded-lg border border-line-strong bg-paper-raised px-3 py-2 text-sm text-ink focus:border-matcha focus:outline-none focus:ring-2 focus:ring-matcha/20 sm:flex-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}
