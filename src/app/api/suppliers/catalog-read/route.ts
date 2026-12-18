import { createClient } from "@supabase/supabase-js";
import { safeFetch } from "@/lib/safe-fetch";
import { cleanFound, MODEL, PROMPT, TOOL } from "@/lib/catalog-read";

// "Read my catalogue" for a wholesaler: any file (PDF, picture, Word, Excel, CSV, text, web page) or a link. The caller must be signed in and own the
// supplier listing. Claude reads it and returns suggested profile fields and products; nothing is saved here. Files are read in memory and not stored.
// The file or page text is sent to Anthropic's API to be read, and nowhere else.
export const runtime = "nodejs";
export const maxDuration = 60;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_dnmAgCJBuiLfaLYCOmv25w_AMkQd0dS";
const MAX_FILE = 4_000_000;     // the host limits a request body to about 4.5 MB
const MAX_TEXT = 120_000;

// Best-effort limit of 12 reads an hour per owner (resets when the server restarts).
const hits = new Map<string, number[]>();
const tooMany = (uid: string) => {
  const now = Date.now();
  const list = (hits.get(uid) ?? []).filter((t) => now - t < 3_600_000);
  if (list.length >= 12) return true;
  list.push(now);
  hits.set(uid, list);
  return false;
};

const stripHtml = (h: string) =>
  h.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<\/(p|div|li|tr|h\d|br)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();

type Block = { type: "text"; text: string } | { type: "document" | "image"; source: { type: "base64"; media_type: string; data: string } };

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return Response.json({ ok: false }, { status: 401 });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return Response.json({ ok: false, error: "Reading files isn't switched on yet. You can type your details in for now." });

  let form: FormData;
  try { form = await req.formData(); } catch { return Response.json({ ok: false }, { status: 400 }); }
  const slug = String(form.get("slug") ?? "");
  if (!/^[a-z0-9-]{2,80}$/.test(slug)) return Response.json({ ok: false }, { status: 400 });
  const sb = createClient(URL_, KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: owner } = await sb.from("supplier_owners").select("slug").eq("slug", slug).maybeSingle();
  const { data: who } = await sb.auth.getUser(auth.slice(7));
  if (!owner || !who.user) return Response.json({ ok: false }, { status: 403 });
  if (tooMany(who.user.id)) return Response.json({ ok: false, error: "You've read a lot of files this hour. Please try again a little later." }, { status: 429 });

  const blocks: Block[] = [];
  const file = form.get("file");
  const link = String(form.get("url") ?? "").trim();
  try {
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_FILE) return Response.json({ ok: false, error: "That file is over 4 MB. Please upload a smaller one or split it." });
      const buf = Buffer.from(await file.arrayBuffer());
      const name = file.name.toLowerCase();
      const type = (file.type || "").toLowerCase();
      if (buf.subarray(0, 4).toString() === "%PDF" || type === "application/pdf") {
        blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } });
      } else if (/^image\/(jpeg|png|webp|gif)$/.test(type) || /\.(jpe?g|png|webp|gif)$/.test(name)) {
        const mt = /png/.test(type + name) ? "image/png" : /webp/.test(type + name) ? "image/webp" : /gif/.test(type + name) ? "image/gif" : "image/jpeg";
        blocks.push({ type: "image", source: { type: "base64", media_type: mt, data: buf.toString("base64") } });
      } else if (/\.docx$/.test(name)) {
        const mammoth = await import("mammoth");
        blocks.push({ type: "text", text: (await mammoth.extractRawText({ buffer: buf })).value.slice(0, MAX_TEXT) });
      } else if (/\.(xlsx)$/.test(name)) {
        const { default: readXlsx } = await import("read-excel-file/node");
        const sheets = await readXlsx(buf);
        blocks.push({ type: "text", text: sheets.map((s) => `Sheet: ${s.sheet}\n${s.data.map((r) => r.map((c) => (c == null ? "" : String(c))).join(" | ")).join("\n")}`).join("\n\n").slice(0, MAX_TEXT) });
      } else if (/\.(csv|tsv|txt|md|html?|json)$/.test(name) || /^text\//.test(type)) {
        const t = buf.toString("utf8");
        blocks.push({ type: "text", text: (/\.html?$/.test(name) ? stripHtml(t) : t).slice(0, MAX_TEXT) });
      } else {
        return Response.json({ ok: false, error: "We can read PDF, pictures (JPG, PNG, WebP), Word (.docx), Excel (.xlsx), CSV, text and web pages. Old .doc and .xls files: please save them as .docx or .xlsx first." });
      }
    } else if (link) {
      let u: URL;
      try { u = new URL(link); } catch { return Response.json({ ok: false, error: "That doesn't look like a web address." }); }
      const got = await safeFetch(u.href, "text/html,application/pdf", MAX_FILE);
      if (!got) return Response.json({ ok: false, error: "We couldn't read that address. The site may not allow automatic reading; you can download the file and upload it here instead." });
      if (got.body.subarray(0, 4).toString() === "%PDF") blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: got.body.toString("base64") } });
      else blocks.push({ type: "text", text: stripHtml(got.body.toString("utf8")).slice(0, MAX_TEXT) });
    } else {
      return Response.json({ ok: false, error: "Choose a file or paste a link." }, { status: 400 });
    }
  } catch { return Response.json({ ok: false, error: "We couldn't open that file. It may be damaged or password-protected." }); }
  if (blocks.length === 1 && blocks[0].type === "text" && blocks[0].text.trim().length < 20) return Response.json({ ok: false, error: "That file has no readable text in it." });

  let res: Response;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 6000, system: PROMPT, tools: [TOOL], tool_choice: { type: "tool", name: TOOL.name }, messages: [{ role: "user", content: [...blocks, { type: "text", text: "Fill in the profile from this document." }] }] }),
      signal: AbortSignal.timeout(55_000),
    });
  } catch { return Response.json({ ok: false, error: "Reading took too long. Please try a smaller file." }); }
  if (!res.ok) return Response.json({ ok: false, error: "We couldn't read that file just now. Please try again in a minute." });
  const out = (await res.json().catch(() => null)) as { content?: { type: string; input?: unknown }[] } | null;
  const use = out?.content?.find((c) => c.type === "tool_use");
  const found = cleanFound(use?.input);
  if (!Object.keys(found).length) return Response.json({ ok: false, error: "We found no business details in that file." });
  return Response.json({ ok: true, found });
}
