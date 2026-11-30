import { redirect } from "next/navigation";
import { localePath } from "@/i18n/config";
import { langOf } from "@/i18n/params";

// The owner editor is the demo's main page now; this old address forwards to it.
export default async function DemoCafeEditPage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = await langOf(params);
  redirect(localePath(lang, "/admin/demo-cafe"));
}
