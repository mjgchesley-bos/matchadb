import Link from "@/i18n/Link";

// The tick box a business must check before connecting Stripe or paying. The server records it (terms_accept).
export function AgreeTerms({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm text-ink-muted">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 accent-matcha" />
      <span>
        I agree to the{" "}
        <Link href="/terms#orders" target="_blank" className="font-medium text-forest underline">order and payment terms</Link>
        . {children}
      </span>
    </label>
  );
}
