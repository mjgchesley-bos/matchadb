import { isTestKey, payEnabled } from "@/lib/pay-server";

// Whether to show anything about payments at all. No secrets, only two yes/no answers.
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({ enabled: payEnabled, test: payEnabled && isTestKey });
}
