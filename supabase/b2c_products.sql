-- MatchaDB (2026-11-30): one product editor for businesses. A product is added once; it shows on the business's own page at once, and with
-- "Add to B2C product inventory" switched on it also joins the public product database after staff approve it. Edits to an approved product wait
-- for approval again; the approved version stays public until then. Switching it off or deleting the product removes it straight away.
-- Run once in the Supabase SQL editor (safe to re-run). Needs business_profiles.sql, tiers_menus_dms.sql and supplier_pages.sql.

alter table public.business_products
  add column if not exists price_amount numeric(12,2),
  add column if not exists currency text,
  add column if not exists size_grams numeric(9,2),
  add column if not exists grade text,
  add column if not exists cultivar text,
  add column if not exists region text,
  add column if not exists photo_path text,
  add column if not exists brand text,
  add column if not exists link_name text,                       -- the already-researched database product this one replaces
  add column if not exists b2c boolean not null default false,   -- the owner's "Add to B2C product inventory" switch
  add column if not exists b2c_status text,                      -- pending | approved | declined (set here, never by the owner)
  add column if not exists b2c_live jsonb,                       -- the approved copy the public database shows (set here, never by the owner)
  add column if not exists b2c_changed_at timestamptz;
alter table public.business_products add column if not exists b2c_no bigint generated always as identity;  -- stable public product number

alter table public.business_products drop constraint if exists business_products_b2c_check;
alter table public.business_products add constraint business_products_b2c_check check (
      (price_amount is null or (price_amount > 0 and price_amount < 10000000))
  and (currency is null or currency in ('USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD'))
  and (size_grams is null or (size_grams > 0 and size_grams <= 100000))
  and (grade is null or grade in ('Ceremonial', 'Culinary', 'Koicha', 'Usucha', 'Latte grade', 'Food grade'))
  and (cultivar is null or char_length(cultivar) <= 80)
  and (region is null or char_length(region) <= 40)
  and (brand is null or char_length(brand) <= 80)
  and (link_name is null or char_length(link_name) <= 250)
  and (photo_path is null or (char_length(photo_path) <= 200 and photo_path like user_id::text || '/%'))
  and (b2c_status is null or b2c_status in ('pending', 'approved', 'declined'))
  and (not b2c or char_length(btrim(coalesce(brand, ''))) >= 2));

-- What staff approve and the database shows.
create or replace function public.product_snapshot(r public.business_products) returns jsonb language sql stable as $$
  select jsonb_build_object('name', btrim(r.name), 'description', r.description, 'url', r.url, 'brand', btrim(r.brand), 'link_name', r.link_name,
    'price_amount', r.price_amount, 'currency', r.currency, 'size_grams', r.size_grams, 'grade', r.grade, 'cultivar', r.cultivar, 'region', r.region, 'photo_path', r.photo_path);
$$;

-- Owners can't approve their own product: status and the public copy are worked out here. Only admin_decide_product marks a row as decided.
create or replace function public.business_products_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if current_setting('app.b2c_decision', true) = new.id::text then return new; end if;
  if tg_op = 'INSERT' then new.b2c_live := null; new.b2c_status := null;
  else new.b2c_live := old.b2c_live; new.b2c_status := old.b2c_status;
  end if;
  if not new.b2c then
    new.b2c_live := null; new.b2c_status := null;
  elsif new.b2c_live is not null and new.b2c_live = public.product_snapshot(new) then
    new.b2c_status := 'approved';
  elsif tg_op = 'UPDATE' and old.b2c and old.b2c_status = 'declined' and public.product_snapshot(old) = public.product_snapshot(new) then
    new.b2c_status := 'declined';
  else
    if tg_op = 'INSERT' or old.b2c_status is distinct from 'pending' or public.product_snapshot(old) <> public.product_snapshot(new) then new.b2c_changed_at := now(); end if;
    new.b2c_status := 'pending';
  end if;
  return new;
end $$;
drop trigger if exists business_products_guard on public.business_products;
create trigger business_products_guard before insert or update on public.business_products for each row execute function public.business_products_guard();

-- Product photos go in the business-banners bucket, in the owner's own folder (upload and delete rules from business_profiles.sql).

-- The approved products, for the public product database. Includes the wholesale listings the owner holds, so a product can replace
-- a researched entry only for a brand that listing sells.
create or replace function public.b2c_products() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(b.b2c_live || jsonb_build_object('no', b.b2c_no,
           'slugs', coalesce((select jsonb_agg(o.slug) from public.supplier_owners o where o.user_id = b.user_id), '[]'::jsonb)) order by b.b2c_no), '[]'::jsonb)
  from public.business_products b join public.profiles p on p.id = b.user_id and p.account_type <> 'general'
  where b.b2c and b.b2c_live is not null;
$$;
revoke all on function public.b2c_products() from public;
grant execute on function public.b2c_products() to anon, authenticated;

-- The business pages show the photo and matcha facts too.
create or replace function public.supplier_products(p_slug text) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', b.id, 'name', b.name, 'description', b.description, 'price', b.price, 'url', b.url,
           'photo_path', b.photo_path, 'grade', b.grade, 'cultivar', b.cultivar, 'region', b.region) order by b.created_at), '[]'::json)
  from public.business_products b join public.supplier_owners o on o.user_id = b.user_id where o.slug = p_slug;
$$;
revoke all on function public.supplier_products(text) from public;
grant execute on function public.supplier_products(text) to anon, authenticated;

create or replace function public.cafe_products(p_cafe_id text) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', b.id, 'name', b.name, 'description', b.description, 'price', b.price, 'url', b.url,
           'photo_path', b.photo_path, 'grade', b.grade, 'cultivar', b.cultivar, 'region', b.region) order by b.created_at), '[]'::json)
  from public.cafe_owners o join public.business_products b on b.user_id = o.user_id
  where o.cafe_id = p_cafe_id;
$$;
revoke all on function public.cafe_products(text) from public;
grant execute on function public.cafe_products(text) to anon, authenticated;

-- ---------------------------------------------------------------- staff approval
create or replace function public.admin_product_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', b.id, 'no', b.b2c_no, 'changed_at', coalesce(b.b2c_changed_at, b.created_at),
      'member', p.display_name, 'business', p.business_name, 'account_type', p.account_type, 'email', u.email,
      'slugs', coalesce((select jsonb_agg(o.slug) from public.supplier_owners o where o.user_id = b.user_id), '[]'::jsonb),
      'product', public.product_snapshot(b), 'live', b.b2c_live) order by coalesce(b.b2c_changed_at, b.created_at))
    from public.business_products b join public.profiles p on p.id = b.user_id left join auth.users u on u.id = b.user_id
    where b.b2c and b.b2c_status = 'pending'), '[]'::jsonb);
end $$;
revoke all on function public.admin_product_queue() from public, anon;
grant execute on function public.admin_product_queue() to authenticated;

-- Approve or decline exactly what staff saw: if the owner changed it in the meantime nothing happens (false) and the queue shows the new version.
create or replace function public.admin_decide_product(p_id uuid, p_approve boolean, p_seen jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.business_products%rowtype;
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  select * into r from public.business_products where id = p_id and b2c and b2c_status = 'pending' for update;
  if not found or public.product_snapshot(r) <> p_seen then return false; end if;
  perform set_config('app.b2c_decision', p_id::text, true);
  if p_approve then update public.business_products set b2c_status = 'approved', b2c_live = public.product_snapshot(r) where id = p_id;
  else update public.business_products set b2c_status = 'declined' where id = p_id;
  end if;
  perform set_config('app.b2c_decision', '', true);
  return true;
end $$;
revoke all on function public.admin_decide_product(uuid, boolean, jsonb) from public, anon;
grant execute on function public.admin_decide_product(uuid, boolean, jsonb) to authenticated;
