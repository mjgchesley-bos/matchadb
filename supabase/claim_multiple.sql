-- MatchaDB (2026-12-28): one owner can claim several locations (and a wholesaler several listings), each with its own request.
-- Run once in the Supabase SQL editor (safe to re-run). Needs claim_auto_approve.sql and claim_proof.sql.
--
--  * Until now an account could have ONE pending claim of each kind, so a café group had to wait for the first location to be decided
--    before it could even ask for the second. Now there can be one pending claim per location (up to 25 at a time).
--  * auto_approve_my_request() used to stop after the first claim it approved; it now approves every claim whose business the signed-in
--    address belongs to, and says true if it approved any.
--  * Adding proof to a claim now covers all of the person's pending claims of that kind.
--  * Staff get ONE email for a batch of claims from the same person (the first), not one per location.

drop index if exists public.account_requests_one_pending;
create unique index if not exists account_requests_one_pending_each
  on public.account_requests (user_id, kind, coalesce(cafe_id, supplier_slug, '')) where status = 'pending';

create or replace function public.account_requests_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.account_requests where user_id = new.user_id and kind = new.kind and status = 'pending') >= 25 then
    raise exception 'too many claims waiting' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists account_requests_limit on public.account_requests;
create trigger account_requests_limit before insert on public.account_requests for each row execute function public.account_requests_limit();

create or replace function public.auto_approve_my_request() returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.account_requests%rowtype; u record; mail text; dom text; k text; why text; ok boolean := false;
begin
  if auth.uid() is null then return false; end if;
  select email, email_confirmed_at, raw_app_meta_data ->> 'provider' as provider into u from auth.users where id = auth.uid();
  -- only an address Google has verified counts
  if u.email is null or u.email_confirmed_at is null or u.provider is distinct from 'google' then return false; end if;
  mail := lower(btrim(u.email));
  dom := split_part(mail, '@', 2);
  for r in select * from public.account_requests where user_id = auth.uid() and status = 'pending' order by created_at for update loop
    k := case when r.kind = 'cafe_owner' then r.cafe_id else r.supplier_slug end;
    continue when k is null;
    -- a page that already has an owner is always decided by a person
    continue when r.kind = 'cafe_owner' and exists (select 1 from public.cafe_owners o where o.cafe_id = k);
    continue when r.kind = 'wholesaler' and exists (select 1 from public.supplier_owners o where o.slug = k);
    why := null;
    select case when c.type = 'email' then 'signed in with an address the business publishes' else 'signed in with an address at ' || c.value end into why
      from public.business_contacts c
     where c.kind = r.kind and c.key = k
       and ((c.type = 'email' and c.value = encode(sha256(convert_to(mail, 'UTF8')), 'hex'))
         or (c.type = 'domain' and c.value = dom
             -- a shared mail provider never proves anything, whatever the table says
             and dom !~ '^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|mac|aol|proton|protonmail|gmx|mail|naver|daum|hanmail|qq|163|126|yandex|web|zoho)\.'))
     limit 1;
    continue when why is null;
    perform set_config('app.claim_approval', r.user_id::text, true);
    -- the business name stays the one the account already has; a further location does not rename it
    update public.profiles set account_type = r.kind, business_name = case when account_type = r.kind and nullif(btrim(coalesce(business_name, '')), '') is not null then business_name else r.business end where id = r.user_id;
    if r.kind = 'cafe_owner' then
      insert into public.cafe_owners (cafe_id, user_id) values (k, r.user_id) on conflict do nothing;
    else
      insert into public.supplier_owners (slug, user_id) values (k, r.user_id) on conflict do nothing;
    end if;
    update public.account_requests set status = 'approved', decided_at = now(), auto_reason = why where id = r.id;
    perform set_config('app.claim_approval', '', true);
    ok := true;
  end loop;
  return ok;
end $$;
revoke all on function public.auto_approve_my_request() from public, anon;
grant execute on function public.auto_approve_my_request() to authenticated;

-- proof covers every pending claim of that kind from the person
create or replace function public.claim_add_proof(p_kind text, p_note text, p_files text[]) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); r public.account_requests%rowtype;
  words text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
  files text[];
begin
  if me is null then return false; end if;
  select * into r from public.account_requests where user_id = me and kind = p_kind and status = 'pending' order by created_at limit 1 for update;
  if not found then return false; end if;
  -- only files in the person's own folder
  select array_agg(f) into files from (
    select f from unnest(coalesce(p_files, '{}'::text[])) f where f ~ ('^' || me::text || '/[A-Za-z0-9._-]{1,80}$') limit 3) x;
  if words is null and files is null then return false; end if;
  update public.account_requests set proof = words, proof_files = files, proof_at = now() where user_id = me and kind = p_kind and status = 'pending';
  if r.proof_at is null then
    begin
      perform public.notify_staff('Proof added: ' || r.business, 'The person claiming ' || r.business || ' added information to help you verify them.');
    exception when others then
      raise warning 'staff email not sent: %', sqlerrm;
    end;
  end if;
  return true;
end $$;
revoke all on function public.claim_add_proof(text, text, text[]) from public, anon;
grant execute on function public.claim_add_proof(text, text, text[]) to authenticated;

-- one staff email for a batch of claims from the same person
create or replace function public.account_requests_staff_email() returns trigger language plpgsql security definer set search_path = public as $$
declare what text; held integer; more integer;
begin
  begin
    if new.status <> 'pending' then return null; end if;
    if public.claim_will_auto_approve(new.user_id, new.kind, case when new.kind = 'cafe_owner' then new.cafe_id else new.supplier_slug end) then return null; end if;
    -- another claim from this person, of this kind, came first within the last 10 minutes: that one already told staff
    if exists (select 1 from public.account_requests x where x.user_id = new.user_id and x.kind = new.kind and x.id <> new.id and x.status in ('pending', 'approved')
                 and x.created_at > now() - interval '10 minutes' and (x.created_at, x.id::text) < (new.created_at, new.id::text)) then return null; end if;
    select count(*) - 1 into more from public.account_requests x where x.user_id = new.user_id and x.kind = new.kind and x.status = 'pending' and x.created_at > now() - interval '10 minutes';
    select count(*) into held from public.held_requests where user_id = new.user_id and released_at is null;
    what := case when new.kind = 'cafe_owner' then 'Cafe claim' else 'Wholesaler claim' end;
    perform public.notify_staff(
      what || ' waiting: ' || new.business,
      what || ' for ' || new.business || ' is waiting for your decision.'
        || case when more > 0 then ' The same person is also claiming ' || more || ' more.' else '' end
        || case when held > 0 and new.kind = 'cafe_owner' then ' A request to wholesalers is held until you approve it.' else '' end
        || case when new.kind = 'cafe_owner' and new.cafe_id is null then ' No cafe on the map is linked yet.' else '' end);
  exception when others then
    raise warning 'staff email not sent: %', sqlerrm;
  end;
  return null;
end $$;

select 'claim_multiple.sql done' as result;
