-- MatchaDB (2026-12-20): two additions to quotes and orders. Run AFTER orders.sql and b2b_flow.sql. Safe to run twice.
--
--  1. SAMPLES: a quote can be marked as a sample. No MatchaDB fee, and it does not start the café's 12-month fee period.
--     A sample is at most $100 of goods and at most 3 per café per wholesaler. The quote form ticks the box by itself when the
--     café's latest request to that wholesaler was a sample request (order_sample_hint).
--  2. "PAID ANOTHER WAY": a wholesaler without Stripe (or who prefers another method) writes how to pay on the quote
--     (bank transfer, Wise, PayPal, Razorpay, Alipay, their own invoice, anything). MatchaDB's 10% is NEVER on trust:
--        * to quote this way the wholesaler first puts a CARD ON FILE for MatchaDB's fees (Stripe, on MatchaDB's own account);
--        * flow: sent -> (café accepts) accepted -> (wholesaler marks paid) paid -> shipped;
--        * "mark paid" goes through the server, which CHARGES THE FEE TO THAT CARD FIRST; if the card is declined the order
--          cannot be marked paid (and the wholesaler cannot quote again until the card works);
--        * a full refund marked by the wholesaler refunds the fee to the card; partial refunds and chargebacks leave it;
--        * the café can say "I have paid" or "I received my order": that ALSO charges the fee (to the wholesaler's card) and the order
--          becomes paid, so a wholesaler who never marks anything paid cannot dodge the fee. If the card fails, the fee is retried
--          whenever the wholesaler opens Orders or changes the card, and they cannot send new quotes until it is cleared;
--        * after the café says it has paid, neither side can withdraw or decline the order;
--        * the wholesaler can say "I was not paid": the fee stays, a dispute is logged for the owner (view fee_disputes);
--        * shipping + tax on a quote is capped (max of 35% of goods and $100) so goods cannot be hidden in the shipping line.
--     Switched OFF until the owner runs:   update public.orders_switch set other_route = true;

alter table public.orders add column if not exists is_sample boolean not null default false;
alter table public.orders add column if not exists pay_route text not null default 'stripe';
alter table public.orders add column if not exists pay_instructions text;
alter table public.orders add column if not exists pay_method text;
alter table public.orders add column if not exists pay_reference text;
alter table public.orders add column if not exists fee_state text;
alter table public.orders add column if not exists fee_charge text;
alter table public.orders add column if not exists cafe_paid_claim_at timestamptz;
alter table public.orders add column if not exists fee_failed_at timestamptz;
alter table public.orders add column if not exists dispute_at timestamptz;

do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'public.orders'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%(status%' and pg_get_constraintdef(oid) ilike '%shipped%';
  if c is not null then execute format('alter table public.orders drop constraint %I', c); end if;
  alter table public.orders add constraint orders_status_check
    check (status in ('sent', 'accepted', 'processing', 'paid', 'failed', 'shipped', 'refunded', 'declined', 'cancelled'));
  select conname into c from pg_constraint where conrelid = 'public.orders'::regclass and conname = 'orders_route_check';
  if c is null then
    alter table public.orders add constraint orders_route_check check (pay_route in ('stripe', 'other') and (fee_state is null or fee_state in ('charged', 'refunded', 'void', 'failed'))
      and (pay_instructions is null or char_length(pay_instructions) <= 600) and (pay_method is null or char_length(pay_method) <= 80) and (pay_reference is null or char_length(pay_reference) <= 120));
  end if;
end $$;

-- the on/off switch for the "paid another way" route (one row)
create table if not exists public.orders_switch (id boolean primary key default true check (id), other_route boolean not null default false);
insert into public.orders_switch (id, other_route) values (true, false) on conflict do nothing;
alter table public.orders_switch enable row level security;
revoke all on table public.orders_switch from anon, authenticated;
create or replace function public.orders_other_on() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select other_route from public.orders_switch limit 1), false);
$$;
revoke all on function public.orders_other_on() from public;
grant execute on function public.orders_other_on() to authenticated;

-- the card MatchaDB charges its fee to (Stripe customer on MatchaDB's own account). Nothing here is readable from the browser;
-- billing_mine() shows only brand and last four digits.
create table if not exists public.supplier_billing (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,80}$'),
  stripe_customer text not null unique,
  payment_method text,
  brand text,
  last4 text,
  livemode boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.supplier_billing enable row level security;
revoke all on table public.supplier_billing from anon, authenticated;
create or replace function public.billing_mine() returns json language sql stable security definer set search_path = public as $$
  select coalesce((select json_build_object('has_card', b.payment_method is not null, 'brand', b.brand, 'last4', b.last4)
    from public.supplier_billing b join public.supplier_owners x on x.slug = b.slug where x.user_id = auth.uid() order by x.created_at limit 1),
    json_build_object('has_card', false));
$$;
revoke all on function public.billing_mine() from public, anon;
grant execute on function public.billing_mine() to authenticated;

-- the fee on one order: none for samples; 10% of goods; none before fee_free_until; none after 12 months from the café's first paid, non-sample order
create or replace function public.order_fee_for(o public.orders) returns integer language plpgsql stable security definer set search_path = public as $$
declare free date; first_paid timestamptz;
begin
  if o.is_sample then return 0; end if;
  select fee_free_until into free from public.supplier_payments where slug = o.slug;
  select min(paid_at) into first_paid from public.orders x
    where x.cafe_user = o.cafe_user and x.slug = o.slug and x.id <> o.id and x.paid_at is not null and x.status in ('paid', 'shipped') and not x.is_sample;
  if (free is null or current_date > free) and (first_paid is null or now() < first_paid + interval '12 months') then return round(o.goods_cents * 0.10); end if;
  return 0;
end $$;
revoke all on function public.order_fee_for(public.orders) from public, anon, authenticated;

-- May I send this conversation partner a quote? Returns my listing's slug, or null. Stripe no longer required (other route).
create or replace function public.order_quote_slug(p_with text) returns text
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; s text;
begin
  if me is null then return null; end if;
  o := public.dm_resolve(p_with);
  if o is null or o = me then return null; end if;
  if not exists (select 1 from public.profiles where id = o and account_type = 'cafe_owner') then return null; end if;
  select x.slug into s from public.supplier_owners x
    where x.user_id = me and (public.orders_other_on() or exists (select 1 from public.supplier_payments p where p.slug = x.slug and p.charges_enabled))
    order by x.created_at limit 1;
  if s is null then return null; end if;
  -- the café wrote first
  if not exists (select 1 from public.messages m where m.sender_id = o and m.recipient_id = me)
     and not exists (select 1 from public.supplier_requests r where r.cafe_user = o and r.slug = s) then return null; end if;
  if exists (select 1 from public.dm_blocks where (blocker_id = o and blocked_id = me) or (blocker_id = me and blocked_id = o)) then return null; end if;
  return s;
end $$;

drop function if exists public.order_create(text, jsonb, integer, integer, text);
drop function if exists public.order_create(text, jsonb, integer, integer, text, boolean);
create or replace function public.order_create(p_with text, p_items jsonb, p_shipping integer, p_tax integer, p_note text,
  p_sample boolean default false, p_route text default 'stripe', p_instructions text default null) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; s text; cafe text; it jsonb; n text; q integer; u integer; goods bigint := 0; clean jsonb := '[]'::jsonb; oid uuid; num bigint;
        route text := coalesce(p_route, 'stripe'); instr text := nullif(left(btrim(coalesce(p_instructions, '')), 600), '');
begin
  s := public.order_quote_slug(p_with);
  if s is null then return json_build_object('ok', false, 'error', 'not_allowed'); end if;
  o := public.dm_resolve(p_with);
  if route not in ('stripe', 'other') then return json_build_object('ok', false, 'error', 'route'); end if;
  if route = 'stripe' and not exists (select 1 from public.supplier_payments p where p.slug = s and p.charges_enabled) then return json_build_object('ok', false, 'error', 'no_stripe'); end if;
  if route = 'other' and (not public.orders_other_on() or instr is null or char_length(instr) < 3) then return json_build_object('ok', false, 'error', 'instructions'); end if;
  if route = 'other' and not exists (select 1 from public.supplier_billing b where b.slug = s and b.payment_method is not null) then return json_build_object('ok', false, 'error', 'no_card'); end if;
  if exists (select 1 from public.orders x where x.supplier_user = me and x.fee_state = 'failed') then return json_build_object('ok', false, 'error', 'fee_overdue'); end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then return json_build_object('ok', false, 'error', 'items'); end if;
  for it in select * from jsonb_array_elements(p_items) loop
    n := btrim(coalesce(it->>'name', ''));
    if char_length(n) not between 1 and 120 or coalesce(it->>'qty', '') !~ '^[0-9]{1,4}$' or coalesce(it->>'unit_cents', '') !~ '^[0-9]{1,7}$' then
      return json_build_object('ok', false, 'error', 'items');
    end if;
    q := (it->>'qty')::integer; u := (it->>'unit_cents')::integer;
    if q < 1 or u < 1 then return json_build_object('ok', false, 'error', 'items'); end if;
    goods := goods + q::bigint * u;
    clean := clean || jsonb_build_object('name', n, 'qty', q, 'unit_cents', u);
  end loop;
  if goods < 50 or goods > 5000000 or coalesce(p_shipping, 0) not between 0 and 1000000 or coalesce(p_tax, 0) not between 0 and 1000000 then
    return json_build_object('ok', false, 'error', 'amount');
  end if;
  -- goods cannot be hidden in the shipping or tax lines (the fee is on goods)
  if not coalesce(p_sample, false) and coalesce(p_shipping, 0) + coalesce(p_tax, 0) > greatest(round(goods * 0.35), 10000) then
    return json_build_object('ok', false, 'error', 'shipping_high');
  end if;
  if coalesce(p_sample, false) and coalesce(p_shipping, 0) + coalesce(p_tax, 0) > 5000 then return json_build_object('ok', false, 'error', 'shipping_high'); end if;
  if coalesce(p_sample, false) then
    if goods > 10000 then return json_build_object('ok', false, 'error', 'sample_size'); end if;
    if (select count(*) from public.orders where supplier_user = me and cafe_user = o and is_sample and status not in ('declined', 'cancelled')) >= 3 then
      return json_build_object('ok', false, 'error', 'sample_limit');
    end if;
  end if;
  if (select count(*) from public.orders where supplier_user = me and created_at > now() - interval '1 day') >= 100 then return json_build_object('ok', false, 'error', 'rate'); end if;
  select x.cafe_id into cafe from public.cafe_owners x where x.user_id = o order by x.created_at limit 1;
  insert into public.orders (slug, supplier_user, cafe_user, cafe_id, items, goods_cents, shipping_cents, tax_cents, note, is_sample, pay_route, pay_instructions)
    values (s, me, o, cafe, clean, goods, coalesce(p_shipping, 0), coalesce(p_tax, 0), nullif(left(btrim(coalesce(p_note, '')), 600), ''), coalesce(p_sample, false), route, case when route = 'other' then instr end)
    returning id, number into oid, num;
  insert into public.messages (sender_id, recipient_id, body)
    values (me, o, case when coalesce(p_sample, false) then 'Sample quote #' else 'Quote #' end || num || E'\n\nView: https://www.matchadb.com/orders?id=' || oid);
  return json_build_object('ok', true, 'id', oid, 'number', num);
end $$;
revoke all on function public.order_create(text, jsonb, integer, integer, text, boolean, text, text) from public, anon;
grant execute on function public.order_create(text, jsonb, integer, integer, text, boolean, text, text) to authenticated;

-- the quote form ticks "sample" by itself when the café's latest request to this wholesaler was a sample request
create or replace function public.order_sample_hint(p_with text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; s text; r record;
begin
  s := public.order_quote_slug(p_with);
  if s is null then return false; end if;
  o := public.dm_resolve(p_with);
  select kind, created_at into r from public.supplier_requests where cafe_user = o and slug = s and kind in ('sample', 'quote') order by created_at desc limit 1;
  if not found or r.kind <> 'sample' or r.created_at < now() - interval '60 days' then return false; end if;
  return not exists (select 1 from public.orders where supplier_user = me and cafe_user = o and created_at > r.created_at);
end $$;
revoke all on function public.order_sample_hint(text) from public, anon;
grant execute on function public.order_sample_hint(text) to authenticated;

-- ---------------------------------------------------------------- "paid another way"
-- the café accepts: it has given a delivery address and will pay as the wholesaler wrote
create or replace function public.order_accept(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  update public.orders set status = 'accepted', updated_at = now()
    where id = p_id and cafe_user = auth.uid() and pay_route = 'other' and status = 'sent' and ship_to is not null returning * into o;
  if not found then return false; end if;
  if o.supplier_user is not null then
    insert into public.messages (sender_id, recipient_id, body)
      values (o.cafe_user, o.supplier_user, 'Quote #' || o.number || E' is accepted. The café will pay as you described. When the money arrives, mark the order paid.\n\nhttps://www.matchadb.com/orders?id=' || o.id);
  end if;
  return true;
end $$;
revoke all on function public.order_accept(uuid) from public, anon;
grant execute on function public.order_accept(uuid) to authenticated;

-- ---- server only (need the Vault secret): marking paid CHARGES THE FEE FIRST, so MatchaDB's 10% is never on trust
create or replace function public.pay_billing_get(p_secret text, p_slug text) returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  return (select row_to_json(b) from public.supplier_billing b where b.slug = p_slug);
end $$;
create or replace function public.pay_billing_by_customer(p_secret text, p_customer text) returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  return (select row_to_json(b) from public.supplier_billing b where b.stripe_customer = p_customer);
end $$;
create or replace function public.pay_billing_set(p_secret text, p_slug text, p_customer text, p_pm text, p_brand text, p_last4 text, p_live boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  insert into public.supplier_billing (slug, stripe_customer, payment_method, brand, last4, livemode) values (p_slug, p_customer, p_pm, p_brand, p_last4, p_live)
  on conflict (slug) do update set stripe_customer = excluded.stripe_customer, payment_method = coalesce(excluded.payment_method, public.supplier_billing.payment_method),
    brand = coalesce(excluded.brand, public.supplier_billing.brand), last4 = coalesce(excluded.last4, public.supplier_billing.last4), livemode = excluded.livemode, updated_at = now();
end $$;
-- which listing does this signed-in wholesaler run?
create or replace function public.pay_supplier_slug(p_secret text, p_user uuid) returns text language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  return (select x.slug from public.supplier_owners x where x.user_id = p_user order by x.created_at limit 1);
end $$;

-- what the server needs to charge the fee for marking this order paid
create or replace function public.pay_markpaid_info(p_secret text, p_order uuid, p_user uuid) returns json language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype; b public.supplier_billing%rowtype;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order and supplier_user = p_user and pay_route = 'other' and status = 'accepted';
  if not found then return null; end if;
  select * into b from public.supplier_billing where slug = o.slug and payment_method is not null;
  if not found then return json_build_object('error', 'no_card'); end if;
  return json_build_object('number', o.number, 'fee_cents', public.order_fee_for(o), 'customer', b.stripe_customer, 'payment_method', b.payment_method, 'livemode', b.livemode);
end $$;
create or replace function public.pay_markpaid_done(p_secret text, p_order uuid, p_user uuid, p_method text, p_reference text, p_fee integer, p_charge text) returns boolean
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; m text := left(btrim(coalesce(p_method, '')), 80);
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  if char_length(m) < 2 then return false; end if;
  update public.orders set status = 'paid', paid_at = now(), pay_method = m, pay_reference = nullif(left(btrim(coalesce(p_reference, '')), 120), ''),
    fee_cents = p_fee, fee_charge = p_charge, fee_state = case when p_fee > 0 then 'charged' end, updated_at = now()
    where id = p_order and supplier_user = p_user and pay_route = 'other' and status = 'accepted' returning * into o;
  if not found then return false; end if;
  if o.cafe_user is not null then
    insert into public.messages (sender_id, recipient_id, body)
      values (o.supplier_user, o.cafe_user, 'Order #' || o.number || ' is marked paid (' || m || E').\n\nhttps://www.matchadb.com/orders?id=' || o.id);
  end if;
  return true;
end $$;
-- full refund of an order paid another way: the fee goes back to the card
create or replace function public.pay_feerefund_info(p_secret text, p_order uuid, p_user uuid) returns json language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order and supplier_user = p_user and pay_route = 'other' and status in ('paid', 'shipped');
  if not found then return null; end if;
  return json_build_object('number', o.number, 'charge', o.fee_charge, 'fee_cents', coalesce(o.fee_cents, 0));
end $$;
create or replace function public.pay_feerefund_done(p_secret text, p_order uuid, p_user uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  update public.orders set status = 'refunded', fee_state = case when fee_state = 'charged' then 'refunded' else fee_state end, updated_at = now()
    where id = p_order and supplier_user = p_user and pay_route = 'other' and status in ('paid', 'shipped') returning * into o;
  if not found then return false; end if;
  if o.cafe_user is not null then
    insert into public.messages (sender_id, recipient_id, body)
      values (o.supplier_user, o.cafe_user, 'Order #' || o.number || E' is refunded in full.\n\nhttps://www.matchadb.com/orders?id=' || o.id);
  end if;
  return true;
end $$;
-- the café says it has paid / received: record the claim and hand the server what it needs to charge the wholesaler's fee
create or replace function public.pay_claim_info(p_secret text, p_order uuid, p_user uuid) returns json language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; b public.supplier_billing%rowtype;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  update public.orders set cafe_paid_claim_at = coalesce(cafe_paid_claim_at, now()), updated_at = now()
    where id = p_order and cafe_user = p_user and pay_route = 'other' and status = 'accepted' returning * into o;
  if not found then return null; end if;
  select * into b from public.supplier_billing where slug = o.slug and payment_method is not null;
  if not found then
    update public.orders set fee_state = 'failed', fee_failed_at = coalesce(fee_failed_at, now()) where id = o.id;
    return json_build_object('error', 'no_card');
  end if;
  return json_build_object('number', o.number, 'fee_cents', public.order_fee_for(o), 'customer', b.stripe_customer, 'payment_method', b.payment_method, 'livemode', b.livemode);
end $$;
-- a failed fee (card declined or removed) the supplier can retry: ids of the supplier's orders waiting on it
create or replace function public.pay_fees_failed(p_secret text, p_user uuid) returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  return (select coalesce(json_agg(o.id), '[]'::json) from public.orders o where o.supplier_user = p_user and o.pay_route = 'other' and o.status = 'accepted' and o.fee_state = 'failed' and o.cafe_paid_claim_at is not null);
end $$;
create or replace function public.pay_retry_info(p_secret text, p_order uuid, p_user uuid) returns json language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype; b public.supplier_billing%rowtype;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order and supplier_user = p_user and pay_route = 'other' and status = 'accepted' and fee_state = 'failed' and cafe_paid_claim_at is not null;
  if not found then return null; end if;
  select * into b from public.supplier_billing where slug = o.slug and payment_method is not null;
  if not found then return json_build_object('error', 'no_card'); end if;
  return json_build_object('number', o.number, 'fee_cents', public.order_fee_for(o), 'customer', b.stripe_customer, 'payment_method', b.payment_method, 'livemode', b.livemode);
end $$;
create or replace function public.pay_fee_failed(p_secret text, p_order uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  update public.orders set fee_state = 'failed', fee_failed_at = coalesce(fee_failed_at, now()) where id = p_order and pay_route = 'other' and status = 'accepted';
end $$;
-- the fee was charged on the café's say-so: the order becomes paid
create or replace function public.pay_claim_done(p_secret text, p_order uuid, p_fee integer, p_charge text) returns boolean language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  update public.orders set status = 'paid', paid_at = now(), pay_method = 'Confirmed paid by the café', fee_cents = p_fee, fee_charge = p_charge,
    fee_state = case when p_fee > 0 then 'charged' end, fee_failed_at = null, updated_at = now()
    where id = p_order and pay_route = 'other' and status = 'accepted' and cafe_paid_claim_at is not null returning * into o;
  if not found then return false; end if;
  if o.supplier_user is not null then
    insert into public.messages (sender_id, recipient_id, body)
      values (o.cafe_user, o.supplier_user, 'The café confirmed it paid for order #' || o.number || E'. It is now marked paid, and MatchaDB\'s fee was charged to your card on file. If you were not paid, open the order and press "I was not paid".\n\nhttps://www.matchadb.com/orders?id=' || o.id);
  end if;
  return true;
end $$;
-- the wholesaler says it was NOT paid although the café confirmed: the fee stays and a dispute is logged for the owner
create or replace function public.order_dispute(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.orders set dispute_at = coalesce(dispute_at, now()), updated_at = now()
    where id = p_id and supplier_user = auth.uid() and pay_route = 'other' and cafe_paid_claim_at is not null and status in ('accepted', 'paid');
  return found;
end $$;
revoke all on function public.order_dispute(uuid) from public, anon;
grant execute on function public.order_dispute(uuid) to authenticated;

revoke all on function public.pay_billing_get(text, text), public.pay_billing_by_customer(text, text), public.pay_billing_set(text, text, text, text, text, text, boolean), public.pay_supplier_slug(text, uuid),
  public.pay_markpaid_info(text, uuid, uuid), public.pay_markpaid_done(text, uuid, uuid, text, text, integer, text), public.pay_feerefund_info(text, uuid, uuid), public.pay_feerefund_done(text, uuid, uuid),
  public.pay_claim_info(text, uuid, uuid), public.pay_fees_failed(text, uuid), public.pay_retry_info(text, uuid, uuid), public.pay_fee_failed(text, uuid), public.pay_claim_done(text, uuid, integer, text) from public;
grant execute on function public.pay_billing_get(text, text), public.pay_billing_by_customer(text, text), public.pay_billing_set(text, text, text, text, text, text, boolean), public.pay_supplier_slug(text, uuid),
  public.pay_markpaid_info(text, uuid, uuid), public.pay_markpaid_done(text, uuid, uuid, text, text, integer, text), public.pay_feerefund_info(text, uuid, uuid), public.pay_feerefund_done(text, uuid, uuid),
  public.pay_claim_info(text, uuid, uuid), public.pay_fees_failed(text, uuid), public.pay_retry_info(text, uuid, uuid), public.pay_fee_failed(text, uuid), public.pay_claim_done(text, uuid, integer, text) to anon, authenticated;

-- decline / withdraw also works on an accepted quote that has not been paid
create or replace function public.order_close(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.orders set status = case when cafe_user = auth.uid() then 'declined' else 'cancelled' end, updated_at = now()
    where id = p_id and auth.uid() in (cafe_user, supplier_user) and status in ('sent', 'failed', 'accepted')
      and cafe_paid_claim_at is null;   -- once the café says it has paid, nobody can walk the order back
  return found;
end $$;
revoke all on function public.order_close(uuid) from public, anon;
grant execute on function public.order_close(uuid) to authenticated;

-- the list (b2b_flow.sql's version, plus sample and payment-route fields)
create or replace function public.orders_mine() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', o.id, 'number', o.number, 'slug', o.slug, 'side', case when o.supplier_user = auth.uid() then 'supplier' else 'cafe' end,
    'other', public.dm_name(case when o.supplier_user = auth.uid() then o.cafe_user else o.supplier_user end),
    'other_handle', public.dm_handle(case when o.supplier_user = auth.uid() then o.cafe_user else o.supplier_user end),
    'items', o.items, 'goods_cents', o.goods_cents, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'fee_cents', case when o.supplier_user = auth.uid() then o.fee_cents end,
    'fee_state', case when o.supplier_user = auth.uid() then o.fee_state end, 'cafe_paid_claim_at', o.cafe_paid_claim_at, 'dispute_at', case when o.supplier_user = auth.uid() then o.dispute_at end,
    'is_sample', o.is_sample, 'pay_route', o.pay_route, 'pay_instructions', o.pay_instructions, 'pay_method', o.pay_method, 'pay_reference', o.pay_reference,
    -- the wholesaler sees the address once the order is accepted or paid for; the café sees its own
    'ship_to', case when o.cafe_user = auth.uid() or o.status in ('processing', 'paid', 'shipped') then o.ship_to end,
    'reorder_asked_at', o.reorder_asked_at,
    'note', o.note, 'status', o.status, 'tracking', o.tracking, 'created_at', o.created_at, 'paid_at', o.paid_at) order by o.created_at desc), '[]'::json)
  from public.orders o where auth.uid() is not null and auth.uid() in (o.cafe_user, o.supplier_user);
$$;
revoke all on function public.orders_mine() from public, anon;
grant execute on function public.orders_mine() to authenticated;

-- Stripe checkout (b2b_flow.sql's version): only Stripe-route orders, and the fee comes from the shared rule
create or replace function public.pay_checkout_info(p_secret text, p_order uuid, p_user uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype; p public.supplier_payments%rowtype; fee integer := 0;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order and cafe_user = p_user and pay_route = 'stripe' and status in ('sent', 'failed');
  if not found then return null; end if;
  select * into p from public.supplier_payments where slug = o.slug and charges_enabled;
  if not found then return null; end if;
  fee := public.order_fee_for(o);
  return json_build_object('number', o.number, 'items', o.items, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'fee_cents', fee, 'stripe_account', p.stripe_account, 'livemode', p.livemode, 'ship_to', o.ship_to,
    'open_sessions', (select coalesce(json_agg(s.session_id), '[]'::json) from public.order_sessions s where s.order_id = o.id and s.created_at > now() - interval '1 day'));
end $$;

-- OWNER ONLY (not readable by the site or members):
--  fee_disputes: wholesalers who say they were not paid although the café confirmed (the fee stays; decide each by hand)
--  fee_unpaid: fees that failed to charge (card declined/removed), oldest first
--  fee_watch: wholesalers with 2+ full refunds in 60 days, or quotes with shipping+tax above 25% of goods
create or replace view public.fee_disputes as
  select o.number, o.slug, o.goods_cents / 100.0 as goods_usd, o.fee_cents / 100.0 as fee_usd, o.dispute_at, o.cafe_paid_claim_at, o.status
  from public.orders o where o.dispute_at is not null order by o.dispute_at;
create or replace view public.fee_unpaid as
  select o.number, o.slug, round(o.goods_cents * 0.10) / 100.0 as fee_usd, o.fee_failed_at
  from public.orders o where o.fee_state = 'failed' order by o.fee_failed_at;
create or replace view public.fee_watch as
  select 'refunds' as why, o.slug, count(*)::text as detail from public.orders o where o.status = 'refunded' and o.updated_at > now() - interval '60 days' group by o.slug having count(*) >= 2
  union all
  select 'shipping share', o.slug, ('order #' || o.number) from public.orders o
    where not o.is_sample and (o.shipping_cents + o.tax_cents) > o.goods_cents * 0.25 and o.created_at > now() - interval '60 days';
revoke all on public.fee_disputes, public.fee_unpaid, public.fee_watch from public, anon, authenticated;

select 'orders_samples_routes.sql done' as result;
