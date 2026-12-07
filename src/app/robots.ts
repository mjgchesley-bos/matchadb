import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { LOCALES } from "@/i18n/config";
import { cafeSitemapCount } from "@/lib/cafes";

export default function robots(): MetadataRoute.Robots {
  return {
    // The same rules for everyone, and the AI assistants' crawlers are named so there is no doubt they are welcome: ChatGPT search (OAI-SearchBot),
    // ChatGPT browsing for a user (ChatGPT-User), OpenAI training (GPTBot), Perplexity, Claude, Google's AI (Google-Extended), Bing and Apple.
    rules: ["*", "OAI-SearchBot", "ChatGPT-User", "GPTBot", "PerplexityBot", "Perplexity-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "Google-Extended", "bingbot", "Applebot", "Applebot-Extended"].map((userAgent) => ({
      userAgent,
      allow: "/",
      // /research?q=… search-result pages (about 8,000 seen by Google, all pointing at /research as canonical) only waste its crawl, so they are skipped (2026-12-07)
      disallow: ["/account", "/admin", "/messages", "/orders", "/dashboard", "/api/", "/research?q=", ...LOCALES.filter((l) => l !== "en").flatMap((l) => [`/${l}/account`, `/${l}/admin`, `/${l}/messages`, `/${l}/orders`, `/${l}/dashboard`, `/${l}/research?q=`])],
    })),
    sitemap: [`${SITE_URL}/sitemap.xml`, ...Array.from({ length: cafeSitemapCount() }, (_, i) => `${SITE_URL}/cafes-sitemap/sitemap/${i}.xml`)],
  };
}
