import type { Metadata } from "next";
import { BusinessHome } from "@/components/BusinessHome";
import { langOf } from "@/i18n/params";

export const metadata: Metadata = { title: "Your business page", description: "Edit your café or wholesale page on MatchaDB.", robots: { index: false, follow: false } };

export default async function BusinessPage({ params }: { params: Promise<{ lang: string }> }) {
  await langOf(params);
  return <BusinessHome />;
}
