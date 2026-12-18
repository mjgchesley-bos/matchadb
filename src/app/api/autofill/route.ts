import { createClient } from "@supabase/supabase-js";
import { safeFetch } from "@/lib/safe-fetch";
import { findMedia, type SiteMedia } from "@/lib/site-media";
import { cleanFound, MODEL, PROMPT, socialLinks, toolFor, type Kind } from "@/lib/ai-fill";

// "Auto fill with Claude" for the wholesaler and café dashboards. The caller must be signed in and own the listing. Inputs: any files (PDF, picture,
// Word, Excel, CSV, text), a website (its home page plus a few about / menu / wholesale / contact pages), and social profile links (filled into the links
// without being read: those sites don't allow automated reading). Claude reads the material and returns suggestions; nothing is saved here. Files are read
// in memory and not stored. The material is sent to Anthropic's API to be read, and nowhere else.
export const runtime = "nodejs";
export const maxDuration = 60;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_dnmAgCJBuiLfaLYCOmv25w_AMkQd0dS";
const MAX_FILES = 4_000_000;    // the host limits a request body to about 4.5 MB, all files together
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

// Page text with each link written as "text (address)", so the reader can find the business's own social, order and booking links.
const toText = (h: string) =>
  h.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<a\s[^>]*href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, inner: string) => ` ${inner.replace(/<[^>]+>/g, " ").trim()} (${href}) `)
    .replace(/<\/(p|div|li|tr|h\d|br|section)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();

const PAGE_WORDS = /about|story|our-|wholesale|bulk|trade|b2b|menu|drink|contact|visit|hours|location|find-us|shop|products?|catalog|order|faq|shipping|private-label/i;
const SKIP = /\.(jpe?g|png|gif|webp|svg|css|js|zip|mp4)(\?|$)|cart|checkout|login|account|privacy|terms|cookie|blog\/|\/tag\//i;

type Block = { type: "text"; text: string } | { type: "document" | "image"; source: { type: "base64"; media_type: string; data: string } };

async function readSite(start: string): Promise<{ text: string; pages: number; media: SiteMedia[] } | null> {
  const home = await safeFetch(start, "text/html", 2_000_000);
  if (!home) return null;
  const html = home.body.toString("utf8");
  const base = new URL(home.url);
  const found = new Map<string, number>();
  const media = new Map<string, SiteMedia>();
  findMedia(html, base, media);
  for (const m of html.matchAll(/<a\s[^>]*href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u: URL;
    try { u = new URL(m[1], base); } catch { continue; }
    if (u.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "") || u.href === base.href || SKIP.test(u.href)) continue;
    u.hash = "";
    const label = m[2].replace(/<[^>]+>/g, " ");
    if (PAGE_WORDS.test(u.pathname) || PAGE_WORDS.test(label)) found.set(u.href, (found.get(u.href) ?? 0) + 1);
  }
  const extra = [...found.keys()].slice(0, 4);
  let text = `Page: ${base.href}\n${toText(html)}`;
  let pages = 1;
  for (const href of extra) {
    const p = await safeFetch(href, "text/html", 2_000_000);
    if (!p) continue;
    findMedia(p.body.toString("utf8"), new URL(p.url), media);
    text += `\n\n---\nPage: ${p.url}\n${toText(p.body.toString("utf8"))}`;
    pages++;
    if (text.length > MAX_TEXT) break;
  }
  return { text: text.slice(0, MAX_TEXT), pages, media: [...media.values()] };
}

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return Response.json({ ok: false }, { status: 401 });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return Response.json({ ok: false, error: "Auto fill isn't switched on yet. You can type your details in for now." });

  let form: FormData;
  try { form = await req.formData(); } catch { return Response.json({ ok: false }, { status: 400 }); }
  const kind: Kind = form.get("kind") === "cafe" ? "cafe" : "supplier";
  const id = String(form.get("id") ?? "");
  if (!(kind === "cafe" ? /^([0-9a-f]{10}|fsq[0-9a-f]{7})$/ : /^[a-z0-9-]{2,80}$/).test(id)) return Response.json({ ok: false }, { status: 400 });
  const sb = createClient(URL_, KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: owner } = kind === "cafe" ? await sb.from("cafe_owners").select("cafe_id").eq("cafe_id", id).maybeSingle() : await sb.from("supplier_owners").select("slug").eq("slug", id).maybeSingle();
  const { data: who } = await sb.auth.getUser(auth.slice(7));
  if (!owner || !who.user) return Response.json({ ok: false }, { status: 403 });
  if (tooMany(who.user.id)) return Response.json({ ok: false, error: "You've used Auto fill a lot this hour. Please try again a little later." }, { status: 429 });

  const blocks: Block[] = [];
  const notes: string[] = [];
  const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 5);
  const website = String(form.get("website") ?? "").trim();
  const social = socialLinks(kind, String(form.get("social") ?? "").split(/\r?\n/));
  if (files.reduce((n, f) => n + f.size, 0) > MAX_FILES) return Response.json({ ok: false, error: "Those files are over 4 MB together. Please upload fewer or smaller ones." });
  if (!files.length && !website && !Object.keys(social.links).length) return Response.json({ ok: false, error: "Add a website, a file or a social link first." }, { status: 400 });

  for (const file of files) {
    try {
      const buf = Buffer.from(await file.arrayBuffer());
      const name = file.name.toLowerCase();
      const type = (file.type || "").toLowerCase();
      if (buf.subarray(0, 4).toString() === "%PDF" || type === "application/pdf") {
        blocks.push({ type: "text", text: `File: ${file.name}` }, { type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } });
      } else if (/^image\/(jpeg|png|webp|gif)$/.test(type) || /\.(jpe?g|png|webp|gif)$/.test(name)) {
        const mt = /png/.test(type + name) ? "image/png" : /webp/.test(type + name) ? "image/webp" : /gif/.test(type + name) ? "image/gif" : "image/jpeg";
        blocks.push({ type: "text", text: `File: ${file.name}` }, { type: "image", source: { type: "base64", media_type: mt, data: buf.toString("base64") } });
      } else if (/\.docx$/.test(name)) {
        const mammoth = await import("mammoth");
        blocks.push({ type: "text", text: `File: ${file.name}\n${(await mammoth.extractRawText({ buffer: buf })).value.slice(0, MAX_TEXT)}` });
      } else if (/\.xlsx$/.test(name)) {
        const { default: readXlsx } = await import("read-excel-file/node");
        const sheets = await readXlsx(buf);
        blocks.push({ type: "text", text: `File: ${file.name}\n${sheets.map((s) => `Sheet: ${s.sheet}\n${s.data.map((r) => r.map((c) => (c == null ? "" : String(c))).join(" | ")).join("\n")}`).join("\n\n").slice(0, MAX_TEXT)}` });
      } else if (/\.(csv|tsv|txt|md|html?|json)$/.test(name) || /^text\//.test(type)) {
        const t = buf.toString("utf8");
        blocks.push({ type: "text", text: `File: ${file.name}\n${(/\.html?$/.test(name) ? toText(t) : t).slice(0, MAX_TEXT)}` });
      } else {
        notes.push(`${file.name}: we can read PDF, pictures (JPG, PNG, WebP), Word (.docx), Excel (.xlsx), CSV and text. For old .doc and .xls files, save them as .docx or .xlsx first.`);
      }
    } catch { notes.push(`${file.name}: we couldn't open it. It may be damaged or password-protected.`); }
  }

  let siteUrl: string | null = null;
  let media: SiteMedia[] = [];
  if (website) {
    try {
      const u = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
      u.protocol = "https:";
      const site = await readSite(u.href);
      if (site) { blocks.push({ type: "text", text: site.text }); siteUrl = u.href; media = site.media; notes.push(`Read ${site.pages} page${site.pages === 1 ? "" : "s"} of ${u.hostname.replace(/^www\./, "")}.`); }
      else notes.push(`We couldn't read ${u.hostname}. The site may not allow automatic reading; you can upload its pages as a PDF instead.`);
    } catch { notes.push("The website address doesn't look right."); }
  }
  if (social.skipped.length) notes.push(`Not a profile we recognise, so left out: ${social.skipped.slice(0, 3).join(", ")}.`);
  if (Object.keys(social.links).length) notes.push("Social profiles are filled into your links only; those sites don't allow us to read their pages.");

  let found = {} as ReturnType<typeof cleanFound>;
  if (blocks.length) {
    let res: Response;
    try {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: MODEL, max_tokens: 6000, system: PROMPT[kind], tools: [toolFor(kind)], tool_choice: { type: "tool", name: "fill_profile" }, messages: [{ role: "user", content: [...blocks, { type: "text", text: "Fill in the profile from this material." }] }] }),
        signal: AbortSignal.timeout(55_000),
      });
    } catch { return Response.json({ ok: false, error: "Reading took too long. Please try fewer or smaller files.", notes }); }
    if (!res.ok) return Response.json({ ok: false, error: "We couldn't read that just now. Please try again in a minute.", notes });
    const out = (await res.json().catch(() => null)) as { content?: { type: string; input?: unknown }[] } | null;
    found = cleanFound(kind, out?.content?.find((c) => c.type === "tool_use")?.input);
  }
  // typed or pasted by the owner, so filled in as given
  if (Object.keys(social.links).length) found.links = { ...(found.links ?? {}), ...social.links };
  if (siteUrl && !found.website_url) found.website_url = siteUrl;
  if (!Object.keys(found).length && !media.length) return Response.json({ ok: false, error: "We found no business details there.", notes });
  return Response.json({ ok: true, found, notes, media });
}
