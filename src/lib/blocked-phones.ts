import { createHash } from "node:crypto";
import blocked from "../../data/blocked-phones.json";
import verified from "../../data/verified-facts.json";

// Which phone numbers a page may show. Compared only as hashes of the last 9 digits.
//  - Blocked: someone told us the number is theirs, not the café's. Never shown, from any source (scripts/cafes/weekly/phone_hygiene.py).
//  - Verified (owner rule 2026-11-30): a number from map data or a website is shown only if the café shows it to customers, visible on its
//    own site (scripts/cafes/weekly/verify_facts.py). Numbers found only in page code do not count. A verified owner's own entry is theirs to publish.
const BLOCKED = new Set((blocked as { blocked: { sha256: string }[] }).blocked.map((x) => x.sha256));
export type VerifiedFacts = { h?: string[]; o?: number; x?: number; s?: string[] };
const VERIFIED = verified as unknown as Record<string, VerifiedFacts>;
export const verifiedFacts = (cafeId: string): VerifiedFacts => VERIFIED[cafeId] ?? {};
const hash = (phone: string) => createHash("sha256").update(phone.replace(/\D/g, "").slice(-9)).digest("hex");

// For numbers a café's verified owner typed in themselves.
export function visiblePhone(phone: string | null | undefined): string | null {
  return phone && !BLOCKED.has(hash(phone)) ? phone : null;
}

// For every other source: only what the café itself shows its customers.
export function publishedPhone(cafeId: string, phone: string | null | undefined): string | null {
  const p = visiblePhone(phone);
  return p && VERIFIED[cafeId]?.h?.includes(hash(p)) ? p : null;
}
