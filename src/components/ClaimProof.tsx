"use client";

import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useT } from "@/i18n/client";
import { useSb } from "@/lib/demo";
import { shrinkImage } from "@/lib/image-upload";

// "Help us verify you are the owner": shown when a claim was not approved automatically. Words, links and up to 3 photos,
// kept private (only the person and staff can see them) and removed once a decision is made (supabase/claim_proof.sql).
export function ClaimProof({ kind }: { kind: "cafe_owner" | "wholesaler" }) {
  const t = useT();
  const supabase = useSb();
  const { user } = useAuth();
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!user || (!note.trim() && files.length === 0)) return;
    setState("busy");
    const sb = supabase();
    try {
      const paths: string[] = [];
      for (const file of files) {
        // shrunk and re-saved here, which also removes hidden data such as where the photo was taken
        const blob = await shrinkImage(file);
        const path = `${user.id}/${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from("claim-proofs").upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw up.error;
        paths.push(path);
      }
      const { data, error } = await sb.rpc("claim_add_proof", { p_kind: kind, p_note: note, p_files: paths });
      if (error || data !== true) throw error ?? new Error("refused");
      setState("done");
    } catch {
      setState("error");
    }
  }

  if (state === "done") return <p className="mt-4 rounded-sm border border-matcha bg-matcha-soft px-4 py-3 text-sm text-ink" role="status">{t("c.cl.proof.done")}</p>;
  return (
    <form onSubmit={send} className="mt-4 w-full rounded-sm border border-line bg-paper p-4 text-left">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{t("c.cl.proof.h")}</p>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{t("c.cl.proof.p")}</p>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} aria-label={t("c.cl.proof.h")} placeholder={t("c.cl.proof.ph")}
        className="mt-2 w-full rounded-sm border border-line-strong bg-paper-raised px-3 py-2 text-base text-ink placeholder:text-ink-faint focus:border-matcha focus:outline-none sm:text-sm" />
      <label className="mt-2 inline-block cursor-pointer rounded-full border border-line-strong px-4 py-1.5 text-sm text-ink hover:bg-matcha-soft">
        {t("c.cl.proof.add")} ({files.length}/3)
        <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 3))} />
      </label>
      {files.length > 0 && <p className="mt-1 break-all text-xs text-ink-faint">{files.map((f) => f.name).join(", ")}</p>}
      <p className="mt-2 text-xs text-ink-faint">{t("c.cl.proof.private")}</p>
      <button type="submit" disabled={state === "busy" || (!note.trim() && files.length === 0)} className="mt-3 rounded-full bg-matcha px-6 py-2 text-sm font-medium text-paper hover:bg-forest disabled:opacity-50">{t("c.cl.proof.send")}</button>
      {state === "error" && <p className="mt-2 text-sm text-red-700" role="alert">{t("c.mn.err")}</p>}
    </form>
  );
}
