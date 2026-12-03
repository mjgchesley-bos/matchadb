-- MatchaDB 2026-12-02: (1) a member may post photos with no words; (2) the star rating a member gave shows beside their comment.
-- Run once in the Supabase SQL editor (safe to re-run). Needs comment_avatars.sql and comment_hearts.sql first.

-- 1. Words are optional when there is at least one photo. Still never an empty post, still at most 1,500 characters.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.comments'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%char_length(body)%' loop
    execute format('alter table public.comments drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.comments add constraint comments_body_or_photo_check
  check (char_length(body) <= 1500 and (char_length(btrim(body)) >= 1 or coalesce(array_length(photos, 1), 0) >= 1));

-- 2. The commenter's own rating of the same product or café, appended as a last column so existing queries keep working.
--    Only the score of someone who chose to post publicly on that page is shown; ratings without a comment stay private.
create or replace view public.approved_comments with (security_invoker = false) as
  select c.id, c.target_type, c.target_key, c.body, c.photos, c.created_at, p.display_name,
         public.member_tier(public.member_points(c.user_id)) as tier, p.is_public as public_profile,
         p.avatar as avatar, case when p.is_public then p.avatar_path else null end as avatar_path,
         case when c.target_type = 'cafe' then (select cr.score from public.cafe_ratings cr where cr.user_id = c.user_id and cr.cafe_id = c.target_key)
              when c.target_type = 'product' and c.target_key ~ '^[0-9]+$' then (select r.score from public.ratings r where r.user_id = c.user_id and r.product_id = c.target_key::int)
         end as rating
  from public.comments c
  join public.profiles p on p.id = c.user_id
  where c.status = 'approved';
grant select on public.approved_comments to anon, authenticated;

create or replace function public.ranked_comments(p_type text, p_key text, p_limit integer default 15, p_offset integer default 0)
returns setof jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(r) from (
    select a.id, a.body, a.photos, a.created_at, a.display_name, a.tier, a.public_profile, a.avatar, a.avatar_path, a.rating, coalesce(h.hearts, 0) as hearts
    from public.approved_comments a
    left join public.comment_heart_counts h on h.comment_id = a.id
    where a.target_type = p_type and a.target_key = p_key
    order by coalesce(h.hearts, 0) desc, a.created_at desc
    limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0)
  ) r;
$$;
grant execute on function public.ranked_comments(text, text, integer, integer) to anon, authenticated;
