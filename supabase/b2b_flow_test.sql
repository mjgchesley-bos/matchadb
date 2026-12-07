-- Checks b2b_flow.sql with throwaway accounts. It ALWAYS ends by raising an error, which undoes everything it did
-- (accounts, requests, messages, queued emails). Success reads: RESULT all N checks passed.
do $$
declare
  w uuid := gen_random_uuid(); g uuid := gen_random_uuid(); u uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  s text := 'zz-test-wholesaler'; cafe text := 'deadbeef00'; k text := 'test-secret-' || gen_random_uuid()::text;
  r json; oid uuid; fails text := ''; n integer := 0; x uuid;
  items jsonb := '[{"name":"Test matcha 1 kg","qty":2,"unit_cents":10000}]';
  addr jsonb := '{"name":"Test Cafe","line1":"1 Test St","city":"Austin","state":"TX","postal":"78701","country":"us"}';
begin
  foreach x in array array[w, g, u, d] loop
    insert into auth.users (id, email) values (x, 't-' || x || '@example.invalid');
    insert into public.profiles (id, display_name) values (x, 'zz' || left(replace(x::text, '-', ''), 14)) on conflict (id) do nothing;
  end loop;
  update public.profiles set account_type = 'wholesaler', business_name = 'Test Wholesaler', accept_dms = true where id = w;
  insert into public.supplier_owners (slug, user_id) values (s, w);

  -- a personal account's request is held, with a claim for a person to approve
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  n := n + 1; if public.buyer_request('quote', array[s], 'Two kilos please', '', 'Austin', cafe, 'Test Cafe')->>'error' <> 'name' then fails := fails || ' needs_name'; end if;
  n := n + 1; if public.buyer_request('quote', array[s], 'Two kilos please', 'Sam', 'Austin', cafe, '')->>'error' <> 'business' then fails := fails || ' needs_business'; end if;
  r := public.buyer_request('quote', array[s], 'Two kilos please', E'Sam\n<b>', 'Austin', cafe, 'Test Cafe');
  n := n + 1; if not coalesce((r->>'held')::boolean, false) then fails := fails || ' held:' || r::text; end if;
  n := n + 1; if exists (select 1 from public.messages where sender_id = g) then fails := fails || ' leaked'; end if;
  n := n + 1; if (select count(*) from public.account_requests where user_id = g and status = 'pending' and cafe_id = cafe) <> 1 then fails := fails || ' claim'; end if;
  n := n + 1; if public.buyer_who(g) is not null then fails := fails || ' personal_named'; end if;

  -- approved: it goes out as that member, and the approver's session is put back
  perform set_config('request.jwt.claims', '', true);
  update public.profiles set account_type = 'cafe_owner', business_name = 'Test Cafe', accept_dms = true where id = g;
  insert into public.cafe_owners (cafe_id, user_id) values (cafe, g);
  update public.account_requests set status = 'approved' where user_id = g;
  n := n + 1; if (select count(*) from public.messages where sender_id = g and recipient_id = w and body like 'Quote request%') <> 1 then fails := fails || ' released'; end if;
  n := n + 1; if exists (select 1 from public.held_requests where user_id = g and released_at is null) then fails := fails || ' still_held'; end if;
  n := n + 1; if auth.uid() is not null then fails := fails || ' session_left'; end if;
  n := n + 1; if public.buyer_who(g) <> 'Sam <b> at Test Cafe (Austin)' then fails := fails || ' who:' || coalesce(public.buyer_who(g), 'null'); end if;
  n := n + 1; if public.message_what('Quote request x') <> 'wants a quote' or public.message_what('Order #12 is paid.') <> 'paid an order' then fails := fails || ' what'; end if;

  -- a café that is not on the map
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  r := public.buyer_request('sample', array[s], 'A sample please', 'Kim', 'Waco', null, 'Unlisted Cafe');
  n := n + 1; if (select count(*) from public.account_requests where user_id = u and note like '%NOT on the map%') <> 1 then fails := fails || ' unlisted_note'; end if;
  perform set_config('request.jwt.claims', '', true);
  update public.profiles set account_type = 'cafe_owner', business_name = 'Unlisted Cafe', accept_dms = true where id = u;
  update public.account_requests set status = 'approved' where user_id = u;
  n := n + 1; if (select count(*) from public.messages where sender_id = u and recipient_id = w and body like 'Sample request%') <> 1 then fails := fails || ' unlisted_sent'; end if;

  -- declined: dropped
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  perform public.buyer_request('quote', array[s], 'Hello', 'Lee', null, null, 'Nope Cafe');
  perform set_config('request.jwt.claims', '', true);
  update public.account_requests set status = 'declined' where user_id = d;
  n := n + 1; if exists (select 1 from public.held_requests where user_id = d) or exists (select 1 from public.messages where sender_id = d) then fails := fails || ' declined'; end if;

  -- delivery address and reorder
  delete from vault.secrets where name = 'orders_server_secret';
  perform vault.create_secret(k, 'orders_server_secret');
  perform public.pay_account_set(k, s, 'acct_test1', true, true, false);
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  oid := (public.order_create(public.dm_handle(g), items, 0, 0, null)->>'id')::uuid;
  n := n + 1; if oid is null then fails := fails || ' quote'; end if;
  n := n + 1; if public.order_set_address(oid, addr) then fails := fails || ' supplier_sets_address'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  n := n + 1; if public.order_set_address(oid, addr || '{"country":"USA"}') then fails := fails || ' bad_country'; end if;
  n := n + 1; if not public.order_set_address(oid, addr) then fails := fails || ' address'; end if;
  n := n + 1; if public.pay_checkout_info(k, oid, g)->'ship_to'->>'country' <> 'US' then fails := fails || ' ship_to'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  n := n + 1; if public.orders_mine()->0->>'ship_to' is not null then fails := fails || ' address_early'; end if;
  perform public.pay_session_add(k, oid, 'cs_test_b2b', 20000, 2000);
  perform public.pay_session_event(k, 'cs_test_b2b', 'acct_test1', 20000, 'pi_b2b', 'paid');
  n := n + 1; if public.orders_mine()->0->'ship_to'->>'city' <> 'Austin' then fails := fails || ' address_paid'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  n := n + 1; if not public.order_reorder(oid) then fails := fails || ' reorder'; end if;
  n := n + 1; if (select reorder_asked_at from public.orders where id = oid) is null then fails := fails || ' reorder_flag'; end if;   -- its own statement, to see the change
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  perform public.order_create(public.dm_handle(g), items, 0, 0, null);
  n := n + 1; if (select reorder_asked_at from public.orders where id = oid) is not null then fails := fails || ' reorder_cleared'; end if;

  if fails = '' then raise exception 'RESULT all % checks passed', n; else raise exception 'RESULT FAILED:%', fails; end if;
end $$;
