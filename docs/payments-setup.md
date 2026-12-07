# Turning on payments (Stripe Connect)

The code is deployed but switched off. Nothing shows on the site until the three settings in step 4 exist.
These steps are yours: they involve your identity, your bank details and secret keys.

## How it works

1. A wholesaler with a claimed page presses **Connect Stripe** on their business page.
2. A café writes to them first. In that conversation the wholesaler presses **Send a quote**.
3. The café opens the quote and presses **Accept and pay** (a Stripe Checkout page).
4. The money goes to the wholesaler's Stripe account. MatchaDB's fee comes out of it automatically.
5. The wholesaler marks it shipped. The café can ask to reorder.

The wholesaler is the seller. Refunds and disputes are handled in their Stripe dashboard.
The fee is 10% of the goods (not shipping or tax) during the first 12 months a café buys from that wholesaler.

## Part A: test mode (no LLC needed, no real money)

1. Create a Stripe account at https://dashboard.stripe.com/register and stay in **test mode** (or a sandbox).
2. Open **Connect** and finish its setup questions: you are a platform or marketplace, the sellers are the merchant,
   and they use Stripe's own dashboard ("Standard" accounts). Under Connect settings, add the name MatchaDB and an icon.
3. Add a webhook (Developers > Webhooks) for events on **connected accounts**:
   - Address: `https://www.matchadb.com/api/pay/webhook`
   - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
     `checkout.session.async_payment_failed`, `charge.refunded`, `account.updated`
4. In Amplify (Hosting > Environment variables) add:
   - `STRIPE_SECRET_KEY`: the test secret key (starts `sk_test_`)
   - `STRIPE_WEBHOOK_SECRET`: the webhook's signing secret (starts `whsec_`)
   - `ORDERS_SERVER_SECRET`: run the line below, then paste

     ```powershell
     powershell -ExecutionPolicy Bypass -File C:\Users\mjgch\projects\matchadb\scripts\orders-secret.ps1 value
     ```
5. Give the database the same password. Run the line below, paste into the Supabase SQL editor, press Run:

   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\Users\mjgch\projects\matchadb\scripts\orders-secret.ps1 sql
   ```
6. In Amplify, redeploy the latest build (settings are only read at build time).
7. Check: https://www.matchadb.com/api/pay/config should say `"enabled":true,"test":true`.

Then do one full run with two of your own test accounts (a wholesaler and a café). Stripe's test card is
`4242 4242 4242 4242`, any future date, any code. Then refund that order in full from the wholesaler's test dashboard and check that the order reads "Refunded"
and the fee shows as refunded under Collected fees. This is the first time the code meets real Stripe, so expect to fix things.

Note: in test mode the buttons are visible to every signed-in wholesaler on the live site, marked "test mode".

## Part B: before real money

- [ ] Texas LLC filed (Form 205), EIN, business bank account
- [ ] Stripe account activated in the LLC's name
- [ ] A lawyer has reviewed the order terms, now published at https://www.matchadb.com/terms#orders
      (if they change, also change `TERMS_VERSION` in `src/lib/pay-money.ts`)
- [ ] After forming the LLC, name it in those terms
- [ ] An accountant's answer on Texas sales tax. Texas treats a marketplace that processes payments as the party that
      collects and remits ([Comptroller](https://comptroller.texas.gov/taxes/sales/marketplace-providers-sellers.php)).
      The site does **not** calculate tax today: the wholesaler types a tax line. Do not go live until this is settled.
- [ ] Liability insurance quote
- [ ] At least one wholesaler who says they will use it

Then:

1. Make a **live** webhook (same address and events) and replace `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in Amplify.
2. Add `STRIPE_ALLOW_LIVE` = `1`. Without it a live key is refused.
3. Clear the test data in the Supabase SQL editor, then redeploy:

   ```sql
   delete from public.orders;
   delete from public.supplier_payments where not livemode;
   ```
   Only do this before the first real order.

## Founding wholesalers (no fee for 90 days)

After they connect Stripe, with their page's short name:

```sql
update public.supplier_payments set fee_free_until = current_date + 90 where slug = 'their-page-name';
```

## Limits today

- US dollars only; screens are English only.
- No sales tax calculation.
- Only a full refund marks an order "Refunded" and returns the MatchaDB fee (automatically). Partial refunds and
  chargebacks leave the fee as it is.
- No invoices or net-30 terms; the café pays when it accepts.

## Switching it off

Remove `STRIPE_SECRET_KEY` in Amplify and redeploy. Orders stay in the database; the payment buttons disappear.
