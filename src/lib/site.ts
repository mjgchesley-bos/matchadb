// The canonical origin for all absolute URLs (sitemap, robots, canonical
// links, JSON-LD, OG tags). The bare apex domain has a known DNS gap on
// deep links (see project memory), so www is the one guaranteed to resolve
// everywhere -- every generated absolute URL should point here.
export const SITE_URL = "https://www.matchadb.com";
export const SITE_NAME = "MatchaDB";
// MatchaDB's own profiles on other sites, as given by the owner. Listed in the home page's identity data (sameAs) and the footer,
// so search engines and AI assistants can tie the accounts to the site. Add a line when the owner gives a new address.
export const SOCIAL_PROFILES: { label: string; url: string }[] = [{ label: "Instagram", url: "https://www.instagram.com/thematchadb/" }];
// Public contact address shown on /contact and /privacy, as chosen by the
// site owner. Setting NEXT_PUBLIC_CONTACT_EMAIL in Amplify overrides it, e.g.
// to move to a matchadb.com address later.
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "hello@matchadb.com";
