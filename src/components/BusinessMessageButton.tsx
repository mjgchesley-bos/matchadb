"use client";

import Link from "@/i18n/Link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";
import { useT } from "@/i18n/client";

// "Message this business" on a café or wholesale page. Only a signed-in business sees it, and only when the page has an owner account that
// takes messages (the database decides: business_can_dm in supabase/business_messages.sql).
export function BusinessMessageButton({ handle, className = "" }: { handle: string; className?: string }) {
  const t = useT();
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [okFor, setOkFor] = useState<string | null>(null);
  useEffect(() => {
    if (!uid) return;
    let live = true;
    void supabase().rpc("business_can_dm", { p_handle: handle }).then(({ data, error }) => live && setOkFor(!error && data === true ? `${uid}|${handle}` : null));
    return () => { live = false; };
  }, [uid, handle]);
  if (!uid || okFor !== `${uid}|${handle}`) return null;
  return (
    <Link href={`/messages?with=${encodeURIComponent(handle)}`} className={`inline-flex items-center gap-2 rounded-full bg-matcha px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-forest ${className}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v12H9l-5 4V5z" /></svg>
      {t("c.msg.btnBiz")}
    </Link>
  );
}
