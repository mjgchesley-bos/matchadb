-- Checks claim_declined_notice.sql. ALWAYS ends by raising an error that undoes everything. Success: RESULT all N checks passed.
do $$
declare st uuid := gen_random_uuid(); c uuid := gen_random_uuid(); rid uuid; fails text := ''; n integer := 0; body text; sent integer;
begin
  insert into auth.users (id, email) values (st, 's-' || st || '@example.invalid'), (c, 'c-' || c || '@example.invalid');
  insert into public.profiles (id, display_name) values (st, 'zzs' || left(replace(st::text, '-', ''), 12)), (c, 'zzc' || left(replace(c::text, '-', ''), 12)) on conflict (id) do nothing;
  insert into public.account_requests (user_id, kind, business) values (c, 'cafe_owner', 'Test Cafe') returning id into rid;
  insert into public.held_requests (user_id, kind, slugs, body) values (c, 'quote', array['zz-test-supplier'], 'Quote please'), (c, 'sample', array['zz-test-supplier'], 'Sample please');
  -- a staff member declines
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', st::text, true);
  update public.account_requests set status = 'declined' where id = rid;
  n := n + 1; if exists (select 1 from public.held_requests where user_id = c and released_at is null) then fails := fails || ' not_dropped'; end if;
  select m.body into body from public.messages m where m.sender_id = st and m.recipient_id = c;
  n := n + 1; if body is null or body not like 'Your 2 requests to wholesalers were not sent%' or body not like '%Test Cafe%' then fails := fails || ' message:' || coalesce(body, 'none'); end if;
  n := n + 1; if (select emailed_at from public.messages where sender_id = st and recipient_id = c) is not null then fails := fails || ' emailed'; end if;
  -- nothing held, nothing said
  insert into public.account_requests (user_id, kind, business, status) values (st, 'cafe_owner', 'No Held Cafe', 'pending') returning id into rid;
  update public.account_requests set status = 'declined' where id = rid;
  n := n + 1; if exists (select 1 from public.messages where recipient_id = st) then fails := fails || ' spurious_message'; end if;
  if fails = '' then raise exception 'RESULT all % checks passed', n; else raise exception 'RESULT FAILED:%', fails; end if;
end $$;
