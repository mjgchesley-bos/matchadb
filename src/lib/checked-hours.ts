// Opening hours read on a café's own website during the 2026-12-13 deep dive on the most-seen café pages, as written there.
// Used only when no other source has hours for the café.
import data from "../../data/checked-hours.json";

export const checkedHours = (id: string): { h: string[]; u: string; d: string; c?: string } | null =>
  (data as Record<string, { h: string[]; u: string; d: string }>)[id] ?? null;
