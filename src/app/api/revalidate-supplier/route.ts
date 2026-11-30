import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { LOCALES } from "@/i18n/config";

// After a wholesaler saves their page, refresh that supplier's cached public page right away. The caller must be signed in and own the supplier listing
// (their own token can read their own supplier_owners row; nobody else's).
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_dnmAgCJBuiLfaLYCOmv25w_AMkQd0dS";

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const body = (await req.json().catch(() => ({}))) as { slug?: string };
  const slug = body.slug ?? "";
  if (!auth.startsWith("Bearer ") || !/^[a-z0-9-]{2,80}$/.test(slug)) return Response.json({ ok: false }, { status: 400 });
  const sb = createClient(URL, KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await sb.from("supplier_owners").select("slug").eq("slug", slug).maybeSingle();
  if (!data) return Response.json({ ok: false }, { status: 403 });
  for (const lang of LOCALES) revalidatePath(`/${lang}/wholesale/${slug}`);
  revalidatePath(`/wholesale/${slug}`);
  return Response.json({ ok: true });
}
