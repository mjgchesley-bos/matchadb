import type { Metadata } from "next";
import { Suspense } from "react";
import { OrdersClient } from "@/components/OrdersClient";

// Private: signed-in businesses only, never indexed.
export const metadata: Metadata = { title: "Orders", robots: { index: false, follow: false } };

export default function OrdersPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">Orders</h1>
      <Suspense>
        <OrdersClient />
      </Suspense>
    </main>
  );
}
