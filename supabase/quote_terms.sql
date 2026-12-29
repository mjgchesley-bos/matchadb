-- MatchaDB (2026-12-28): structured quotes and wholesalers outside the US. Run AFTER orders.sql, b2b_flow.sql and orders_samples_routes.sql.
-- Safe to run twice. Changes nothing for existing orders (they stay US dollars, no expiry).
--
--  * CURRENCY: a quote can be written in any of the currencies in currency_scale(). Stripe (pay on MatchaDB) stays US dollars only,
--    because the wholesaler's Stripe account is created in the US; wholesalers elsewhere quote through "paid another way" in their own
--    currency. Amounts are always stored as hundredths of the currency's main unit (yen too: ¥3,500 is stored as 350000), so every limit
--    below is multiplied by currency_scale() to be about the same real value as it is in dollars.
--  * QUOTE TERMS: each line can carry a unit ("per kg", "100 g tin"); a quote has an expiry (valid_until, default 14 days), an optional
--    lead time in days and an optional trade term (EXW, FCA, FOB, CIF, DAP, DDP). An expired quote cannot be accepted or paid.
--  * MatchaDB's 10% fee is charged in the order's currency (the site does the Stripe conversion; see src/lib/pay-fee.ts).
--
-- Switching on the "paid another way" route itself is still the owner's step:  update public.orders_switch set other_route = true;

-- ---------------------------------------------------------------- currencies
-- roughly how many of each currency are worth one US dollar, rounded to a simple number; used only to scale limits
create or replace function public.currency_scale(c text) returns integer language sql immutable as $$
  select case lower(coalesce(c, ''))
    when 'usd' then 1 when 'eur' then 1 when 'gbp' then 1 when 'chf' then 1
    when 'cad' then 2 when 'aud' then 2 when 'nzd' then 2 when 'sgd' then 2
    when 'dkk' then 7 when 'hkd' then 8 when 'sek' then 10 when 'nok' then 10
    when 'thb' then 35 when 'jpy' then 150
    else null end;
$$;
grant execute on function public.currency_scale(text) to anon, authenticated;

alter table public.orders add column if not exists currency text not null default 'usd';
alter table public.orders add column if not exists valid_until timestamptz;
alter table public.orders add column if not exists lead_days integer;
alter table public.orders add column if not exists incoterm text;

do $$ declare c text; begin
  -- the old fixed dollar limits on the three amounts: replaced by wide ones here, and the real limits live in order_create()
  foreach c in array array['orders_goods_cents_check', 'orders_shipping_cents_check', 'orders_tax_cents_check'] loop
    execute format('alter table public.orders drop constraint if exists %I', c);
  end loop;
  alter table public.orders drop constraint if exists orders_amounts_check;
  alter table public.orders add constraint orders_amounts_check check (goods_cents between 50 and 1000000000 and shipping_cents between 0 and 200000000 and tax_cents between 0 and 200000000);
  alter table public.orders drop constraint if exists orders_terms_check;
  alter table public.orders add constraint orders_terms_check check (public.currency_scale(currency) is not null
    and (lead_days is null or lead_days between 0 and 365) and (incoterm is null or incoterm in ('EXW', 'FCA', 'FOB', 'CIF', 'DAP', 'DDP')));
end $$;

-- ---------------------------------------------------------------- a quote, with its terms
drop function if exists public.order_create(text, jsonb, integer, integer, text, boolean, text, text);
create or replace function public.order_create(p_with text, p_items jsonb, p_shipping integer, p_tax integer, p_note text,
  p_sample boolean default false, p_route text default 'stripe', p_instructions text default null,
  p_currency text default 'usd', p_valid_days integer default 14, p_lead_days integer default null, p_incoterm text default null) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; s text; cafe text; it jsonb; n text; un text; q integer; u bigint; goods bigint := 0; clean jsonb := '[]'::jsonb; oid uuid; num bigint;
        route text := coalesce(p_route, 'stripe'); instr text := nullif(left(btrim(coalesce(p_instructions, '')), 600), '');
        cur text := lower(btrim(coalesce(p_currency, 'usd'))); sc integer; days integer := coalesce(p_valid_days, 14);
        inco text := nullif(upper(btrim(coalesce(p_incoterm, ''))), '');
begin
  s := public.order_quote_slug(p_with);
  if s is null then return json_build_object('ok', false, 'error', 'not_allowed'); end if;
  o := public.dm_resolve(p_with);
  sc := public.currency_scale(cur);
  if sc is null then return json_build_object('ok', false, 'error', 'currency'); end if;
  if route not in ('stripe', 'other') then return json_build_object('ok', false, 'error', 'route'); end if;
  if route = 'stripe' and cur <> 'usd' then return json_build_object('ok', false, 'error', 'stripe_usd'); end if;
  if route = 'stripe' and not exists (select 1 from public.supplier_payments p where p.slug = s and p.charges_enabled) then return json_build_object('ok', false, 'error', 'no_stripe'); end if;
  if route = 'other' and (not public.orders_other_on() or instr is null or char_length(instr) < 3) then return json_build_object('ok', false, 'error', 'instructions'); end if;
  if route = 'other' and not exists (select 1 from public.supplier_billing b where b.slug = s and b.payment_method is not null) then return json_build_object('ok', false, 'error', 'no_card'); end if;
  if exists (select 1 from public.orders x where x.supplier_user = me and x.fee_state = 'failed') then return json_build_object('ok', false, 'error', 'fee_overdue'); end if;
  if days not between 1 and 90 then return json_build_object('ok', false, 'error', 'valid'); end if;
  if p_lead_days is not null and p_lead_days not between 0 and 365 then return json_build_object('ok', false, 'error', 'lead'); end if;
  if inco is not null and inco not in ('EXW', 'FCA', 'FOB', 'CIF', 'DAP', 'DDP') then return json_build_object('ok', false, 'error', 'incoterm'); end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then return json_build_object('ok', false, 'error', 'items'); end if;
  for it in select * from jsonb_array_elements(p_items) loop
    n := btrim(coalesce(it->>'name', ''));
    un := nullif(left(btrim(regexp_replace(coalesce(it->>'unit', ''), '[[:cntrl:]]+', ' ', 'g')), 24), '');
    if char_length(n) not between 1 and 120 or coalesce(it->>'qty', '') !~ '^[0-9]{1,4}$' or coalesce(it->>'unit_cents', '') !~ '^[0-9]{1,9}$' then
      return json_build_object('ok', false, 'error', 'items');
    end if;
    q := (it->>'qty')::integer; u := (it->>'unit_cents')::bigint;
    if q < 1 or u < 1 then return json_build_object('ok', false, 'error', 'items'); end if;
    goods := goods + q::bigint * u;
    clean := clean || jsonb_build_object('name', n, 'qty', q, 'unit_cents', u) || case when un is not null then jsonb_build_object('unit', un) else '{}'::jsonb end;
  end loop;
  if goods < 50 * sc or goods > 5000000::bigint * sc or coalesce(p_shipping, 0) not between 0 and 1000000::bigint * sc or coalesce(p_tax, 0) not between 0 and 1000000::bigint * sc then
    return json_build_object('ok', false, 'error', 'amount');
  end if;
  -- goods cannot be hidden in the shipping or tax lines (the fee is on goods)
  if not coalesce(p_sample, false) and coalesce(p_shipping, 0) + coalesce(p_tax, 0) > greatest(round(goods * 0.35), 10000::bigint * sc) then
    return json_build_object('ok', false, 'error', 'shipping_high');
  end if;
  if coalesce(p_sample, false) and coalesce(p_shipping, 0) + coalesce(p_tax, 0) > 5000::bigint * sc then return json_build_object('ok', false, 'error', 'shipping_high'); end if;
  if coalesce(p_sample, false) then
    if goods > 10000::bigint * sc then return json_build_object('ok', false, 'error', 'sample_size'); end if;
    if (select count(*) from public.orders where supplier_user = me and cafe_user = o and is_sample and status not in ('declined', 'cancelled')) >= 3 then
      return json_build_object('ok', false, 'error', 'sample_limit');
    end if;
  end if;
  if (select count(*) from public.orders where supplier_user = me and created_at > now() - interval '1 day') >= 100 then return json_build_object('ok', false, 'error', 'rate'); end if;
  select x.cafe_id into cafe from public.cafe_owners x where x.user_id = o order by x.created_at limit 1;
  insert into public.orders (slug, supplier_user, cafe_user, cafe_id, items, goods_cents, shipping_cents, tax_cents, note, is_sample, pay_route, pay_instructions,
                             currency, valid_until, lead_days, incoterm)
    values (s, me, o, cafe, clean, goods, coalesce(p_shipping, 0), coalesce(p_tax, 0), nullif(left(btrim(coalesce(p_note, '')), 600), ''), coalesce(p_sample, false), route,
            case when route = 'other' then instr end, cur, now() + make_interval(days => days), p_lead_days, inco)
    returning id, number into oid, num;
  insert into public.messages (sender_id, recipient_id, body)
    values (me, o, case when coalesce(p_sample, false) then 'Sample quote #' else 'Quote #' end || num || E'\n\nView: https://www.matchadb.com/orders?id=' || oid);
  return json_build_object('ok', true, 'id', oid, 'number', num);
end $$;
revoke all on function public.order_create(text, jsonb, integer, integer, text, boolean, text, text, text, integer, integer, text) from public, anon;
grant execute on function public.order_create(text, jsonb, integer, integer, text, boolean, text, text, text, integer, integer, text) to authenticated;

-- ---------------------------------------------------------------- an expired quote cannot be accepted or paid
create or replace function public.order_accept(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  update public.orders set status = 'accepted', updated_at = now()
    where id = p_id and cafe_user = auth.uid() and pay_route = 'other' and status = 'sent' and ship_to is not null
      and (valid_until is null or valid_until > now()) returning * into o;
  if not found then return false; end if;
  if o.supplier_user is not null then
    insert into public.messages (sender_id, recipient_id, body)
      values (o.cafe_user, o.supplier_user, 'Quote #' || o.number || E' is accepted. The café will pay as you described. When the money arrives, mark the order paid.\n\nhttps://www.matchadb.com/orders?id=' || o.id);
  end if;
  return true;
end $$;
revoke all on function public.order_accept(uuid) from public, anon;
grant execute on function public.order_accept(uuid) to authenticated;

create or replace function public.pay_checkout_info(p_secret text, p_order uuid, p_user uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype; p public.supplier_payments%rowtype; fee integer := 0;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order and cafe_user = p_user and pay_route = 'stripe' and status in ('sent', 'failed')
    and (valid_until is null or valid_until > now());
  if not found then return null; end if;
  select * into p from public.supplier_payments where slug = o.slug and charges_enabled;
  if not found then return null; end if;
  fee := public.order_fee_for(o);
  return json_build_object('number', o.number, 'items', o.items, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'currency', o.currency,
    'fee_cents', fee, 'stripe_account', p.stripe_account, 'livemode', p.livemode, 'ship_to', o.ship_to,
    'open_sessions', (select coalesce(json_agg(s.session_id), '[]'::json) from public.order_sessions s where s.order_id = o.id and s.created_at > now() - interval '1 day'));
end $$;

-- the currency of an order, for the site's fee charge (server only)
create or replace function public.pay_order_currency(p_secret text, p_order uuid) returns text language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  return coalesce((select currency from public.orders where id = p_order), 'usd');
end $$;
revoke all on function public.pay_order_currency(text, uuid) from public;
grant execute on function public.pay_order_currency(text, uuid) to anon, authenticated;

-- ---------------------------------------------------------------- both sides see the terms
create or replace function public.orders_mine() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', o.id, 'number', o.number, 'slug', o.slug, 'side', case when o.supplier_user = auth.uid() then 'supplier' else 'cafe' end,
    'other', public.dm_name(case when o.supplier_user = auth.uid() then o.cafe_user else o.supplier_user end),
    'other_handle', public.dm_handle(case when o.supplier_user = auth.uid() then o.cafe_user else o.supplier_user end),
    'items', o.items, 'goods_cents', o.goods_cents, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'currency', o.currency, 'valid_until', o.valid_until, 'lead_days', o.lead_days, 'incoterm', o.incoterm,
    'fee_cents', case when o.supplier_user = auth.uid() then o.fee_cents end,
    'fee_state', case when o.supplier_user = auth.uid() then o.fee_state end, 'cafe_paid_claim_at', o.cafe_paid_claim_at, 'dispute_at', case when o.supplier_user = auth.uid() then o.dispute_at end,
    'is_sample', o.is_sample, 'pay_route', o.pay_route, 'pay_instructions', o.pay_instructions, 'pay_method', o.pay_method, 'pay_reference', o.pay_reference,
    'ship_to', case when o.cafe_user = auth.uid() or o.status in ('processing', 'paid', 'shipped') then o.ship_to end,
    'reorder_asked_at', o.reorder_asked_at,
    'note', o.note, 'status', o.status, 'tracking', o.tracking, 'created_at', o.created_at, 'paid_at', o.paid_at) order by o.created_at desc), '[]'::json)
  from public.orders o where auth.uid() is not null and auth.uid() in (o.cafe_user, o.supplier_user);
$$;
revoke all on function public.orders_mine() from public, anon;
grant execute on function public.orders_mine() to authenticated;

-- the owner's views now say which currency each amount is in
create or replace view public.fee_disputes as
  select o.number, o.slug, o.goods_cents / 100.0 as goods_usd, o.fee_cents / 100.0 as fee_usd, o.dispute_at, o.cafe_paid_claim_at, o.status, o.currency
  from public.orders o where o.dispute_at is not null order by o.dispute_at;
create or replace view public.fee_unpaid as
  select o.number, o.slug, round(o.goods_cents * 0.10) / 100.0 as fee_usd, o.fee_failed_at, o.currency
  from public.orders o where o.fee_state = 'failed' order by o.fee_failed_at;
revoke all on public.fee_disputes, public.fee_unpaid from public, anon, authenticated;

select 'quote_terms.sql done' as result;
