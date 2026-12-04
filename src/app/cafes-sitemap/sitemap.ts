import type { MetadataRoute } from "next";
import { getAllCafes, SITEMAP_CHUNK, cafeSitemapCount } from "@/lib/cafes";
import { cafeSlug } from "@/lib/cafe-types";
import { SITE_URL } from "@/lib/site";

// The café pages, 10,000 per file: /cafes-sitemap/sitemap/0.xml, 1.xml, ... (robots.txt lists them all).
// One file with every café was ~6.5 MB; the host refuses to serve a response over 6 MB (HTTP 413), so Google could not read it.
// The English URL is listed for every café; each café page names its other-language versions in its own <head> (hreflang).
// Cafés in Japan also list their Japanese page (2026-12-04): Japan is the largest audience, and with only hreflang to go on
// Google had found about 50 of ~7,000 Japanese café pages, so Japanese searchers were shown the English page.
// That adds ~7,000 lines to the file(s) holding Japan; keep every file under ~5 MB.
// Rendered when asked for, not stored in the build: the build output has a hard size limit on the host.
export const dynamic = "force-dynamic";

export async function generateSitemaps() {
  return Array.from({ length: cafeSitemapCount() }, (_, id) => ({ id }));
}

export default async function sitemap(props: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const id = Number(await props.id);
  return getAllCafes()
    .slice(id * SITEMAP_CHUNK, (id + 1) * SITEMAP_CHUNK)
    .flatMap((c) => {
      const rest = { ...(c.checked ? { lastModified: c.checked } : {}), changeFrequency: "monthly" as const, priority: 0.4 };
      const en = { url: `${SITE_URL}/cafes/${cafeSlug(c)}`, ...rest };
      return c.cc === "JP" ? [en, { url: `${SITE_URL}/ja/cafes/${cafeSlug(c)}`, ...rest }] : [en];
    });
}
