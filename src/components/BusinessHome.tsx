"use client";

import { BusinessQuickLinks } from "@/components/BusinessQuickLinks";
import { WholesaleSearchBanner } from "@/components/WholesaleSearchBanner";
import { BusinessAccountFooter } from "@/components/BusinessAccountFooter";
import { CafePageEditor } from "@/components/CafePageEditor";
import { SupplierPageEditor } from "@/components/SupplierPageEditor";
import { SupplierPayments } from "@/components/SupplierPayments";
import { ClaimMoreToggle } from "@/components/ClaimMoreLocations";
import { useAccountType } from "@/lib/use-account-type";

// The business account's home: the editor for their public page. A café owner edits their café page; a wholesaler edits their wholesale page.
// (Everyone else is told how to ask for business access.)
export function BusinessHome() {
  const type = useAccountType();
  const wholesale = type === "wholesaler";
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      {type === "cafe_owner" && <WholesaleSearchBanner />}
      {(type === "cafe_owner" || wholesale) && <BusinessQuickLinks kind={wholesale ? "wholesale" : "cafe"} />}
      <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-forest">{wholesale ? "For wholesalers" : "For café owners"}</p>
      <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">{wholesale ? "Your business page" : "Your café page"}</h1>
      <p className="mt-3 max-w-2xl text-ink-muted">
        {wholesale
          ? "Make your wholesale page your own: a logo and cover photo, your story, ordering terms, contact details, photos, catalogs and the products you sell. It's live the moment you save."
          : "Make your page your own: a cover photo, your story, hours, menu, photos, every social link and the products you sell. It's live the moment you save."}
      </p>
      {type === "cafe_owner" && <ClaimMoreToggle className="mt-5" />}
      <div className="mt-8">{wholesale ? <SupplierPageEditor /> : <CafePageEditor />}</div>
      {wholesale && <SupplierPayments />}
      <BusinessAccountFooter />
    </main>
  );
}
