-- MatchaDB (2026-12-07): quotes, orders and payments between cafés and wholesalers through Stripe Connect.
--
--  * A wholesaler that has connected Stripe sends a quote to a café that wrote to it first (cafés start every conversation).
--  * The café pays on Stripe Checkout. The charge is made ON the wholesaler's own Stripe account (a "direct charge"), so the
--    wholesaler is the seller and handles refunds and disputes. MatchaDB's fee is taken by Stripe from that charge.
--  * Fee: 10% of the goods (not shipping or tax) for the first 12 months of a café buying from that wholesaler; 0 before
--    supplier_payments.fee_free_until (set by hand for founding wholesalers).
--  * Nothing in the browser can mark an order paid. Only the site's server can, through the pay_* functions, which need the
--    secret stored in Vault as orders_server_secret. A payment counts only if its Checkout session was made by the server for
--    that order, on that wholesaler's account, for that exact amount.
--
-- Run once in the Supabase SQL editor (safe to re-run). Needs business_messages.sql and supplier_requests.sql.
-- Then, once, run by the site owner and never committed:
--   select vault.create_secret('<the same long random value as ORDERS_SERVER_SECRET>', 'orders_server_secret');

create table if not exists public.supplier_payments (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,80}$'),
  stripe_account text not null unique check (stripe_account ~ '^acct_[A-Za-z0-9]+$'),
  charges_enabled boolean not null default false,
  details_submitted boolean not null default false,
  livemode boolean not null default false,
  fee_free_until date,
  updated_at timestamptz not null default now()
);
alter table public.supplier_payments enable row level security;
revoke all on table public.supplier_payments from anon, authenticated;
grant select on table public.supplier_payments to authenticated;
drop policy if exists "supplier payments: owner read" on public.supplier_payments;
create policy "supplier payments: owner read" on public.supplier_payments for select to authenticated
  using (exists (select 1 from public.supplier_owners o where o.slug = supplier_payments.slug and o.user_id = auth.uid()));

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity,
  slug text not null check (slug ~ '^[a-z0-9-]{2,80}$'),
  supplier_user uuid references auth.users (id) on delete set null,
  cafe_user uuid references auth.users (id) on delete set null,
  cafe_id text,
  items jsonb not null,
  goods_cents integer not null check (goods_cents between 50 and 5000000),
  shipping_cents integer not null default 0 check (shipping_cents between 0 and 1000000),
  tax_cents integer not null default 0 check (tax_cents between 0 and 1000000),
  total_cents integer generated always as (goods_cents + shipping_cents + tax_cents) stored,
  note text check (note is null or char_length(note) <= 600),
  status text not null default 'sent' check (status in ('sent', 'processing', 'paid', 'failed', 'shipped', 'refunded', 'declined', 'cancelled')),
  fee_cents integer,
  payment_intent text,
  tracking text check (tracking is null or char_length(tracking) <= 200),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  shipped_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists orders_cafe_idx on public.orders (cafe_user, created_at desc);
create index if not exists orders_supplier_idx on public.orders (supplier_user, created_at desc);
create index if not exists orders_intent_idx on public.orders (payment_intent);
alter table public.orders enable row level security;
revoke all on table public.orders from anon, authenticated;
grant select on table public.orders to authenticated;
drop policy if exists "orders: the two sides read" on public.orders;
create policy "orders: the two sides read" on public.orders for select to authenticated using (auth.uid() in (cafe_user, supplier_user));

-- every Checkout session the server opened for an order
create table if not exists public.order_sessions (
  session_id text primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  amount_cents integer not null,
  fee_cents integer not null,
  created_at timestamptz not null default now()
);
alter table public.order_sessions enable row level security;
revoke all on table public.order_sessions from anon, authenticated;

-- ---------------------------------------------------------------- what the two sides can do
-- May I send this conversation partner a quote? Returns my listing's slug, or null.
create or replace function public.order_quote_slug(p_with text) returns text
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; s text;
begin
  if me is null then return null; end if;
  o := public.dm_resolve(p_with);
  if o is null or o = me then return null; end if;
  if not exists (select 1 from public.profiles where id = o and account_type = 'cafe_owner') then return null; end if;
  select x.slug into s from public.supplier_owners x join public.supplier_payments p on p.slug = x.slug and p.charges_enabled
    where x.user_id = me order by x.created_at limit 1;
  if s is null then return null; end if;
  -- the café wrote first
  if not exists (select 1 from public.messages m where m.sender_id = o and m.recipient_id = me)
     and not exists (select 1 from public.supplier_requests r where r.cafe_user = o and r.slug = s) then return null; end if;
  if exists (select 1 from public.dm_blocks where (blocker_id = o and blocked_id = me) or (blocker_id = me and blocked_id = o)) then return null; end if;
  return s;
end $$;
revoke all on function public.order_quote_slug(text) from public, anon;
grant execute on function public.order_quote_slug(text) to authenticated;

create or replace function public.order_create(p_with text, p_items jsonb, p_shipping integer, p_tax integer, p_note text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; s text; cafe text; it jsonb; n text; q integer; u integer; goods bigint := 0; clean jsonb := '[]'::jsonb; oid uuid; num bigint;
begin
  s := public.order_quote_slug(p_with);
  if s is null then return json_build_object('ok', false, 'error', 'not_allowed'); end if;
  o := public.dm_resolve(p_with);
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
  if (select count(*) from public.orders where supplier_user = me and created_at > now() - interval '1 day') >= 100 then return json_build_object('ok', false, 'error', 'rate'); end if;
  select x.cafe_id into cafe from public.cafe_owners x where x.user_id = o order by x.created_at limit 1;
  insert into public.orders (slug, supplier_user, cafe_user, cafe_id, items, goods_cents, shipping_cents, tax_cents, note)
    values (s, me, o, cafe, clean, goods, coalesce(p_shipping, 0), coalesce(p_tax, 0), nullif(left(btrim(coalesce(p_note, '')), 600), ''))
    returning id, number into oid, num;
  insert into public.messages (sender_id, recipient_id, body)
    values (me, o, 'Quote #' || num || E'\n\nView and pay: https://www.matchadb.com/orders?id=' || oid);
  return json_build_object('ok', true, 'id', oid, 'number', num);
end $$;
revoke all on function public.order_create(text, jsonb, integer, integer, text) from public, anon;
grant execute on function public.order_create(text, jsonb, integer, integer, text) to authenticated;

create or replace function public.orders_mine() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', o.id, 'number', o.number, 'slug', o.slug, 'side', case when o.supplier_user = auth.uid() then 'supplier' else 'cafe' end,
    'other', public.dm_name(case when o.supplier_user = auth.uid() then o.cafe_user else o.supplier_user end),
    'other_handle', public.dm_handle(case when o.supplier_user = auth.uid() then o.cafe_user else o.supplier_user end),
    'items', o.items, 'goods_cents', o.goods_cents, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'fee_cents', case when o.supplier_user = auth.uid() then o.fee_cents end,
    'note', o.note, 'status', o.status, 'tracking', o.tracking, 'created_at', o.created_at, 'paid_at', o.paid_at) order by o.created_at desc), '[]'::json)
  from public.orders o where auth.uid() is not null and auth.uid() in (o.cafe_user, o.supplier_user);
$$;
revoke all on function public.orders_mine() from public, anon;
grant execute on function public.orders_mine() to authenticated;

-- the café declines, or the wholesaler withdraws, a quote that has not been paid
create or replace function public.order_close(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.orders set status = case when cafe_user = auth.uid() then 'declined' else 'cancelled' end, updated_at = now()
    where id = p_id and auth.uid() in (cafe_user, supplier_user) and status in ('sent', 'failed');
  return found;
end $$;
revoke all on function public.order_close(uuid) from public, anon;
grant execute on function public.order_close(uuid) to authenticated;

create or replace function public.order_shipped(p_id uuid, p_tracking text) returns boolean language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  update public.orders set status = 'shipped', tracking = nullif(left(btrim(coalesce(p_tracking, '')), 200), ''), shipped_at = now(), updated_at = now()
    where id = p_id and supplier_user = auth.uid() and status = 'paid' returning * into o;
  if not found then return false; end if;
  if o.cafe_user is not null then
    insert into public.messages (sender_id, recipient_id, body)
      values (o.supplier_user, o.cafe_user, 'Order #' || o.number || ' has shipped.' || coalesce(E'\nTracking: ' || o.tracking, '') || E'\n\nhttps://www.matchadb.com/orders?id=' || o.id);
  end if;
  return true;
end $$;
revoke all on function public.order_shipped(uuid, text) from public, anon;
grant execute on function public.order_shipped(uuid, text) to authenticated;

-- the café asks for the same again; the wholesaler answers with a fresh quote at its current prices
create or replace function public.order_reorder(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; lines text;
begin
  select * into o from public.orders where id = p_id and cafe_user = auth.uid() and status in ('paid', 'shipped');
  if not found or o.supplier_user is null then return false; end if;
  select string_agg((x->>'qty') || ' x ' || (x->>'name'), E'\n') into lines from jsonb_array_elements(o.items) x;
  if exists (select 1 from public.messages where sender_id = auth.uid() and recipient_id = o.supplier_user and body like 'Reorder of order #' || o.number || '%' and created_at > now() - interval '1 day') then return true; end if;
  if exists (select 1 from public.dm_blocks where (blocker_id = o.supplier_user and blocked_id = auth.uid()) or (blocker_id = auth.uid() and blocked_id = o.supplier_user)) then return false; end if;
  insert into public.messages (sender_id, recipient_id, body) values (auth.uid(), o.supplier_user, left('Reorder of order #' || o.number || E'\n\n' || lines, 1000));
  return true;
end $$;
revoke all on function public.order_reorder(uuid) from public, anon;
grant execute on function public.order_reorder(uuid) to authenticated;

-- ---------------------------------------------------------------- the site's server only (needs the Vault secret)
create or replace function public.pay_secret_ok(p_secret text) returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  return char_length(coalesce(p_secret, '')) >= 32
     and exists (select 1 from vault.decrypted_secrets where name = 'orders_server_secret' and btrim(decrypted_secret) = p_secret);
end $$;
revoke all on function public.pay_secret_ok(text) from public, anon, authenticated;

create or replace function public.pay_account_get(p_secret text, p_slug text) returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  return (select row_to_json(p) from public.supplier_payments p where p.slug = p_slug);
end $$;

create or replace function public.pay_account_set(p_secret text, p_slug text, p_account text, p_charges boolean, p_details boolean, p_live boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  insert into public.supplier_payments (slug, stripe_account, charges_enabled, details_submitted, livemode)
    values (p_slug, p_account, p_charges, p_details, p_live)
  on conflict (slug) do update set stripe_account = excluded.stripe_account, charges_enabled = excluded.charges_enabled,
    details_submitted = excluded.details_submitted, livemode = excluded.livemode, updated_at = now();
end $$;

-- everything the server needs to open a Checkout session for this café, including the fee
create or replace function public.pay_checkout_info(p_secret text, p_order uuid, p_user uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype; p public.supplier_payments%rowtype; first_paid timestamptz; fee integer := 0;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order and cafe_user = p_user and status in ('sent', 'failed');
  if not found then return null; end if;
  select * into p from public.supplier_payments where slug = o.slug and charges_enabled;
  if not found then return null; end if;
  select min(paid_at) into first_paid from public.orders where cafe_user = o.cafe_user and slug = o.slug and paid_at is not null and status in ('paid', 'shipped');
  if (p.fee_free_until is null or current_date > p.fee_free_until) and (first_paid is null or now() < first_paid + interval '12 months') then
    fee := round(o.goods_cents * 0.10);
  end if;
  return json_build_object('number', o.number, 'items', o.items, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'fee_cents', fee, 'stripe_account', p.stripe_account, 'livemode', p.livemode,
    'open_sessions', (select coalesce(json_agg(s.session_id), '[]'::json) from public.order_sessions s where s.order_id = o.id and s.created_at > now() - interval '1 day'));
end $$;

create or replace function public.pay_session_add(p_secret text, p_order uuid, p_session text, p_amount integer, p_fee integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  insert into public.order_sessions (session_id, order_id, amount_cents, fee_cents) values (p_session, p_order, p_amount, p_fee) on conflict do nothing;
end $$;

-- a Stripe event about a Checkout session: p_outcome is processing | paid | failed
create or replace function public.pay_session_event(p_secret text, p_session text, p_account text, p_amount integer, p_intent text, p_outcome text) returns text
language plpgsql security definer set search_path = public as $$
declare s public.order_sessions%rowtype; o public.orders%rowtype;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  if p_outcome not in ('processing', 'paid', 'failed') then return 'bad_outcome'; end if;
  select * into s from public.order_sessions where session_id = p_session;
  if not found then return 'unknown_session'; end if;
  select * into o from public.orders where id = s.order_id for update;
  if not exists (select 1 from public.supplier_payments where slug = o.slug and stripe_account = p_account) then return 'wrong_account'; end if;
  if p_amount is distinct from o.total_cents or s.amount_cents <> o.total_cents then return 'wrong_amount'; end if;
  -- events can arrive twice or out of order: a paid, shipped or refunded order never goes backwards
  if o.status in ('paid', 'shipped', 'refunded') then return 'already'; end if;
  if p_outcome = 'failed' and o.status <> 'processing' then return 'ignored'; end if;
  update public.orders set status = p_outcome, payment_intent = coalesce(p_intent, payment_intent), updated_at = now(),
    fee_cents = case when p_outcome = 'failed' then null else s.fee_cents end,
    paid_at = case when p_outcome = 'paid' then now() end where id = o.id;
  if p_outcome = 'paid' and o.cafe_user is not null and o.supplier_user is not null then
    insert into public.messages (sender_id, recipient_id, body)
      values (o.cafe_user, o.supplier_user, 'Order #' || o.number || E' is paid.\n\nhttps://www.matchadb.com/orders?id=' || o.id);
  end if;
  return 'ok';
end $$;

create or replace function public.pay_refunded(p_secret text, p_intent text, p_account text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  update public.orders o set status = 'refunded', updated_at = now()
    where o.payment_intent = p_intent and exists (select 1 from public.supplier_payments p where p.slug = o.slug and p.stripe_account = p_account);
end $$;

create or replace function public.pay_account_update(p_secret text, p_account text, p_charges boolean, p_details boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  update public.supplier_payments set charges_enabled = p_charges, details_submitted = p_details, updated_at = now() where stripe_account = p_account;
end $$;

revoke all on function public.pay_account_get(text, text), public.pay_account_set(text, text, text, boolean, boolean, boolean), public.pay_checkout_info(text, uuid, uuid),
  public.pay_session_add(text, uuid, text, integer, integer), public.pay_session_event(text, text, text, integer, text, text), public.pay_refunded(text, text, text),
  public.pay_account_update(text, text, boolean, boolean) from public;
grant execute on function public.pay_account_get(text, text), public.pay_account_set(text, text, text, boolean, boolean, boolean), public.pay_checkout_info(text, uuid, uuid),
  public.pay_session_add(text, uuid, text, integer, integer), public.pay_session_event(text, text, text, integer, text, text), public.pay_refunded(text, text, text),
  public.pay_account_update(text, text, boolean, boolean) to anon, authenticated;

select 'orders.sql done' as result;
