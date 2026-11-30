-- "Are you the owner?" claims: approve automatically when the signed-in Google address belongs to the business.
-- Run once in the Supabase SQL editor (safe to re-run). Needs tiers_menus_dms.sql, admin_queue.sql, supplier_pages.sql and cafe_removals.sql first.
--
-- business_contacts says which addresses belong to which business: its website's domain, or addresses it publishes on its own site
-- (stored hashed). It is filled by scripts/sync_business_contacts.py with the secret key; members can neither read nor write it.
-- The match is made here, in the database, from the verified sign-in address, so nothing sent by the browser can fake it.

alter table public.account_requests add column if not exists supplier_slug text check (supplier_slug is null or supplier_slug ~ '^[a-z0-9-]{2,80}$');
alter table public.account_requests add column if not exists decided_at timestamptz;
alter table public.account_requests add column if not exists auto_reason text;      -- set only when approved automatically
grant insert (kind, business, website, cafe_id, note, supplier_slug) on table public.account_requests to authenticated;

create table if not exists public.business_contacts (
  kind text not null check (kind in ('cafe_owner', 'wholesaler')),
  key text not null check (char_length(key) between 2 and 80),            -- café id or wholesale listing slug
  type text not null check (type in ('domain', 'email')),
  value text not null check (char_length(value) between 4 and 120),       -- a domain, or sha256(lower(email)) in hex
  source text not null default 'auto' check (source in ('auto', 'manual')),
  added_at timestamptz not null default now(),
  primary key (kind, key, type, value)
);
alter table public.business_contacts enable row level security;
revoke all on table public.business_contacts from anon, authenticated;
grant select, insert, update, delete on table public.business_contacts to service_role;

-- The account-type guard (tiers_menus_dms.sql) reverts any change a member makes to their own type. It now also lets through the one
-- change auto_approve_my_request() makes, marked for that user inside its own transaction; members have no way to set this marker.
create or replace function public.guard_account_type() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_staff() and coalesce(current_setting('app.claim_approval', true), '') <> old.id::text then
    new.account_type := old.account_type;
  end if;
  if new.account_type = 'general' then            -- business details belong to verified owners and wholesalers only
    new.business_name := null; new.website := null; new.about := null;
  end if;
  return new;
end;
$$;

-- Approve the caller's own pending claim if their address belongs to that business and nobody owns the page yet. Returns true when approved.
create or replace function public.auto_approve_my_request() returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.account_requests%rowtype; u record; mail text; dom text; k text; why text;
begin
  if auth.uid() is null then return false; end if;
  select email, email_confirmed_at, raw_app_meta_data ->> 'provider' as provider into u from auth.users where id = auth.uid();
  -- only an address Google has verified counts
  if u.email is null or u.email_confirmed_at is null or u.provider is distinct from 'google' then return false; end if;
  mail := lower(btrim(u.email));
  dom := split_part(mail, '@', 2);
  for r in select * from public.account_requests where user_id = auth.uid() and status = 'pending' for update loop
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
    update public.profiles set account_type = r.kind, business_name = r.business where id = r.user_id;
    if r.kind = 'cafe_owner' then
      insert into public.cafe_owners (cafe_id, user_id) values (k, r.user_id) on conflict do nothing;
    else
      insert into public.supplier_owners (slug, user_id) values (k, r.user_id) on conflict do nothing;
    end if;
    update public.account_requests set status = 'approved', decided_at = now(), auto_reason = why where id = r.id;
    perform set_config('app.claim_approval', '', true);
    return true;
  end loop;
  return false;
end $$;
revoke all on function public.auto_approve_my_request() from public, anon;
grant execute on function public.auto_approve_my_request() to authenticated;

-- The staff queue now also says which wholesale listing was claimed, and which approvals were automatic.
create or replace function public.admin_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'created_at', r.created_at, 'kind', r.kind, 'business', r.business, 'website', r.website, 'cafe_id', r.cafe_id, 'supplier_slug', r.supplier_slug, 'note', r.note,
        'user_id', r.user_id, 'member', p.display_name, 'member_since', p.created_at,
        'email', u.email, 'provider', u.raw_app_meta_data ->> 'provider', 'full_name', u.raw_user_meta_data ->> 'full_name',
        'ratings', (select count(*) from public.ratings x where x.user_id = r.user_id) + (select count(*) from public.cafe_ratings y where y.user_id = r.user_id),
        'comments', (select count(*) from public.comments c where c.user_id = r.user_id),
        'cafe_has_owner', case when r.cafe_id is null then false else exists (select 1 from public.cafe_owners o where o.cafe_id = r.cafe_id) end
      ) order by r.created_at)
      from public.account_requests r join public.profiles p on p.id = r.user_id left join auth.users u on u.id = r.user_id
      where r.status = 'pending'), '[]'::jsonb),
    'done', coalesce((
      select jsonb_agg(q.x order by q.sort_at desc) from (
        select jsonb_build_object('id', r.id, 'decided_at', coalesce(r.decided_at, r.created_at), 'kind', r.kind, 'business', r.business, 'status', r.status, 'member', p.display_name,
          'auto_reason', r.auto_reason,
          'cafe_id', coalesce(r.cafe_id, (select o.cafe_id from public.cafe_owners o where o.user_id = r.user_id limit 1))) as x, coalesce(r.decided_at, r.created_at) as sort_at
        from public.account_requests r join public.profiles p on p.id = r.user_id
        where r.status <> 'pending' and coalesce(r.decided_at, r.created_at) > now() - interval '30 days'
        order by coalesce(r.decided_at, r.created_at) desc limit 30) q), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'created_at', c.created_at, 'member', p.display_name, 'target_type', c.target_type, 'target_key', c.target_key, 'body', c.body, 'photos', c.photos) order by c.created_at)
      from public.comments c join public.profiles p on p.id = c.user_id where c.status = 'pending'), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at, 'member', p.display_name, 'product_id', r.product_id, 'body', r.body) order by r.created_at)
      from public.reviews r join public.profiles p on p.id = r.user_id where r.status = 'pending'), '[]'::jsonb),
    'removals', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at, 'cafe_id', r.cafe_id, 'cafe_name', r.cafe_name, 'note', r.note, 'member', p.display_name,
        'reports', (select count(*) from public.cafe_removal_reports z where z.cafe_id = r.cafe_id and z.status = 'pending')) order by r.created_at)
      from public.cafe_removal_reports r left join public.profiles p on p.id = r.user_id where r.status = 'pending'), '[]'::jsonb),
    'events', (select count(*) from public.event_submissions where status = 'pending'),
    'event_photos', (select count(*) from public.event_photos where status = 'pending')
  );
end;
$$;
revoke all on function public.admin_queue() from public, anon;
grant execute on function public.admin_queue() to authenticated;
