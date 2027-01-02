// Mapbox bills every map that starts. Crawlers and automated browsers that run the page's JavaScript should not start one.
export function isBot(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.webdriver === true || /bot|crawl|spider|slurp|headless|lighthouse|facebookexternalhit/i.test(navigator.userAgent);
}
