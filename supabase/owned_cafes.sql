-- MatchaDB: the list of café ids that have an owner, an owner page or owner events, in ONE small answer.
-- The café pages used to ask three questions per café (owner? page? events?) on every render; crawlers render tens of thousands of cafés,
-- and that alone used up the free plan's data allowance. Now a server asks this once every 30 seconds and skips the questions for every other café.
-- Run once in the Supabase SQL editor (safe to run again). Returns only café ids, never who owns them.
create or replace function public.owned_cafe_ids() returns setof text
language sql stable security definer set search_path = public as $$
  select cafe_id from public.cafe_owners
  union select cafe_id from public.cafe_pages
  union select cafe_id from public.cafe_events;
$$;
revoke all on function public.owned_cafe_ids() from public;
grant execute on function public.owned_cafe_ids() to anon, authenticated;
