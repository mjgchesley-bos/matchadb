-- MatchaDB (2026-11-30): no approval step for business products. With "Add to B2C product inventory" on, a product is in the public database as
-- soon as it is saved, and so are later changes. Staff can remove one afterwards; the owner cannot switch a removed product back on.
-- Replaces the approval functions of b2c_products.sql. Run once in the Supabase SQL editor (safe to re-run), after b2c_products.sql.

-- b2c_status: approved = in the database, declined = removed by staff. Always set here, never by the owner.
create or replace function public.business_products_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if current_setting('app.b2c_decision', true) = new.id::text then return new; end if;
  if tg_op = 'UPDATE' and old.b2c_status = 'declined' then
    new.b2c_status := 'declined'; new.b2c_live := null;
  elsif new.b2c then
    new.b2c_status := 'approved'; new.b2c_live := public.product_snapshot(new);
    if tg_op = 'INSERT' then new.b2c_changed_at := now();
    elsif old.b2c_live is distinct from new.b2c_live then new.b2c_changed_at := now();
    end if;
  else
    new.b2c_status := null; new.b2c_live := null;
  end if;
  return new;
end $$;

-- anything that was waiting goes live
update public.business_products set b2c = true where b2c and b2c_status = 'pending';

-- The public list now says which business provided each product.
create or replace function public.b2c_products() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(b.b2c_live || jsonb_build_object('no', b.b2c_no, 'business', coalesce(nullif(btrim(p.business_name), ''), p.display_name),
           'slugs', coalesce((select jsonb_agg(o.slug) from public.supplier_owners o where o.user_id = b.user_id), '[]'::jsonb)) order by b.b2c_no), '[]'::jsonb)
  from public.business_products b join public.profiles p on p.id = b.user_id and p.account_type <> 'general'
  where b.b2c and b.b2c_live is not null;
$$;
revoke all on function public.b2c_products() from public;
grant execute on function public.b2c_products() to anon, authenticated;

drop function if exists public.admin_product_queue();
drop function if exists public.admin_decide_product(uuid, boolean, jsonb);

-- What businesses added to or changed in the database in the last 30 days, plus anything removed (staff only).
create or replace function public.admin_products() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.at desc) from (
      select coalesce(b.b2c_changed_at, b.created_at) as at, jsonb_build_object('id', b.id, 'no', b.b2c_no, 'changed_at', coalesce(b.b2c_changed_at, b.created_at),
        'member', p.display_name, 'business', p.business_name, 'removed', b.b2c_status = 'declined',
        'slugs', coalesce((select jsonb_agg(o.slug) from public.supplier_owners o where o.user_id = b.user_id), '[]'::jsonb),
        'product', public.product_snapshot(b)) as j
      from public.business_products b join public.profiles p on p.id = b.user_id
      where b.b2c_status = 'declined' or (b.b2c_status = 'approved' and coalesce(b.b2c_changed_at, b.created_at) > now() - interval '30 days')
      order by 1 desc limit 100) x), '[]'::jsonb);
end $$;
revoke all on function public.admin_products() from public, anon;
grant execute on function public.admin_products() to authenticated;

create or replace function public.admin_remove_product(p_id uuid, p_removed boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.business_products%rowtype;
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  select * into r from public.business_products where id = p_id for update;
  if not found then return false; end if;
  perform set_config('app.b2c_decision', p_id::text, true);
  if p_removed then
    update public.business_products set b2c_status = 'declined', b2c_live = null where id = p_id;
  else
    update public.business_products set b2c_status = case when r.b2c then 'approved' end, b2c_live = case when r.b2c then public.product_snapshot(r) end where id = p_id;
  end if;
  perform set_config('app.b2c_decision', '', true);
  return true;
end $$;
revoke all on function public.admin_remove_product(uuid, boolean) from public, anon;
grant execute on function public.admin_remove_product(uuid, boolean) to authenticated;
