-- Checks claim_multiple.sql. ALWAYS ends by raising an error that undoes everything. Success: RESULT all N checks passed.
do $$
declare u uuid := gen_random_uuid(); o uuid := gen_random_uuid(); fails text := ''; n integer := 0; ok boolean; i integer; caught boolean;
  c1 text := 'aaaaaaaa01'; c2 text := 'aaaaaaaa02'; c3 text := 'aaaaaaaa03';
begin
  insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data) values
    (u, 'boss@zzgroup-test.example', now(), '{"provider":"google"}'::jsonb), (o, 'other@example.invalid', now(), '{"provider":"google"}'::jsonb);
  insert into public.profiles (id, display_name) values (u, 'zzu' || left(replace(u::text, '-', ''), 12)), (o, 'zzo' || left(replace(o::text, '-', ''), 12)) on conflict (id) do nothing;
  insert into public.business_contacts (kind, key, type, value) values ('cafe_owner', c1, 'domain', 'zzgroup-test.example'), ('cafe_owner', c2, 'domain', 'zzgroup-test.example'), ('cafe_owner', c3, 'domain', 'zzgroup-test.example');
  -- someone else already owns the third location
  insert into public.cafe_owners (cafe_id, user_id) values (c3, o);

  -- three claims at once are allowed now
  insert into public.account_requests (user_id, kind, business, cafe_id) values (u, 'cafe_owner', 'Group Cafe One', c1), (u, 'cafe_owner', 'Group Cafe Two', c2), (u, 'cafe_owner', 'Group Cafe Three', c3);
  n := n + 1; if (select count(*) from public.account_requests where user_id = u and status = 'pending') <> 3 then fails := fails || ' three_pending'; end if;
  -- the same location twice is still refused
  caught := false; begin insert into public.account_requests (user_id, kind, business, cafe_id) values (u, 'cafe_owner', 'Group Cafe One again', c1); exception when unique_violation then caught := true; end;
  n := n + 1; if not caught then fails := fails || ' duplicate_allowed'; end if;

  -- the owner's own address approves the two it belongs to; the one owned by someone else waits for a person
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  ok := public.auto_approve_my_request();
  n := n + 1; if not ok then fails := fails || ' approve_false'; end if;
  n := n + 1; if (select count(*) from public.cafe_owners where user_id = u) <> 2 then fails := fails || ' owners:' || (select count(*) from public.cafe_owners where user_id = u); end if;
  n := n + 1; if (select count(*) from public.account_requests where user_id = u and status = 'pending' and cafe_id = c3) <> 1 then fails := fails || ' owned_by_other_waits'; end if;
  n := n + 1; if (select business_name from public.profiles where id = u) <> 'Group Cafe One' then fails := fails || ' renamed:' || coalesce((select business_name from public.profiles where id = u), 'null'); end if;
  n := n + 1; if (select account_type from public.profiles where id = u) <> 'cafe_owner' then fails := fails || ' type'; end if;

  -- proof covers every pending claim of the kind
  insert into public.account_requests (user_id, kind, business, cafe_id) values (u, 'cafe_owner', 'Group Cafe Four', 'aaaaaaaa04');
  n := n + 1; if not public.claim_add_proof('cafe_owner', 'We run all four cafes', null) then fails := fails || ' proof_false'; end if;
  n := n + 1; if (select count(*) from public.account_requests where user_id = u and status = 'pending' and proof is not null) <> 2 then fails := fails || ' proof_all'; end if;

  -- at most 25 waiting at once
  caught := false;
  begin
    for i in 1..30 loop
      insert into public.account_requests (user_id, kind, business, cafe_id) values (u, 'cafe_owner', 'Bulk ' || i, 'bbbbbb' || lpad(i::text, 4, '0'));
    end loop;
  exception when others then caught := true; end;
  n := n + 1; if not caught then fails := fails || ' no_limit'; end if;

  if fails = '' then raise exception 'RESULT all % checks passed', n; else raise exception 'RESULT FAILED:%', fails; end if;
end $$;
