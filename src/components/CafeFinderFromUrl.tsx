"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CafeFinder } from "@/components/CafeFinder";
import { regionByKey } from "@/lib/cafe-regions";

// Reads "?region=" in the browser instead of on the server. The map page itself never reads the request, so the host
// can prerender it once and serve it from the CDN rather than rendering it on every visit.
function Inner({ contactEmail }: { contactEmail: string }) {
  const wanted = useSearchParams().get("region") ?? undefined;
  return <CafeFinder contactEmail={contactEmail} initialRegion={regionByKey(wanted).key} explicitRegion={!!wanted} />;
}

export function CafeFinderFromUrl({ contactEmail }: { contactEmail: string }) {
  return (
    <Suspense fallback={<div className="min-h-[70vh]" aria-hidden="true" />}>
      <Inner contactEmail={contactEmail} />
    </Suspense>
  );
}
