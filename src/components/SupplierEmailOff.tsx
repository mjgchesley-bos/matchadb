"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useT } from "@/i18n/client";

// The "Stop emails about requests to this listing" link in a wholesaler's email. A button, not an automatic switch on page load, so that a
// mail scanner following the link cannot turn the emails off by accident.
export function SupplierEmailOff() {
  const t = useT();
  const token = useSearchParams().get("t") ?? "";
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  async function stop() {
    setState("busy");
    const { data, error } = await supabase().rpc("supplier_email_off", { p_token: token });
    setState(!error && data === true ? "done" : "error");
  }
  if (!valid) return <p className="mt-4 text-ink-muted">{t("c.weo.bad")}</p>;
  if (state === "done") return <p className="mt-4 text-ink" role="status">{t("c.weo.done")}</p>;
  return (
    <>
      <p className="mt-4 max-w-prose leading-relaxed text-ink-muted">{t("c.weo.p")}</p>
      <button type="button" disabled={state === "busy"} onClick={() => void stop()} className="mt-5 rounded-full bg-matcha px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-forest disabled:opacity-50">
        {t("c.weo.btn")}
      </button>
      {state === "error" && <p className="mt-3 text-sm text-red-700" role="alert">{t("c.weo.bad")}</p>}
    </>
  );
}
