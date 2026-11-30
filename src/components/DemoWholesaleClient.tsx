"use client";

import { BusinessQuickLinks } from "@/components/BusinessQuickLinks";
import Link from "@/i18n/Link";
import { useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { AuthContext, useAuth } from "@/components/AuthProvider";
import { SupplierPageEditor } from "@/components/SupplierPageEditor";
import { DemoCtx, resetDemo } from "@/lib/demo";
import { DEMO_SUPPLIER_SLUG } from "@/lib/demo-supplier-data";
import { supabase } from "@/lib/supabase";

// Staff-only: "log in" as a made-up wholesaler and use the REAL wholesaler screens, page for page:
//   /admin/demo-wholesale        = the wholesaler's business page editor, the same screen a real wholesaler gets at /business (logo, cover, story, terms, photos, catalogs, products),
//   /wholesale/<demo slug>       = the wholesaler's public page, rendered by the real wholesale page.
// The editor runs on an in-memory fake database (src/lib/demo.tsx): every button works but nothing is saved, no account exists and the company is not in the directory.
// Edits are reset by "Start over" or a reload. The public page always shows the starting demo content.
export function DemoWholesaleClient() {
  const real = useAuth();
  const [staff, setStaff] = useState<boolean | null>(null);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (!real.user) return setStaff(real.ready ? false : null);
    let live = true;
    supabase().rpc("is_staff").then(({ data }) => live && setStaff(!!data));
    return () => { live = false; };
  }, [real.user, real.ready]);

  const fake = useMemo(
    () => ({ ...real, ready: true, user: { id: "demo-owner", email: "orders@demomatchasupply.example" } as unknown as User, displayName: "Demo Matcha Supply" }),
    [real],
  );

  if (staff === null) return <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10 text-sm text-ink-muted">Checking access…</main>;
  if (!staff)
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <h1 className="font-display text-3xl font-semibold text-ink">Staff only</h1>
        <p className="mt-3 text-ink-muted">This page is for MatchaDB staff.</p>
      </main>
    );

  return (
    <>
      <div className="border-b-2 border-gold bg-gold-soft px-4 py-2 text-sm text-ink sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-mono text-xs uppercase tracking-[0.2em] text-forest">Staff demo · you are Demo Matcha Supply Co.&rsquo;s owner · nothing is saved</span>
          <Link href="/admin/demo-wholesale" className="underline hover:text-forest">Edit business page</Link>
          <Link href={`/wholesale/${DEMO_SUPPLIER_SLUG}`} className="underline hover:text-forest">View public page</Link>
          <button type="button" onClick={() => { resetDemo(); setRun((n) => n + 1); }} className="underline hover:text-forest">Start over</button>
          <Link href="/admin" className="ml-auto underline hover:text-forest">Back to the dashboard</Link>
        </div>
      </div>
      <AuthContext.Provider value={fake}>
        <DemoCtx.Provider value="wholesale">
          <div key={run} className="flex flex-1 flex-col">
            <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
              <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-forest">For wholesalers</p>
              <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">Your business page</h1>
              <p className="mt-3 max-w-2xl text-ink-muted">Make your wholesale page your own: a logo and cover photo, your story, ordering terms, contact details, photos, catalogs and the products you sell. It&apos;s live the moment you save.</p>
              <div className="mt-6"><BusinessQuickLinks kind="wholesale" /></div>
              <div className="mt-8">
                <SupplierPageEditor />
              </div>
            </main>
          </div>
        </DemoCtx.Provider>
      </AuthContext.Provider>
    </>
  );
}
