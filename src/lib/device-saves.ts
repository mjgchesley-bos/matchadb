// Cafés a visitor saved without an account: kept in this browser only, and moved to the account when they sign in (AuthProvider).
const KEY = "mdb-saved-cafes";
const MAX = 200;
export const DEVICE_SAVES_EVENT = "mdb-saved-cafes";

export function deviceSaves(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length < 40) : [];
  } catch {
    return [];
  }
}

/** False when the browser would not keep it (private mode, storage full or off). */
export function setDeviceSaves(ids: string[]): boolean {
  try {
    if (ids.length) localStorage.setItem(KEY, JSON.stringify(ids.slice(0, MAX)));
    else localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(DEVICE_SAVES_EVENT));
    return true;
  } catch {
    return false;
  }
}
