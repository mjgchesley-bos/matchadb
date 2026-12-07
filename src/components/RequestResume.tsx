"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { SupplierRequestDialog } from "@/components/SupplierRequestDialog";
import { clearDraft, readDraft, type RequestDraft } from "@/lib/request-draft";

// On every page: a request written before signing in sends itself once the writer is in, wherever sign-in lands them.
export function RequestResume() {
  const { user, ready } = useAuth();
  const uid = user?.id ?? null;
  const [draft, setDraft] = useState<RequestDraft | null>(null);
  useEffect(() => {
    if (ready && uid) setDraft(readDraft());
  }, [ready, uid]);
  if (!draft) return null;
  return <SupplierRequestDialog suppliers={draft.suppliers} kind={draft.kind} draft={draft} onClose={() => { clearDraft(); setDraft(null); }} />;
}
