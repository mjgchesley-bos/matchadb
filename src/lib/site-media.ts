// Pictures and videos found on a business's own web pages, offered to the owner as suggestions (never saved without their say-so).
export type SiteMedia = { url: string; kind: "image" | "video"; hint?: "logo"; alt?: string };

const BAD = /sprite|icon|favicon|pixel|spacer|blank|loader|spinner|avatar|emoji|payment|badge|flag|arrow|chevron|star|rating|tracking|facebook|instagram|twitter|tiktok|youtube|linkedin|whatsapp|wechat|pinterest|threads|social|yelp|tripadvisor|google|visa|mastercard|paypal|placeholder|1x1/i;
const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(1).find((x) => x !== undefined);

function biggest(srcset: string): string | null {
  let best: [number, string] | null = null;
  for (const part of srcset.split(",")) {
    const [u, d] = part.trim().split(/\s+/);
    if (!u) continue;
    const w = d ? parseFloat(d) : 1;
    if (!best || w > best[0]) best = [w, u];
  }
  return best?.[1] ?? null;
}

export function findMedia(html: string, base: URL, into: Map<string, SiteMedia>, max = { image: 30, video: 4 }): void {
  const add = (raw: string | null | undefined, kind: "image" | "video", extra: Partial<SiteMedia> = {}) => {
    if (!raw || /^(data|blob|javascript):/i.test(raw)) return;
    let u: URL;
    try { u = new URL(raw.trim(), base); } catch { return; }
    if (u.protocol !== "https:" && u.protocol !== "http:") return;
    u.protocol = "https:";
    u.hash = "";
    const path = u.pathname.toLowerCase();
    if (kind === "image" && (/\.(svg|ico)$/.test(path) || (BAD.test(path) && extra.hint !== "logo"))) return;
    if (kind === "video" && !/\.(mp4|webm|mov)$/.test(path)) return;
    const key = `${u.hostname}${u.pathname}`;
    if (into.has(key)) { if (extra.hint && !into.get(key)!.hint) into.get(key)!.hint = extra.hint; return; }
    const have = [...into.values()].filter((m) => m.kind === kind).length;
    if (have >= max[kind]) return;
    into.set(key, { url: u.href, kind, ...extra });
  };
  for (const m of html.matchAll(/<meta\s[^>]*>/gi)) {
    const p = attr(m[0], "property") ?? attr(m[0], "name") ?? "";
    if (/^(og:image|twitter:image)(:src)?$/i.test(p)) add(attr(m[0], "content"), "image");
    if (/^og:video(:url|:secure_url)?$/i.test(p)) add(attr(m[0], "content"), "video");
  }
  for (const m of html.matchAll(/<link\s[^>]*rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*>/gi)) add(attr(m[0], "href"), "image", { hint: "logo" });
  for (const m of html.matchAll(/<img\s[^>]*>/gi)) {
    const tag = m[0];
    const w = Number(attr(tag, "width")), h = Number(attr(tag, "height"));
    if ((w && w < 200) || (h && h < 120)) continue;
    const src = (attr(tag, "srcset") && biggest(attr(tag, "srcset")!)) || (attr(tag, "data-srcset") && biggest(attr(tag, "data-srcset")!)) || attr(tag, "data-src") || attr(tag, "src");
    const alt = attr(tag, "alt")?.trim();
    const isLogo = /logo/i.test(`${alt ?? ""} ${src ?? ""} ${attr(tag, "class") ?? ""}`);
    add(src, "image", { ...(isLogo ? { hint: "logo" as const } : {}), ...(alt ? { alt: alt.slice(0, 80) } : {}) });
  }
  for (const m of html.matchAll(/<(video|source)\s[^>]*>/gi)) add(attr(m[0], "src"), "video");
}
