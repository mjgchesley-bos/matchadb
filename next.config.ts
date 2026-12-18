import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Amplify only gives environment variables to the build, not to the running server, so the payment secrets are written into the
  // SERVER bundle here. Only src/lib/pay-server.ts (marked "server-only") reads them, so they never reach a browser.
  env: Object.fromEntries(["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "ORDERS_SERVER_SECRET", "STRIPE_ALLOW_LIVE", "ANTHROPIC_API_KEY"].filter((k) => process.env[k]).map((k) => [k, process.env[k] as string])),
  // The café pages read their state's data file at request time.
  outputFileTracingIncludes: { "/[lang]/cafes/[slug]": ["./data/cafes/**/*"], "/sitemap.xml": ["./data/cafes/**/*"], "/[lang]/cafes": ["./data/cafes/**/*"] },
  // Needed because the root layout lives under the [lang] segment: unmatched URLs get src/app/global-not-found.tsx.
  // cpus: the build prerenders every page in all seven languages; fewer parallel workers keeps it from running out of steam on small machines.
  // serverSourceMaps off: the server bundle's source maps were 41 MB of the deploy, which sits right at Amplify's 220 MB limit.
  experimental: { globalNotFound: true, cpus: 6, serverSourceMaps: false },
  // The site lives at www.matchadb.com. Sign-in keeps its secret handshake in the browser for ONE
  // address, so someone who starts on matchadb.com (no www) would come back from Google as a
  // stranger. Send every apex visit to www first.
  // The café map's data file changes only when the list is rebuilt.
  async headers() {
    const day = [{ key: "Cache-Control", value: "public, max-age=3600, s-maxage=86400" }];
    // the page lists for search engines take seconds of server time to build, so the CDN keeps each for a day
    return [{ source: "/data/:path*", headers: day }, { source: "/sitemap.xml", headers: day }, { source: "/cafes-sitemap/:path*", headers: day }];
  },
  // Languages: English keeps its plain URLs (/browse) and is served from the hidden /en/ folder; the other
  // languages are real prefixes (/ja/browse). Files in public/ and real route handlers (/api, /robots.txt, ...)
  // are matched before this rewrite, so it only ever sees page URLs.
  async rewrites() {
    return {
      // The topics pages live in research/by-topic internally (a folder called "topics" next to the dynamic
      // research/[id] route was matched wrongly in some languages); the public URLs stay /research/topics/...
      beforeFiles: [
        { source: "/research/topics/:path*", destination: "/en/research/by-topic/:path*" },
        { source: "/:lang(ja|ko|zh|es|fr|de)/research/topics/:path*", destination: "/:lang/research/by-topic/:path*" },
      ],
      // cafes-sitemap is the café sitemap files (a dynamic metadata route, which afterFiles rewrites would otherwise swallow).
      afterFiles: [{ source: "/:path((?!(?:en|ja|ko|zh|es|fr|de|cafes-sitemap)(?:/|$)).*)", destination: "/en/:path" }],
      fallback: [],
    };
  },
  async redirects() {
    return [
      // Products that were listed twice: the old address goes to the one that was kept.
      { source: "/products/499", destination: "/products/510", permanent: true },
      { source: "/:lang(ja|ko|zh|es|fr|de)/products/499", destination: "/:lang/products/510", permanent: true },
      { source: "/products/1121", destination: "/products/113", permanent: true },
      { source: "/:lang(ja|ko|zh|es|fr|de)/products/1121", destination: "/:lang/products/113", permanent: true },
      { source: "/en", destination: "/", permanent: true },
      { source: "/en/:path*", destination: "/:path*", permanent: true },
      {
        source: "/:path*",
        has: [{ type: "host", value: "matchadb.com" }],
        destination: "https://www.matchadb.com/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
