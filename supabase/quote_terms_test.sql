-- Checks quote_terms.sql with two throwaway accounts. It ALWAYS ends by raising an error, which undoes everything it did
-- (accounts, orders, messages, the temporary switch). Success reads: RESULT all N checks passed.
do $$
declare
  w uuid := gen_random_uuid(); c uuid := gen_random_uuid(); k text := 'test-secret-' || gen_random_uuid()::text;
  s text := 'zz-test-wholesaler'; cafe text := 'deadbeef00'; r json; oid uuid; oid2 uuid; fails text := ''; n integer := 0; row json;
  items jsonb := '[{"name":"Test matcha 1 kg","qty":2,"unit_cents":10000,"unit":"kg"}]';
  yen jsonb := '[{"name":"Uji matcha 1 kg","qty":1,"unit_cents":35000000,"unit":"kg"}]';
  who_c text := 'cafe:deadbeef00';
begin
  insert into auth.users (id, email) values (w, 'w-' || w || '@example.invalid'), (c, 'c-' || c || '@example.invalid');
  insert into public.profiles (id, display_name) values (w, 'zzw' || left(replace(w::text, '-', ''), 12)), (c, 'zzc' || left(replace(c::text, '-', ''), 12)) on conflict (id) do nothing;
  update public.profiles set account_type = 'wholesaler', business_name = 'Test Wholesaler', accept_dms = true where id = w;
  update public.profiles set account_type = 'cafe_owner', business_name = 'Test Cafe', accept_dms = true where id = c;
  insert into public.supplier_owners (slug, user_id) values (s, w);
  insert into public.cafe_owners (cafe_id, user_id) values (cafe, c);
  delete from vault.secrets where name = 'orders_server_secret';
  perform vault.create_secret(k, 'orders_server_secret');
  perform public.pay_account_set(k, s, 'acct_test1', true, true, false);
  insert into public.messages (sender_id, recipient_id, body) values (c, w, 'Can you quote 2 kg?');
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);

  -- a plain dollar quote still works, and carries its terms
  r := public.order_create(who_c, items, 500, 0, 'note', false, 'stripe', null, 'usd', 14, 10, 'DAP');
  n := n + 1; if not (r->>'ok')::boolean then fails := fails || ' usd_create:' || coalesce(r->>'error', '?'); end if;
  oid := (r->>'id')::uuid;
  row := (select x from json_array_elements(public.orders_mine()) x where (x->>'id')::uuid = oid);
  n := n + 1; if row->>'currency' <> 'usd' or (row->>'lead_days')::int <> 10 or row->>'incoterm' <> 'DAP' or row->'items'->0->>'unit' <> 'kg' then fails := fails || ' terms_back:' || row::text; end if;
  n := n + 1; if (select valid_until from public.orders where id = oid) not between now() + interval '13 days' and now() + interval '15 days' then fails := fails || ' default_expiry'; end if;
  -- the old five-argument call still works too
  n := n + 1; if not (public.order_create(who_c, items, 0, 0, null)->>'ok')::boolean then fails := fails || ' old_call'; end if;

  -- things that must be refused
  n := n + 1; if public.order_create(who_c, items, 0, 0, null, false, 'stripe', null, 'jpy')->>'error' is distinct from 'stripe_usd' then fails := fails || ' stripe_jpy'; end if;
  n := n + 1; if public.order_create(who_c, items, 0, 0, null, false, 'stripe', null, 'xyz')->>'error' is distinct from 'currency' then fails := fails || ' bad_currency'; end if;
  n := n + 1; if public.order_create(who_c, items, 0, 0, null, false, 'stripe', null, 'usd', 0)->>'error' is distinct from 'valid' then fails := fails || ' valid_0'; end if;
  n := n + 1; if public.order_create(who_c, items, 0, 0, null, false, 'stripe', null, 'usd', 91)->>'error' is distinct from 'valid' then fails := fails || ' valid_91'; end if;
  n := n + 1; if public.order_create(who_c, items, 0, 0, null, false, 'stripe', null, 'usd', 14, 400)->>'error' is distinct from 'lead' then fails := fails || ' lead_400'; end if;
  n := n + 1; if public.order_create(who_c, items, 0, 0, null, false, 'stripe', null, 'usd', 14, null, 'ABC')->>'error' is distinct from 'incoterm' then fails := fails || ' incoterm'; end if;
  n := n + 1; if public.order_create(who_c, '[{"name":"x","qty":1,"unit_cents":100000000000}]', 0, 0, null)->>'error' is distinct from 'items' then fails := fails || ' huge_unit'; end if;

  -- an expired quote cannot be paid
  n := n + 1; if public.pay_checkout_info(k, oid, c) is null then fails := fails || ' fresh_payable'; end if;
  update public.orders set valid_until = now() - interval '1 minute' where id = oid;
  n := n + 1; if public.pay_checkout_info(k, oid, c) is not null then fails := fails || ' expired_payable'; end if;
  n := n + 1; if (public.pay_checkout_info(k, oid, c) is null) and public.pay_order_currency(k, oid) <> 'usd' then fails := fails || ' currency_rpc'; end if;

  -- a quote in yen, paid another way (temporarily switched on inside this test only)
  update public.orders_switch set other_route = true;
  insert into public.supplier_billing (slug, stripe_customer, payment_method) values (s, 'cus_test1', 'pm_test1');
  r := public.order_create(who_c, yen, 150000, 0, null, false, 'other', 'Bank transfer to Test Bank 123', 'jpy', 30, 5, 'FCA');
  n := n + 1; if not (r->>'ok')::boolean then fails := fails || ' jpy_create:' || coalesce(r->>'error', '?'); end if;
  oid2 := (r->>'id')::uuid;
  n := n + 1; if public.pay_order_currency(k, oid2) <> 'jpy' then fails := fails || ' jpy_stored'; end if;
  n := n + 1; if (select goods_cents from public.orders where id = oid2) <> 35000000 then fails := fails || ' jpy_amount'; end if;
  -- the 35% shipping rule scales too: 1 million yen of shipping on a 350,000 yen order is refused
  n := n + 1; if public.order_create(who_c, yen, 100000000, 0, null, false, 'other', 'Bank transfer', 'jpy')->>'error' is distinct from 'shipping_high' then fails := fails || ' jpy_ship_high'; end if;
  -- the café accepts it while valid; once expired it cannot
  update public.orders set ship_to = '{"name":"A","line1":"1 Main","city":"Austin","postal":"78701","country":"US"}'::jsonb where id = oid2;
  update public.orders set valid_until = now() - interval '1 hour' where id = oid2;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  n := n + 1; if public.order_accept(oid2) then fails := fails || ' expired_accept'; end if;
  update public.orders set valid_until = now() + interval '1 day' where id = oid2;
  n := n + 1; if not public.order_accept(oid2) then fails := fails || ' valid_accept'; end if;

  if fails = '' then raise exception 'RESULT all % checks passed', n; else raise exception 'RESULT FAILED:%', fails; end if;
end $$;
