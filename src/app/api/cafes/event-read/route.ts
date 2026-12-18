import { createClient } from "@supabase/supabase-js";
import { safeFetch } from "@/lib/safe-fetch";
import { parseEventHtml, parseEventText, type EventSuggestion } from "@/lib/event-read";

// "Fill in from a link or a file" for a café owner's event form. The caller must be signed in and own the café. A link is fetched with a plain GET,
// honest user agent, robots.txt honoured, https only, never a private or local address (checked again after every redirect). A PDF is one the owner
// just uploaded to their own folder of the public event bucket. Pictures and videos are attached, not read. Returns suggestions only: the owner
// checks every field before anything is saved.
export const runtime = "nodejs";
export const maxDuration = 30;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_dnmAgCJBuiLfaLYCOmv25w_AMkQd0dS";
const MAX = 3_000_000;

const fetchSafe = (u: string) => safeFetch(u, "text/html,application/pdf", MAX);

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const body = (await req.json().catch(() => ({}))) as { cafeId?: string; url?: string; path?: string };
  const id = body.cafeId ?? "";
  if (!auth.startsWith("Bearer ") || !/^([0-9a-f]{10}|fsq[0-9a-f]{7})$/.test(id)) return Response.json({ ok: false }, { status: 400 });
  const sb = createClient(URL_, KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await sb.from("cafe_owners").select("cafe_id").eq("cafe_id", id).maybeSingle();
  if (!data) return Response.json({ ok: false }, { status: 403 });

  let raw: { type: string; body: Buffer } | null = null;
  let source = "";
  try {
    if (body.path) {
      if (!body.path.startsWith(`${id}/`) || !/^[\w./-]{3,200}$/.test(body.path) || body.path.includes("..") || !body.path.endsWith(".pdf")) return Response.json({ ok: false, error: "That file can't be read." }, { status: 400 });
      const r = await fetch(`${URL_}/storage/v1/object/public/cafe-event-media/${body.path}`, { signal: AbortSignal.timeout(10000) });
      if (r.ok) { const b = Buffer.from(await r.arrayBuffer()); if (b.length <= 8_000_000) raw = { type: "application/pdf", body: b }; }
      source = "your PDF";
    } else if (body.url) {
      let u: URL;
      try { u = new URL(body.url.trim()); } catch { return Response.json({ ok: false, error: "That doesn't look like a web address." }, { status: 400 }); }
      raw = await fetchSafe(u.href);
      source = u.hostname.replace(/^www\./, "");
    }
  } catch { raw = null; }
  if (!raw) return Response.json({ ok: false, error: "We couldn't read that. The site may not allow automatic reading. You can type the details instead." });

  let found: EventSuggestion = {};
  if (/pdf/.test(raw.type) || raw.body.subarray(0, 4).toString() === "%PDF") {
    try {
      // the PDF reader needs the Iterator global that older Node versions lack; an empty class is enough for it to load
      const g = globalThis as { Iterator?: unknown };
      if (typeof g.Iterator === "undefined") g.Iterator = class {};
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(raw.body));
      const { text } = await extractText(pdf, { mergePages: true });
      found = parseEventText(Array.isArray(text) ? text.join("\n") : text);
    } catch { return Response.json({ ok: false, error: "We couldn't read text in that PDF. If it is a picture of a flyer, type the details instead." }); }
  } else {
    found = parseEventHtml(raw.body.toString("utf8"), body.url ?? "");
  }
  if (!Object.keys(found).length) return Response.json({ ok: false, error: "We found no event details there. You can type them instead." });
  return Response.json({ ok: true, source, found });
}
