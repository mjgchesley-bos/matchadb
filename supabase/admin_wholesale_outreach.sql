-- MatchaDB: "Wholesaler requests to follow up" for the admin approvals tab (staff only). Run once in the Supabase SQL editor (safe to re-run).
-- Why: a café can ask a wholesaler for a sample or a quote before that wholesaler has an account here, so nobody on the wholesaler's side is told
-- unless we reach out. This lists every such request (held until the café claim is approved, or sent) with whether the wholesaler is on MatchaDB
-- and whether we hold a trade email for it, and lets the owner mark a wholesaler "contacted".
-- Needs admin_activity.sql (is_staff), supplier_requests.sql, b2b_flow.sql (held_requests, dm_resolve).

create table if not exists public.wholesale_outreach (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,80}$'),
  contacted_at timestamptz not null default now(),
  note text
);
alter table public.wholesale_outreach enable row level security;
revoke all on public.wholesale_outreach from public, anon, authenticated;

create or replace function public.admin_wholesale_requests() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'slug', x.slug, 'kind', x.kind, 'status', x.status, 'created_at', x.created_at, 'body', x.body,
      'member', p.display_name, 'business', coalesce(nullif(p.business_name, ''), ar.business), 'email', u.email,
      'on_site', public.dm_resolve('wholesale:' || x.slug) is not null,
      'has_email', exists (select 1 from public.supplier_contact_emails e where e.slug = x.slug and e.opted_out_at is null),
      'contacted_at', o.contacted_at,
      'cafe_claim_pending', exists (select 1 from public.account_requests r where r.user_id = x.user_id and r.kind = 'cafe_owner' and r.status = 'pending')
    ) order by x.created_at desc)
    from (
      select distinct on (q.user_id, q.kind, q.slug, left(q.body, 200)) q.*
      from (
        select h.user_id, h.kind, s as slug, h.body, h.created_at, 'held'::text as status
          from public.held_requests h, unnest(h.slugs) s where h.released_at is null
        union all
        select r.cafe_user, r.kind, r.slug, r.body, r.created_at, case when r.delivered_at is not null then 'delivered' else r.via end
          from public.supplier_requests r where r.created_at > now() - interval '60 days'
      ) q
      order by q.user_id, q.kind, q.slug, left(q.body, 200), q.created_at
    ) x
    left join public.profiles p on p.id = x.user_id
    left join auth.users u on u.id = x.user_id
    left join public.wholesale_outreach o on o.slug = x.slug
    left join lateral (select a.business from public.account_requests a where a.user_id = x.user_id and a.kind = 'cafe_owner' order by a.created_at desc limit 1) ar on true
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_wholesale_requests() from public, anon;
grant execute on function public.admin_wholesale_requests() to authenticated;

create or replace function public.admin_mark_wholesaler_contacted(p_slug text, p_note text default null) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  if p_slug is null or p_slug !~ '^[a-z0-9-]{2,80}$' then return false; end if;
  insert into public.wholesale_outreach (slug, contacted_at, note) values (p_slug, now(), left(p_note, 300))
    on conflict (slug) do update set contacted_at = now(), note = coalesce(excluded.note, public.wholesale_outreach.note);
  return true;
end $$;
revoke all on function public.admin_mark_wholesaler_contacted(text, text) from public, anon;
grant execute on function public.admin_mark_wholesaler_contacted(text, text) to authenticated;
