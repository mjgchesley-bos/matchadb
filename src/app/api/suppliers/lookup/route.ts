import { SUPPLIERS } from "@/lib/suppliers";

// Name and website for a few supplier slugs (the supplier editor needs the name of the listing the account owns). The directory is public.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  // ?all=1: the whole directory (slug and name), for staff linking a wholesaler account to its listing.
  if (q.get("all") === "1") return Response.json(SUPPLIERS.map((s) => ({ slug: s.slug, name: s.name, website: s.website })), { headers: { "Cache-Control": "public, max-age=300" } });
  const raw = q.get("slugs") ?? "";
  const slugs = new Set(raw.split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{2,80}$/.test(s)).slice(0, 50));
  const items = SUPPLIERS.filter((s) => slugs.has(s.slug)).map((s) => ({ slug: s.slug, name: s.name, website: s.website, catalog: !!s.catalog?.length || s.brands.length > 0, details: !!s.profile }));
  return Response.json(items, { headers: { "Cache-Control": "public, max-age=300" } });
}
