-- MatchaDB (2026-11-30): wholesalers cannot open a conversation with a café (it would invite mass advertising). A café writes first; from then on
-- that wholesaler can reply. Replaces dm_refusal from business_messages.sql. Run once in the Supabase SQL editor (safe to re-run).
create or replace function public.dm_refusal(p_to uuid) returns text language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); r record; mine text;
begin
  if me is null then return 'sign_in'; end if;
  select id, is_public, accept_dms, account_type into r from public.profiles where id = p_to;
  if not found or r.id = me then return 'no_such_member'; end if;
  if exists (select 1 from public.dm_blocks where (blocker_id = r.id and blocked_id = me) or (blocker_id = me and blocked_id = r.id)) then return 'blocked'; end if;
  if not r.accept_dms then return 'closed'; end if;
  select account_type into mine from public.profiles where id = me;
  if mine = 'wholesaler' and r.account_type = 'cafe_owner' and not exists (select 1 from public.messages m where m.sender_id = r.id and m.recipient_id = me) then
    return 'cafes_first';
  end if;
  if not (r.is_public
          or (public.dm_is_business(me) and public.dm_is_business(r.id))
          or exists (select 1 from public.follows f where f.follower_id = r.id and f.followee_id = me)
          or exists (select 1 from public.messages m where m.sender_id = r.id and m.recipient_id = me)) then
    return 'closed';
  end if;
  return null;
end $$;
revoke all on function public.dm_refusal(uuid) from public, anon, authenticated;
