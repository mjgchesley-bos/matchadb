import { createHash } from "node:crypto";
import data from "../../data/blocked-phones.json";

// Numbers we must never show, because their holder told us they are not the café's (see scripts/cafes/weekly/phone_hygiene.py).
// Stored and compared only as hashes of the last 9 digits. This guards every source of a phone on a page: map data, website facts, owner edits.
const BLOCKED = new Set((data as { blocked: { sha256: string }[] }).blocked.map((x) => x.sha256));

export function visiblePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const key = phone.replace(/\D/g, "").slice(-9);
  return BLOCKED.has(createHash("sha256").update(key).digest("hex")) ? null : phone;
}
