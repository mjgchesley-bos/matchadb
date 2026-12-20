// A wholesaler types a tracking number, sometimes with the carrier ("DHL 1234567890", "EMS EE123456789JP"). We pull out the number
// and link to 17TRACK, a public tracker that recognises the carrier by itself (Japan Post, Yamato, DHL, FedEx, UPS, USPS and
// thousands more). Nothing but the parcel number goes in the link. Returns null when no tracking number can be found.
export function trackingNumber(text: string | null | undefined): string | null {
  const tokens = (text ?? "").toUpperCase().match(/[A-Z0-9][A-Z0-9-]{7,29}/g) ?? [];
  const withDigits = tokens.filter((t) => /\d{6,}/.test(t.replace(/-/g, "")));
  return withDigits.sort((a, b) => b.length - a.length)[0]?.replace(/-/g, "") ?? null;
}
export const trackingUrl = (num: string) => `https://t.17track.net/en#nums=${encodeURIComponent(num)}`;
