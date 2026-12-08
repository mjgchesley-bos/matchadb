import "server-only";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";

// Payments between cafés and wholesalers (Stripe Connect, supabase/orders.sql). Server only: these four values are secrets.
// The whole feature is off until all three of the first are set, and a live Stripe key is refused until STRIPE_ALLOW_LIVE=1,
// so real money cannot move by accident before the owner is ready (business entity, terms, sales tax).
const KEY = process.env.STRIPE_SECRET_KEY ?? "";
export const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "";
const SERVER_SECRET = process.env.ORDERS_SERVER_SECRET ?? "";
const ALLOW_LIVE = process.env.STRIPE_ALLOW_LIVE === "1";

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_dnmAgCJBuiLfaLYCOmv25w_AMkQd0dS";

export const SITE = process.env.NODE_ENV === "production" ? "https://www.matchadb.com" : "http://localhost:3000";
export const isTestKey = /^(sk|rk)_test_/.test(KEY);
export const payEnabled = !!KEY && !!WEBHOOK_SECRET && SERVER_SECRET.length >= 32 && (isTestKey || ALLOW_LIVE);

let client: Stripe | null = null;
export function stripe(): Stripe {
  if (!payEnabled) throw new Error("payments are not set up");
  return (client ??= new Stripe(KEY));
}

const anon = (auth?: string) =>
  createClient(SB_URL, SB_KEY, { ...(auth ? { global: { headers: { Authorization: auth } } } : {}), auth: { persistSession: false, autoRefreshToken: false } });

// The signed-in caller, from their own token. Their client can only do what the database lets them do.
export async function caller(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const sb = anon(auth);
  const { data } = await sb.auth.getUser(auth.slice(7));
  // pay_tester lives in app_metadata, which only the server key can write: a person cannot give it to themselves
  return data.user ? { id: data.user.id, email: data.user.email ?? undefined, tester: data.user.app_metadata?.pay_tester === true, sb } : null;
}

// May THIS person see and use payments? With a test key only the site's own staff (and accounts marked as testers) may:
// nothing about test mode is ever shown to a real business or visitor.
export async function mayPay(me: Awaited<ReturnType<typeof caller>>): Promise<boolean> {
  if (!payEnabled) return false;
  if (!isTestKey) return true;
  if (!me) return false;
  if (me.tester) return true;
  const { data } = await me.sb.rpc("is_staff");
  return data === true;
}

// A database function only the server may use (it checks the shared secret).
export async function payRpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await anon().rpc(fn, { p_secret: SERVER_SECRET, ...args });
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}
