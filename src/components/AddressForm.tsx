"use client";

import type { Address } from "@/lib/pay-money";

const COUNTRIES = ["US", "CA", "GB", "IE", "AU", "NZ", "JP", "KR", "SG", "HK", "TW", "MY", "TH", "PH", "ID", "VN", "DE", "FR", "NL", "BE", "ES", "PT", "IT", "AT", "CH", "SE", "NO", "DK", "FI", "PL", "AE", "SA", "MX", "BR", "IN", "ZA"];
const names = new Intl.DisplayNames(["en"], { type: "region" });

export const addressReady = (a: Address) => !!(a.name.trim() && a.line1.trim() && a.city.trim() && a.postal.trim() && a.country);

// Where the order goes. Asked once, then filled in from the last order.
export function AddressForm({ value, onChange }: { value: Address; onChange: (a: Address) => void }) {
  const box = "min-w-0 rounded-sm border border-line-strong bg-paper px-2.5 py-2 text-base text-ink focus:border-matcha focus:outline-none sm:text-sm";
  const field = (key: keyof Address, label: string, complete: string, wide = false) => (
    <input value={value[key] ?? ""} onChange={(e) => onChange({ ...value, [key]: e.target.value })} placeholder={label} aria-label={label} autoComplete={complete} maxLength={120} className={`${box} ${wide ? "col-span-2" : ""}`} />
  );
  return (
    <fieldset>
      <legend className="mb-1.5 font-mono text-xs uppercase tracking-[0.2em] text-forest">Delivery address</legend>
      <div className="grid grid-cols-2 gap-2">
        {field("name", "Café or person", "organization", true)}
        {field("line1", "Street address", "address-line1", true)}
        {field("line2", "Unit or suite (optional)", "address-line2", true)}
        {field("city", "City", "address-level2")}
        {field("state", "State or region", "address-level1")}
        {field("postal", "Postal code", "postal-code")}
        <select value={value.country} onChange={(e) => onChange({ ...value, country: e.target.value })} aria-label="Country" autoComplete="country" className={box}>
          {COUNTRIES.map((c) => (
            <option key={c} value={c}>{names.of(c)}</option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}
