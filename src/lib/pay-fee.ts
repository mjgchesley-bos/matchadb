import "server-only";
import Stripe from "stripe";
import { isTestKey, stripe } from "@/lib/pay-server";

// Charging MatchaDB's own fee to a wholesaler's card on file (orders paid another way). The amount always comes from the database.
export type FeeInfo = { error?: string; number: number; fee_cents: number; customer: string; payment_method: string; livemode: boolean };

export async function chargeFee(info: FeeInfo, order: string): Promise<{ ok: true; charge: string | null } | { ok: false; error: "card" | "unavailable" }> {
  if (info.livemode !== !isTestKey) return { ok: false, error: "unavailable" };
  if (info.fee_cents <= 0) return { ok: true, charge: null };
  try {
    const pi = await stripe().paymentIntents.create(
      { amount: info.fee_cents, currency: "usd", customer: info.customer, payment_method: info.payment_method, off_session: true, confirm: true,
        description: `MatchaDB fee, order #${info.number}`, metadata: { order, kind: "fee" } },
      { idempotencyKey: `fee-${order}-${info.payment_method}` }   // a new card gets a fresh attempt,
    );
    return pi.status === "succeeded" ? { ok: true, charge: pi.id } : { ok: false, error: "card" };
  } catch (e) {
    if (e instanceof Stripe.errors.StripeCardError) return { ok: false, error: "card" };
    throw e;
  }
}
