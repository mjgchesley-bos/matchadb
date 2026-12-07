-- Checks orders.sql with two throwaway accounts. It ALWAYS ends by raising an error, which undoes everything it did
-- (accounts, orders, messages, queued emails). Success reads: RESULT all N checks passed.
do $$
declare
  w uuid := gen_random_uuid(); c uuid := gen_random_uuid(); k text := 'test-secret-' || gen_random_uuid()::text;
  s text := 'zz-test-wholesaler'; cafe text := 'deadbeef00'; r json; info json; oid uuid; fails text := ''; n integer := 0;
  items jsonb := '[{"name":"Test matcha 1 kg","qty":2,"unit_cents":10000}]';
  who_w text; who_c text;
begin
  insert into auth.users (id, email) values (w, 'w-' || w || '@example.invalid'), (c, 'c-' || c || '@example.invalid');
  insert into public.profiles (id, display_name) values (w, 'zzw' || left(replace(w::text, '-', ''), 12)), (c, 'zzc' || left(replace(c::text, '-', ''), 12)) on conflict (id) do nothing;
  update public.profiles set account_type = 'wholesaler', business_name = 'Test Wholesaler', accept_dms = true where id = w;
  update public.profiles set account_type = 'cafe_owner', business_name = 'Test Cafe', accept_dms = true where id = c;
  insert into public.supplier_owners (slug, user_id) values (s, w);
  insert into public.cafe_owners (cafe_id, user_id) values (cafe, c);
  delete from vault.secrets where name = 'orders_server_secret';
  perform vault.create_secret(k, 'orders_server_secret');
  who_w := 'wholesale:' || s; who_c := 'cafe:' || cafe;

  -- a wrong secret is refused
  n := n + 1; begin perform public.pay_account_set('x', s, 'acct_test1', true, true, false); fails := fails || ' secret'; exception when others then null; end;
  perform public.pay_account_set(k, s, 'acct_test1', true, true, false);

  -- the wholesaler cannot quote a café that has not written
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  n := n + 1; if (public.order_create(who_c, items, 500, 0, null)->>'ok')::boolean then fails := fails || ' cafes_first'; end if;
  insert into public.messages (sender_id, recipient_id, body) values (c, w, 'Can you quote 2 kg?');
  r := public.order_create(who_c, items, 500, 0, 'note');
  n := n + 1; if not (r->>'ok')::boolean then fails := fails || ' create:' || (r->>'error'); end if;
  oid := (r->>'id')::uuid;
  n := n + 1; if (public.order_create(who_c, '[{"name":"x","qty":1,"unit_cents":-5}]', 0, 0, null)->>'ok')::boolean then fails := fails || ' negative'; end if;

  -- the wholesaler cannot pay its own quote; the café gets the right total and fee
  n := n + 1; if public.pay_checkout_info(k, oid, w) is not null then fails := fails || ' wrong_payer'; end if;
  info := public.pay_checkout_info(k, oid, c);
  n := n + 1; if (info->>'total_cents')::int <> 20500 or (info->>'fee_cents')::int <> 2000 then fails := fails || ' amounts:' || info::text; end if;
  perform public.pay_session_add(k, oid, 'cs_test_1', 20500, 2000);

  -- payments that must not count
  n := n + 1; if public.pay_session_event(k, 'cs_forged', 'acct_test1', 20500, 'pi_1', 'paid') <> 'unknown_session' then fails := fails || ' forged'; end if;
  n := n + 1; if public.pay_session_event(k, 'cs_test_1', 'acct_other', 20500, 'pi_1', 'paid') <> 'wrong_account' then fails := fails || ' account'; end if;
  n := n + 1; if public.pay_session_event(k, 'cs_test_1', 'acct_test1', 100, 'pi_1', 'paid') <> 'wrong_amount' then fails := fails || ' amount'; end if;

  -- bank payment: processing, then paid; a late "failed" does not undo it
  n := n + 1; if public.pay_session_event(k, 'cs_test_1', 'acct_test1', 20500, 'pi_1', 'processing') <> 'ok' then fails := fails || ' processing'; end if;
  n := n + 1; if public.pay_session_event(k, 'cs_test_1', 'acct_test1', 20500, 'pi_1', 'paid') <> 'ok' then fails := fails || ' paid'; end if;
  n := n + 1; if public.pay_session_event(k, 'cs_test_1', 'acct_test1', 20500, 'pi_1', 'failed') <> 'already' then fails := fails || ' backwards'; end if;
  n := n + 1; if (select status from public.orders where id = oid) <> 'paid' then fails := fails || ' status'; end if;

  -- shipping is for the wholesaler, reorder for the café
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  n := n + 1; if public.order_shipped(oid, 'T1') then fails := fails || ' cafe_ships'; end if;
  n := n + 1; if public.order_close(oid) then fails := fails || ' close_paid'; end if;
  n := n + 1; if not public.order_reorder(oid) then fails := fails || ' reorder'; end if;
  n := n + 1; if json_array_length(public.orders_mine()) <> 1 or public.orders_mine()->0->>'fee_cents' is not null then fails := fails || ' cafe_view'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  n := n + 1; if not public.order_shipped(oid, 'T1') then fails := fails || ' ship'; end if;
  perform public.pay_refunded(k, 'pi_1', 'acct_test1');
  n := n + 1; if (select status from public.orders where id = oid) <> 'refunded' then fails := fails || ' refund'; end if;

  -- founding wholesalers pay no fee
  update public.supplier_payments set fee_free_until = current_date + 30 where slug = s;
  r := public.order_create(who_c, items, 0, 0, null);
  n := n + 1; if (public.pay_checkout_info(k, (r->>'id')::uuid, c)->>'fee_cents')::int <> 0 then fails := fails || ' fee_free'; end if;

  if fails = '' then raise exception 'RESULT all % checks passed', n; else raise exception 'RESULT FAILED:%', fails; end if;
end $$;
