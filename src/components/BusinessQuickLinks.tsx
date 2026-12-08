"use client";

import Link from "@/i18n/Link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useSb } from "@/lib/demo";
import { usePayConfig } from "@/lib/use-pay";

// The slim shortcuts across the top of a business's page editor. Cafés get the way to wholesalers; both get their messages. Wholesalers get no
// "find cafés" link: they can only reply to cafés that write to them first.
export function BusinessQuickLinks({ kind }: { kind: "cafe" | "wholesale" }) {
  const supabase = useSb();
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [unread, setUnread] = useState(0);
  const { enabled: payments } = usePayConfig();
  useEffect(() => {
    if (!uid) return;
    let live = true;
    void supabase().rpc("unread_messages").then(({ data, error }) => live && !error && setUnread(Number(data) || 0));
    return () => { live = false; };
  }, [uid, supabase]);
  if (!user) return null;
  const link = "inline-flex items-center justify-center gap-1.5 rounded-full border border-matcha px-4 py-1.5 text-sm font-medium transition-colors";
  const plain = `${link} bg-paper-raised text-forest hover:bg-matcha-soft`;

  return (
    <nav aria-label="Business shortcuts" className="mb-5 flex flex-wrap gap-2 border-b border-line pb-3">
      <Link href="/dashboard" className={`${link} bg-matcha text-paper hover:bg-forest`}>Dashboard <span aria-hidden="true">→</span></Link>
      {kind === "cafe" && <Link href="/wholesale" className={plain}>Source matcha from wholesalers <span aria-hidden="true">→</span></Link>}
      <Link href="/messages" className={plain}>
        Messages
        {unread > 0 && <span className="rounded-full bg-matcha px-2 text-xs text-paper">{unread}</span>}
        <span aria-hidden="true">→</span>
      </Link>
      <Link href="/badge" className={plain}>Link to your page from your website <span aria-hidden="true">→</span></Link>
      {payments && <Link href="/orders" className={plain}>Orders <span aria-hidden="true">→</span></Link>}
    </nav>
  );
}
