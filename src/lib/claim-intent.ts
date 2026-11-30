// A visitor who pressed "Claim this café" while signed out: remembered briefly so the claim is sent after sign-in,
// and so the "Which describes you?" box stays out of the way (they have already said).
export const CLAIM_KEY = "mdb-claim-cafe";

export function pendingClaim(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAIM_KEY) ?? "null") as { id?: string; at?: number } | null;
    return v?.id && v.at && Date.now() - v.at < 15 * 60 * 1000 ? v.id : null;
  } catch {
    return null;
  }
}
