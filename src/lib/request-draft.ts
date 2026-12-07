// A request written while signed out: kept for a short while so it sends itself after sign-in (RequestResume), and so the
// first-time sign-up boxes stay out of the way.
export type RequestKind = "quote" | "sample" | "message";
export type Buyer = { cafeId: string | null; business: string; website: string };
export type RequestDraft = { suppliers: { slug: string; name: string }[]; kind: RequestKind; text: string; name: string; place: string; buyer: Buyer | null; at: number };

const KEY = "mdb-request-draft";

export function saveDraft(d: Omit<RequestDraft, "at">): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...d, at: Date.now() }));
  } catch { /* they can press Send again once signed in */ }
}

export function readDraft(): RequestDraft | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "null") as RequestDraft | null;
    return d?.text && d.suppliers?.length && Date.now() - d.at < 30 * 60 * 1000 ? d : null;
  } catch {
    return null;
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(KEY);
  } catch { /* ignore */ }
}
