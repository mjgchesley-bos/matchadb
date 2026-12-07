import { getAllCafes } from "@/lib/cafes";
import { norm } from "@/lib/cafe-search";

// "Let's find your café": every word typed must appear in the café's name or town, so "blue door austin" works. Public map data only.
export async function GET(req: Request) {
  const words = norm((new URL(req.url).searchParams.get("q") ?? "").slice(0, 80)).split(" ").filter(Boolean);
  if (words.join("").length < 3) return Response.json([]);
  const hits: { id: string; name: string; city: string; state: string; cc: string; rank: number }[] = [];
  for (const c of getAllCafes()) {
    const name = norm(c.name);
    const all = `${name} ${norm(c.city)}`;
    if (!words.every((w) => all.includes(w))) continue;
    hits.push({ id: c.id, name: c.name, city: c.city, state: c.state ?? "", cc: c.cc ?? "US", rank: (name.startsWith(words[0]) ? 0 : 1) + name.length / 1000 });
  }
  hits.sort((a, b) => a.rank - b.rank);
  return Response.json(hits.slice(0, 8).map(({ id, name, city, state, cc }) => ({ id, name, place: [city, cc === "US" ? state : cc].filter(Boolean).join(", ") })), {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
