-- MatchaDB owner-managed wholesale pages (2026-11-29): an approved wholesaler customises its /wholesale/<slug> page like a small landing page
-- (logo, cover photo, tagline, about, ordering terms, contact and links, photo gallery, catalog files, products), the same idea as cafe_pages.sql.
-- Everyone can read; only the supplier's owner (a row in supplier_owners, written by staff when a wholesaler request is approved) can write.
-- Run once in the Supabase SQL editor (safe to re-run). Needs business_profiles.sql (products) and admin_queue.sql.

create table if not exists public.supplier_owners (
  slug text not null check (slug ~ '^[a-z0-9-]{2,80}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (slug, user_id)
);
alter table public.supplier_owners enable row level security;
revoke all on table public.supplier_owners from anon, authenticated;
grant select on table public.supplier_owners to authenticated;
drop policy if exists "supplier owners: read own" on public.supplier_owners;
create policy "supplier owners: read own" on public.supplier_owners for select to authenticated using (user_id = auth.uid());

create table if not exists public.supplier_pages (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,80}$'),
  tagline text check (tagline is null or char_length(tagline) <= 140),
  bio text check (bio is null or char_length(bio) <= 2500),
  logo_path text check (logo_path is null or (char_length(logo_path) <= 200 and logo_path like slug || '/%')),
  cover_path text check (cover_path is null or (char_length(cover_path) <= 200 and cover_path like slug || '/%')),
  minimum_order text check (minimum_order is null or char_length(minimum_order) <= 300),
  samples text check (samples is null or char_length(samples) <= 300),
  shipping text check (shipping is null or char_length(shipping) <= 300),
  certifications text check (certifications is null or char_length(certifications) <= 300),
  private_label text check (private_label is null or char_length(private_label) <= 300),
  pricing text check (pricing is null or char_length(pricing) <= 300),
  customers text check (customers is null or char_length(customers) <= 300),
  phone text check (phone is null or char_length(phone) <= 40),
  public_email text check (public_email is null or (char_length(public_email) <= 120 and public_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  website_url text check (website_url is null or website_url ~ '^https://\S+$'),
  order_url text check (order_url is null or order_url ~ '^https://\S+$'),
  links jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null
);

create or replace function public.supplier_pages_clean() returns trigger language plpgsql as $$
declare k text; v text;
begin
  for k, v in select key, value from jsonb_each_text(coalesce(new.links, '{}'::jsonb)) loop
    if k not in ('instagram', 'x', 'facebook', 'tiktok', 'youtube', 'threads', 'pinterest', 'linkedin') then
      raise exception 'unknown link: %', k;
    end if;
    if v is null or v !~ '^https://\S+$' or char_length(v) > 200 then raise exception 'links must start with https://'; end if;
  end loop;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists supplier_pages_clean on public.supplier_pages;
create trigger supplier_pages_clean before insert or update on public.supplier_pages for each row execute function public.supplier_pages_clean();

create table if not exists public.supplier_photos (
  id uuid primary key default gen_random_uuid(),
  slug text not null check (slug ~ '^[a-z0-9-]{2,80}$'),
  path text not null check (char_length(path) <= 200 and path like slug || '/%'),
  caption text check (caption is null or char_length(caption) <= 120),
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists supplier_photos_idx on public.supplier_photos (slug, sort, created_at);

create table if not exists public.supplier_files (
  id uuid primary key default gen_random_uuid(),
  slug text not null check (slug ~ '^[a-z0-9-]{2,80}$'),
  path text not null check (char_length(path) <= 200 and path like slug || '/%'),
  label text not null default 'Catalog' check (char_length(label) between 1 and 60),
  kind text not null check (kind in ('pdf', 'image')),
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists supplier_files_idx on public.supplier_files (slug, sort, created_at);

-- At most 16 photos and 8 catalog files per supplier.
create or replace function public.supplier_media_limits() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'supplier_photos' and (select count(*) from public.supplier_photos where slug = new.slug) >= 16 then raise exception 'photo limit reached'; end if;
  if tg_table_name = 'supplier_files' and (select count(*) from public.supplier_files where slug = new.slug) >= 8 then raise exception 'file limit reached'; end if;
  return new;
end $$;
drop trigger if exists supplier_photos_limit on public.supplier_photos;
create trigger supplier_photos_limit before insert on public.supplier_photos for each row execute function public.supplier_media_limits();
drop trigger if exists supplier_files_limit on public.supplier_files;
create trigger supplier_files_limit before insert on public.supplier_files for each row execute function public.supplier_media_limits();

alter table public.supplier_pages enable row level security;
alter table public.supplier_photos enable row level security;
alter table public.supplier_files enable row level security;
revoke all on table public.supplier_pages, public.supplier_photos, public.supplier_files from anon, authenticated;
grant select on table public.supplier_pages, public.supplier_photos, public.supplier_files to anon, authenticated;
grant insert, update, delete on table public.supplier_pages, public.supplier_photos, public.supplier_files to authenticated;

do $$
declare t text;
begin
  foreach t in array array['supplier_pages', 'supplier_photos', 'supplier_files'] loop
    execute format('drop policy if exists "%1$s: public read" on public.%1$s', t);
    execute format('create policy "%1$s: public read" on public.%1$s for select to anon, authenticated using (true)', t);
    execute format('drop policy if exists "%1$s: owner add" on public.%1$s', t);
    execute format('create policy "%1$s: owner add" on public.%1$s for insert to authenticated with check (exists (select 1 from public.supplier_owners o where o.slug = %1$s.slug and o.user_id = auth.uid()))', t);
    execute format('drop policy if exists "%1$s: owner edit" on public.%1$s', t);
    execute format('create policy "%1$s: owner edit" on public.%1$s for update to authenticated using (exists (select 1 from public.supplier_owners o where o.slug = %1$s.slug and o.user_id = auth.uid())) with check (exists (select 1 from public.supplier_owners o where o.slug = %1$s.slug and o.user_id = auth.uid()))', t);
    execute format('drop policy if exists "%1$s: owner remove" on public.%1$s', t);
    execute format('create policy "%1$s: owner remove" on public.%1$s for delete to authenticated using (exists (select 1 from public.supplier_owners o where o.slug = %1$s.slug and o.user_id = auth.uid()))', t);
  end loop;
end $$;

-- Pictures and catalog files go to the same public cafe-media bucket, in a folder named after the supplier slug.
drop policy if exists "supplier media: owner add" on storage.objects;
create policy "supplier media: owner add" on storage.objects for insert to authenticated
  with check (bucket_id = 'cafe-media' and exists (select 1 from public.supplier_owners o where o.slug = (storage.foldername(name))[1] and o.user_id = auth.uid()));
drop policy if exists "supplier media: owner remove" on storage.objects;
create policy "supplier media: owner remove" on storage.objects for delete to authenticated
  using (bucket_id = 'cafe-media' and exists (select 1 from public.supplier_owners o where o.slug = (storage.foldername(name))[1] and o.user_id = auth.uid()));

-- The public wholesale page reads a supplier's products (the ones its owner lists under Products) through this function.
create or replace function public.supplier_products(p_slug text) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', b.id, 'name', b.name, 'description', b.description, 'price', b.price, 'url', b.url) order by b.created_at), '[]'::json)
  from public.business_products b join public.supplier_owners o on o.user_id = b.user_id where o.slug = p_slug;
$$;
revoke all on function public.supplier_products(text) from public;
grant execute on function public.supplier_products(text) to anon, authenticated;

-- Staff approve a request: a wholesaler request now also links the account to its supplier listing (p_supplier_slug).
drop function if exists public.admin_decide_request(uuid, boolean, text);
create or replace function public.admin_decide_request(p_id uuid, p_approve boolean, p_cafe_id text default null, p_supplier_slug text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.account_requests%rowtype; cid text; sl text;
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  select * into r from public.account_requests where id = p_id and status = 'pending';
  if not found then return false; end if;
  if not p_approve then
    update public.account_requests set status = 'declined', decided_at = now() where id = p_id;
    return true;
  end if;
  perform set_config('app.admin_action', '1', true);
  update public.profiles set account_type = r.kind, business_name = r.business, website = nullif(btrim(coalesce(r.website, '')), '') where id = r.user_id;
  cid := coalesce(nullif(btrim(coalesce(p_cafe_id, '')), ''), r.cafe_id);
  if r.kind = 'cafe_owner' and cid is not null and cid ~ '^([0-9a-f]{10}|fsq[0-9a-f]{7})$' then
    insert into public.cafe_owners (cafe_id, user_id) values (cid, r.user_id) on conflict do nothing;
  end if;
  sl := nullif(btrim(coalesce(p_supplier_slug, '')), '');
  if r.kind = 'wholesaler' and sl is not null and sl ~ '^[a-z0-9-]{2,80}$' then
    insert into public.supplier_owners (slug, user_id) values (sl, r.user_id) on conflict do nothing;
  end if;
  update public.account_requests set status = 'approved', decided_at = now() where id = p_id;
  return true;
end;
$$;
revoke all on function public.admin_decide_request(uuid, boolean, text, text) from public, anon;
grant execute on function public.admin_decide_request(uuid, boolean, text, text) to authenticated;

-- True when an account owns the supplier listing (the wholesale page shows "Verified supplier account").
create or replace function public.supplier_has_owner(p_slug text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.supplier_owners where slug = p_slug);
$$;
revoke all on function public.supplier_has_owner(text) from public;
grant execute on function public.supplier_has_owner(text) to anon, authenticated;
