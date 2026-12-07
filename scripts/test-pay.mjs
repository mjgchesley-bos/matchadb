// Checks the payment routes without a Stripe account: starts the built site three ways and asks each route what it does.
//   npm run build && node scripts/test-pay.mjs
import { spawn } from "node:child_process";
import Stripe from "stripe";

const PORT = 3123;
const base = `http://localhost:${PORT}`;
const WH = "whsec_localtest0000000000000000";
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "pass" : "FAIL"}  ${name}`); if (!ok) failed++; };
const post = (path, body, headers = {}) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });

async function withServer(env, fn) {
  const clean = { ...process.env };
  for (const k of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "ORDERS_SERVER_SECRET", "STRIPE_ALLOW_LIVE"]) delete clean[k];
  const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...clean, ...env }, stdio: "ignore" });
  try {
    for (let i = 0; i < 60; i++) {
      if (await fetch(base + "/api/pay/config").then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    await fn();
  } finally {
    p.kill();
    await new Promise((r) => p.once("exit", r));
  }
}
const config = () => fetch(base + "/api/pay/config").then((r) => r.json());
const keys = { STRIPE_SECRET_KEY: "sk_test_localtest", STRIPE_WEBHOOK_SECRET: WH, ORDERS_SERVER_SECRET: "x".repeat(40) };

await withServer({}, async () => {
  check("no keys: payments off", (await config()).enabled === false);
  check("no keys: checkout is 404", (await post("/api/pay/checkout", "{}")).status === 404);
  check("no keys: webhook is 404", (await post("/api/pay/webhook", "{}")).status === 404);
});
await withServer({ ...keys, STRIPE_SECRET_KEY: "sk_live_localtest" }, async () => {
  check("live key without STRIPE_ALLOW_LIVE: off", (await config()).enabled === false);
});
await withServer(keys, async () => {
  const c = await config();
  check("test keys: on, in test mode", c.enabled === true && c.test === true);
  check("checkout without sign-in refused", (await post("/api/pay/checkout", JSON.stringify({ order: "0".repeat(36) }))).status === 400);
  check("checkout with a made-up token refused", (await post("/api/pay/checkout", JSON.stringify({ order: "0".repeat(36) }), { Authorization: "Bearer nonsense" })).status === 400);
  check("onboarding without sign-in refused", (await post("/api/pay/onboard", JSON.stringify({ slug: "abc" }))).status === 400);
  const body = JSON.stringify({ id: "evt_1", object: "event", type: "checkout.session.completed", account: "acct_x", data: { object: { id: "cs_test_x", payment_status: "paid", amount_total: 100, payment_intent: "pi_x" } } });
  check("webhook with a forged signature refused", (await post("/api/pay/webhook", body, { "stripe-signature": "t=1,v1=abc" })).status === 400);
  const header = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: WH });
  check("signed webhook with the wrong database secret changes nothing (500, Stripe retries)", (await post("/api/pay/webhook", body, { "stripe-signature": header })).status === 500);
});
process.exit(failed ? 1 : 0);
