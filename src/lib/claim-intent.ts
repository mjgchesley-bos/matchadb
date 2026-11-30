// A visitor who pressed "Are you the owner?" while signed out: remembered briefly so the claim is sent after sign-in,
// and so the "Which describes you?" box stays out of the way (they have already said).
export const CLAIM_KEY = "mdb-claim-cafe";

// Someone signing up to claim a café sees only the thank-you message: no "Create a username" box on top of it
// (the flag is AuthProvider's; they can pick a name later under My matcha).
export function skipNamePrompt(): void {
  try {
    sessionStorage.removeItem("mdb-name-prompt");
  } catch {}
}

// One value for either kind of claim: a café id or a wholesale listing slug.
export const claimId = (kind: "cafe" | "wholesale", id: string) => `${kind}:${id}`;

export function pendingClaim(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAIM_KEY) ?? "null") as { id?: string; at?: number } | null;
    return v?.id && v.at && Date.now() - v.at < 15 * 60 * 1000 ? v.id : null;
  } catch {
    return null;
  }
}
