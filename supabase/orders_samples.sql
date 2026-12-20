-- Sample orders: no MatchaDB fee, and they do not start the café's 12-month fee period.
--  * The wholesaler ticks "This is a sample" when sending a quote.
--  * Guard against misuse: a sample is at most $100 of goods, and at most 3 per café per wholesaler.
-- Run once in the Supabase SQL editor. Safe to run twice.

alter table public.orders add column if not exists is_sample boolean not null default false;

-- the old 5-argument version must go, or a call without p_sample would be ambiguous
drop function if exists public.order_create(text, jsonb, integer, integer, text);

create or replace function public.order_create(p_with text, p_items jsonb, p_shipping integer, p_tax integer, p_note text, p_sample boolean default false) returns json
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
  if coalesce(p_sample, false) then
    if goods > 10000 then return json_build_object('ok', false, 'error', 'sample_size'); end if;
    if (select count(*) from public.orders where supplier_user = me and cafe_user = o and is_sample and status not in ('declined', 'cancelled')) >= 3 then
      return json_build_object('ok', false, 'error', 'sample_limit');
    end if;
  end if;
  if (select count(*) from public.orders where supplier_user = me and created_at > now() - interval '1 day') >= 100 then return json_build_object('ok', false, 'error', 'rate'); end if;
  select x.cafe_id into cafe from public.cafe_owners x where x.user_id = o order by x.created_at limit 1;
  insert into public.orders (slug, supplier_user, cafe_user, cafe_id, items, goods_cents, shipping_cents, tax_cents, note, is_sample)
    values (s, me, o, cafe, clean, goods, coalesce(p_shipping, 0), coalesce(p_tax, 0), nullif(left(btrim(coalesce(p_note, '')), 600), ''), coalesce(p_sample, false))
    returning id, number into oid, num;
  insert into public.messages (sender_id, recipient_id, body)
    values (me, o, case when coalesce(p_sample, false) then 'Sample quote #' else 'Quote #' end || num || E'\n\nView and pay: https://www.matchadb.com/orders?id=' || oid);
  return json_build_object('ok', true, 'id', oid, 'number', num);
end $$;
revoke all on function public.order_create(text, jsonb, integer, integer, text, boolean) from public, anon;
grant execute on function public.order_create(text, jsonb, integer, integer, text, boolean) to authenticated;

-- list: carries the sample flag
create or replace function public.orders_mine() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', o.id, 'number', o.number, 'slug', o.slug, 'side', case when o.supplier_user = auth.uid() then 'supplier' else 'cafe' end,
    'other', public.dm_name(case when o.supplier_user = auth.uid() then o.cafe_user else o.supplier_user end),
    'other_handle', public.dm_handle(case when o.supplier_user = auth.uid() then o.cafe_user else o.supplier_user end),
    'items', o.items, 'goods_cents', o.goods_cents, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'fee_cents', case when o.supplier_user = auth.uid() then o.fee_cents end, 'is_sample', o.is_sample,
    'note', o.note, 'status', o.status, 'tracking', o.tracking, 'created_at', o.created_at, 'paid_at', o.paid_at) order by o.created_at desc), '[]'::json)
  from public.orders o where auth.uid() is not null and auth.uid() in (o.cafe_user, o.supplier_user);
$$;
revoke all on function public.orders_mine() from public, anon;
grant execute on function public.orders_mine() to authenticated;

-- fee: none on samples, and a paid sample does not start the 12-month period
create or replace function public.pay_checkout_info(p_secret text, p_order uuid, p_user uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype; p public.supplier_payments%rowtype; first_paid timestamptz; fee integer := 0;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order and cafe_user = p_user and status in ('sent', 'failed');
  if not found then return null; end if;
  select * into p from public.supplier_payments where slug = o.slug and charges_enabled;
  if not found then return null; end if;
  select min(paid_at) into first_paid from public.orders where cafe_user = o.cafe_user and slug = o.slug and paid_at is not null and status in ('paid', 'shipped') and not is_sample;
  if not o.is_sample and (p.fee_free_until is null or current_date > p.fee_free_until) and (first_paid is null or now() < first_paid + interval '12 months') then
    fee := round(o.goods_cents * 0.10);
  end if;
  return json_build_object('number', o.number, 'items', o.items, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'fee_cents', fee, 'stripe_account', p.stripe_account, 'livemode', p.livemode,
    'open_sessions', (select coalesce(json_agg(s.session_id), '[]'::json) from public.order_sessions s where s.order_id = o.id and s.created_at > now() - interval '1 day'));
end $$;

-- the quote form ticks "sample" by itself when the café's latest request to this wholesaler was a sample request
-- (made from our sample button) and no quote has been sent since. The wholesaler can still untick it.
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
