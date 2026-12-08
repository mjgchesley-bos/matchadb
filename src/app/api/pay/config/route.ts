import { caller, isTestKey, mayPay } from "@/lib/pay-server";

// Whether to show anything about payments at all. No secrets, only two yes/no answers.
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const enabled = await mayPay(await caller(req));
  return Response.json({ enabled, test: enabled && isTestKey }, { headers: { "Cache-Control": "private, no-store" } });
}
