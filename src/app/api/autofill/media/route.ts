import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { safeFetch } from "@/lib/safe-fetch";

// Saves pictures and videos from the owner's own website, ones they ticked in "Auto fill with Claude", as their own uploads (their folder of the
// cafe-media bucket, plus a row in their photo gallery, or as their logo / cover). The caller must be signed in, own the listing and confirm they have
// the right to use the files. Same safe fetch as the reader: https only, no private addresses, robots.txt honoured. Pictures are resized; videos are
// kept as they are, up to 25 MB each.
export const runtime = "nodejs";
export const maxDuration = 60;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_dnmAgCJBuiLfaLYCOmv25w_AMkQd0dS";
type Item = { url: string; kind: "image" | "video"; role?: "gallery" | "cover" | "logo" };

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const body = (await req.json().catch(() => ({}))) as { kind?: string; id?: string; confirm?: boolean; items?: Item[] };
  const cafe = body.kind === "cafe";
  const id = body.id ?? "";
  if (!auth.startsWith("Bearer ") || !body.confirm || !Array.isArray(body.items) || !body.items.length || body.items.length > 4) return Response.json({ ok: false }, { status: 400 });
  if (!(cafe ? /^([0-9a-f]{10}|fsq[0-9a-f]{7})$/ : /^[a-z0-9-]{2,80}$/).test(id)) return Response.json({ ok: false }, { status: 400 });
  const sb = createClient(URL_, KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: owner } = cafe ? await sb.from("cafe_owners").select("cafe_id").eq("cafe_id", id).maybeSingle() : await sb.from("supplier_owners").select("slug").eq("slug", id).maybeSingle();
  if (!owner) return Response.json({ ok: false }, { status: 403 });

  const table = cafe ? "cafe_photos" : "supplier_photos";
  const idCol = cafe ? "cafe_id" : "slug";
  const pages = cafe ? "cafe_pages" : "supplier_pages";
  const { count } = await sb.from(table).select("id", { count: "exact", head: true }).eq(idCol, id);
  let room = 16 - (count ?? 0);
  let sort = count ?? 0;
  const saved: { url: string; role: string; path: string; kind: string }[] = [];
  const failed: string[] = [];
  for (const it of body.items) {
    try {
      const role = it.role === "cover" || it.role === "logo" ? it.role : "gallery";
      if (role === "gallery" && room <= 0) { failed.push(it.url); continue; }
      const video = it.kind === "video";
      const got = await safeFetch(it.url, video ? "video/mp4,video/webm,video/*" : "image/*", video ? 25_000_000 : 10_000_000, video ? /^video\/(mp4|webm|quicktime)/ : /^image\/(jpeg|png|webp|gif)/);
      if (!got) { failed.push(it.url); continue; }
      let data: Buffer = got.body;
      let ext: string, type: string;
      if (video) { type = got.type.startsWith("video/webm") ? "video/webm" : got.type.startsWith("video/quicktime") ? "video/quicktime" : "video/mp4"; ext = type === "video/webm" ? "webm" : type === "video/quicktime" ? "mov" : "mp4"; }
      else if (role === "logo") { data = await sharp(got.body).rotate().resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true }).png().toBuffer(); ext = "png"; type = "image/png"; }
      else { data = await sharp(got.body).rotate().resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(); ext = "webp"; type = "image/webp"; }
      const path = `${id}/web-${Date.now().toString(36)}-${saved.length}${Math.random().toString(36).slice(2, 5)}.${ext}`;
      const up = await sb.storage.from("cafe-media").upload(path, data, { contentType: type, upsert: false });
      if (up.error) { failed.push(it.url); continue; }
      if (video || role === "gallery") {
        const ins = await sb.from(table).insert({ [idCol]: id, path, sort: sort++ } as never);
        if (ins.error) { await sb.storage.from("cafe-media").remove([path]); failed.push(it.url); continue; }
        room--;
      } else {
        const col = role === "logo" ? "logo_path" : "cover_path";
        const up2 = await sb.from(pages).upsert({ [idCol]: id, [col]: path } as never, { onConflict: idCol });
        if (up2.error) { await sb.storage.from("cafe-media").remove([path]); failed.push(it.url); continue; }
      }
      saved.push({ url: it.url, role: video ? "gallery" : role, path, kind: it.kind });
    } catch { failed.push(it.url); }
  }
  return Response.json({ ok: true, saved, failed });
}
