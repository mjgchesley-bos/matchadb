"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useDemo, useSb } from "@/lib/demo";
import { useT } from "@/i18n/client";

// Who can message me, and whether a new message sends me an email. Shown in profile settings and on the Messages page (#settings).
export function MessageSettings({ className = "" }: { className?: string }) {
  const t = useT();
  const supabase = useSb();
  const demo = useDemo();
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [dms, setDms] = useState<boolean | null>(null);
  const [email, setEmail] = useState<boolean | null>(null);   // null until supabase/business_messages.sql has been run
  const [ready, setReady] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!uid || demo) return;
    let live = true;
    const sb = supabase();
    void sb.from("profiles").select("accept_dms").eq("id", uid).maybeSingle().then(({ data }) => live && data && setDms((data as { accept_dms: boolean }).accept_dms));
    void sb.from("profiles").select("email_on_message").eq("id", uid).maybeSingle().then(({ data, error }) => live && !error && data && setEmail((data as { email_on_message: boolean }).email_on_message));
    void sb.rpc("email_alerts_ready").then(({ data, error }) => live && !error && setReady(data === true));
    return () => { live = false; };
  }, [uid, demo, supabase]);
  useEffect(() => {
    if (dms !== null && window.location.hash === "#settings") document.getElementById("settings")?.scrollIntoView({ block: "center" });
  }, [dms]);

  if (!user || dms === null) return null;
  async function save(column: "accept_dms" | "email_on_message", v: boolean) {
    const put = column === "accept_dms" ? setDms : setEmail;
    put(v);
    setFailed(false);
    const { error } = await supabase().from("profiles").update({ [column]: v }).eq("id", user!.id);
    if (error) { put(!v); setFailed(true); }
  }
  const row = "flex cursor-pointer items-center gap-2.5 text-sm text-ink";

  return (
    <section id="settings" aria-labelledby="msg-set-h" className={`scroll-mt-24 rounded-sm border-2 border-line bg-paper-raised p-5 ${className}`}>
      <h2 id="msg-set-h" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{t("c.msg.setH")}</h2>
      <label className={`mt-3 ${row}`}>
        <input type="checkbox" checked={dms} onChange={(e) => void save("accept_dms", e.target.checked)} className="h-4 w-4 accent-matcha" />
        {t("c.ty.dms")}
      </label>
      {email !== null && (
        <>
          <label className={`mt-3 ${row}`}>
            <input type="checkbox" checked={email} onChange={(e) => void save("email_on_message", e.target.checked)} className="h-4 w-4 accent-matcha" />
            {t("c.msg.setEmail")}
          </label>
          <p className="mt-1 pl-6 text-xs text-ink-muted">{t(ready ? "c.msg.setEmailNote" : "c.msg.setEmailSoon")}</p>
        </>
      )}
      {failed && <p className="mt-2 text-sm text-red-700" role="alert">{t("c.ty.err")}</p>}
    </section>
  );
}
