import type { Metadata } from "next";
import { DashboardClient } from "@/components/DashboardClient";

// Private: signed-in businesses only, never indexed.
export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

export default function DashboardPage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">Dashboard</h1>
      <DashboardClient />
    </main>
  );
}
