"use client";

import { useState } from "react";

const SITE = "https://www.matchadb.com";
const STYLES = [
  { id: "cream", label: "Cream", file: "/badges/listed-on-matchadb.svg" },
  { id: "green", label: "Green", file: "/badges/listed-on-matchadb-green.svg" },
] as const;

// The badge page's working part: pick a colour, optionally paste your own MatchaDB page address, copy the HTML.
// The link only ever points at matchadb.com: any other address is ignored and the home page is used.
export function BadgeCode() {
  const [style, setStyle] = useState<(typeof STYLES)[number]["id"]>("cream");
  const [page, setPage] = useState("");
  const [copied, setCopied] = useState(false);

  const s = STYLES.find((x) => x.id === style)!;
  const typed = page.trim();
  const ok = /^https:\/\/(www\.)?matchadb\.com\/[^\s"<>]*$/.test(typed);
  const href = ok ? typed : SITE;
  const code = `<a href="${href}" target="_blank" rel="noopener"><img src="${SITE}${s.file}" alt="Listed on MatchaDB, the matcha café map" width="200" height="56"></a>`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const el = document.createElement("textarea");
      el.value = code;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="not-prose mt-4 flex flex-col gap-5">
      <fieldset>
        <legend className="text-sm font-medium text-ink">Colour</legend>
        <div className="mt-2 flex flex-wrap gap-4">
          {STYLES.map((x) => (
            <label key={x.id} className={`flex cursor-pointer flex-col items-start gap-2 rounded-sm border p-3 ${style === x.id ? "border-matcha" : "border-line"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={x.file} alt={`Listed on MatchaDB badge, ${x.label.toLowerCase()}`} width={200} height={56} />
              <span className="flex items-center gap-2 text-sm text-ink">
                <input type="radio" name="badge-style" checked={style === x.id} onChange={() => setStyle(x.id)} />
                {x.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-ink">Your page on MatchaDB (optional)</span>
        <input
          type="url"
          inputMode="url"
          value={page}
          onChange={(e) => setPage(e.target.value)}
          placeholder="https://www.matchadb.com/cafes/your-cafe"
          className="rounded-sm border border-line bg-paper px-3 py-2 text-ink"
        />
        <span className="text-ink-muted">
          {typed && !ok ? "That is not a matchadb.com address, so the badge will link to our home page." : "Paste the address of your café or supplier page and the badge will link straight to it. Left empty, it links to our home page."}
        </span>
      </label>

      <div>
        <p className="text-sm font-medium text-ink">Code to paste into your website</p>
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-sm border border-line bg-paper p-3 text-xs leading-relaxed text-ink">{code}</pre>
        <button type="button" onClick={copy} className="mt-3 rounded-sm bg-matcha px-4 py-2 text-sm font-medium text-paper hover:opacity-90">
          {copied ? "Copied" : "Copy code"}
        </button>
      </div>
    </div>
  );
}
