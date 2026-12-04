import type { Metadata } from "next";
import { Suspense } from "react";
import { SupplierEmailOff } from "@/components/SupplierEmailOff";
import { langOf } from "@/i18n/params";
import { getT } from "@/i18n/server";

export const metadata: Metadata = { title: "Email settings", robots: { index: false, follow: false } };

// Reached from the footer link of the email a wholesaler without an account gets when a café sends it a request.
export default async function EmailOffPage({ params }: { params: Promise<{ lang: string }> }) {
  const t = getT(await langOf(params));
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-12">
      <h1 className="font-display text-3xl font-semibold text-ink">{t("c.weo.h")}</h1>
      <Suspense fallback={null}>
        <SupplierEmailOff />
      </Suspense>
    </main>
  );
}
