"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useSb } from "@/lib/demo";

export type AccountType = "general" | "cafe_owner" | "wholesaler";

// What kind of account is signed in: "general" (an individual member), "cafe_owner" or "wholesaler" (a business account, set when staff approve the
// request made at sign-up), or null while it is loading / nobody is signed in. Business accounts get the business screens, not the personal ones.
export function useAccountType(): AccountType | null {
  const supabase = useSb();
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [type, setType] = useState<AccountType | null>(null);
  useEffect(() => {
    if (!uid) { setType(null); return; }
    let live = true;
    supabase().from("profiles").select("account_type").eq("id", uid).maybeSingle().then(({ data, error }) => {
      if (!live) return;
      const t = (data as { account_type?: string } | null)?.account_type;
      setType(error ? "general" : t === "cafe_owner" || t === "wholesaler" ? t : "general");
    });
    return () => { live = false; };
  }, [uid, supabase]);
  return type;
}
