-- Checks claim_proof.sql with throwaway accounts. It ALWAYS ends by raising an error, which undoes everything it did
-- (accounts, claims, queued emails: none of them is sent). Success reads: RESULT all N checks passed.
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); x uuid; before bigint; fails text := ''; n integer := 0;
begin
  set constraints all immediate;
  foreach x in array array[a, b] loop
    insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data)
      values (x, case when x = b then 'owner@zz-test-cafe.example' else 't-' || x || '@example.invalid' end, now(), '{"provider":"google"}');
    insert into public.profiles (id, display_name) values (x, 'zz' || left(replace(x::text, '-', ''), 14)) on conflict (id) do nothing;
  end loop;
  insert into public.business_contacts (kind, key, type, value) values ('cafe_owner', 'deadbeef01', 'domain', 'zz-test-cafe.example');

  -- a claim that needs a person emails staff once
  select count(*) into before from public.staff_notices;
  insert into public.account_requests (user_id, kind, business, cafe_id) values (a, 'cafe_owner', 'Zz Test <Cafe>', 'deadbeef00');
  n := n + 1; if (select count(*) from public.staff_notices) <> before + 1 then fails := fails || ' no_email'; end if;
  -- one the database will approve by itself does not
  insert into public.account_requests (user_id, kind, business, cafe_id) values (b, 'cafe_owner', 'Zz Other Cafe', 'deadbeef01');
  n := n + 1; if (select count(*) from public.staff_notices) <> before + 1 then fails := fails || ' auto_emailed'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  n := n + 1; if public.claim_add_proof('cafe_owner', '  ', array[b::text || '/x.jpg']) then fails := fails || ' took_others_file'; end if;
  n := n + 1; if not public.claim_add_proof('cafe_owner', 'Our Instagram: example', array[a::text || '/1.jpg', b::text || '/2.jpg']) then fails := fails || ' refused'; end if;
  n := n + 1; if (select cardinality(proof_files) from public.account_requests where user_id = a) <> 1 then fails := fails || ' files'; end if;
  n := n + 1; if (select count(*) from public.staff_notices) <> before + 2 then fails := fails || ' proof_email'; end if;
  perform public.claim_add_proof('cafe_owner', 'more', null);
  n := n + 1; if (select count(*) from public.staff_notices) <> before + 2 then fails := fails || ' emailed_twice'; end if;
  n := n + 1; if public.claim_add_proof('wholesaler', 'x', null) then fails := fails || ' no_claim'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  n := n + 1; if not public.auto_approve_my_request() then fails := fails || ' auto_broke'; end if;
  n := n + 1; if public.claim_add_proof('cafe_owner', 'late', null) then fails := fails || ' proof_after_decision'; end if;

  raise exception 'RESULT %', case when fails = '' then 'all ' || n || ' checks passed' else 'FAILED:' || fails end;
end $$;
