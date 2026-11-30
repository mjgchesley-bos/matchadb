-- MatchaDB (2026-11-30): businesses message each other from their café and wholesale pages, and members get an email when a new message arrives
-- (their own switch in profile settings). Conversations are addressed by a "handle": cafe:<id>, wholesale:<slug>, a username, or id:<uuid> for a
-- member who has none. Run once in the Supabase SQL editor (safe to re-run). Needs tiers_menus_dms.sql and supplier_pages.sql.
--
-- Email is sent by the database through Resend (https://resend.com) only after its API key is stored in Supabase Vault under the name
-- resend_api_key. Until then messages work and no email is attempted. To switch it on (run by the site owner, never committed):
--   select vault.create_secret('<the Resend API key>', 'resend_api_key');

alter table public.profiles add column if not exists email_on_message boolean not null default true;
alter table public.messages add column if not exists emailed_at timestamptz;

create or replace function public.dm_is_business(p_user uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = p_user and account_type <> 'general');
$$;

-- The name shown in a conversation: the business name for business accounts, else the username.
create or replace function public.dm_name(p_user uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(case when p.account_type <> 'general' then nullif(btrim(p.business_name), '') end, p.display_name, 'MatchaDB member') from public.profiles p where p.id = p_user;
$$;

create or replace function public.dm_handle(p_user uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select 'cafe:' || o.cafe_id from public.cafe_owners o join public.profiles p on p.id = o.user_id and p.account_type <> 'general' where o.user_id = p_user order by o.created_at limit 1),
    (select 'wholesale:' || o.slug from public.supplier_owners o join public.profiles p on p.id = o.user_id and p.account_type <> 'general' where o.user_id = p_user order by o.created_at limit 1),
    (select p.display_name from public.profiles p where p.id = p_user),
    'id:' || p_user::text);
$$;

-- Who a handle means, as seen by the caller. id:<uuid> only works inside a conversation that already exists.
create or replace function public.dm_resolve(p_handle text) returns uuid language plpgsql stable security definer set search_path = public as $$
declare h text := btrim(coalesce(p_handle, '')); o uuid; me uuid := auth.uid();
begin
  if h like 'cafe:%' then
    select x.user_id into o from public.cafe_owners x join public.profiles p on p.id = x.user_id and p.account_type <> 'general' where x.cafe_id = substr(h, 6) order by x.created_at limit 1;
  elsif h like 'wholesale:%' then
    select x.user_id into o from public.supplier_owners x join public.profiles p on p.id = x.user_id and p.account_type <> 'general' where x.slug = substr(h, 11) order by x.created_at limit 1;
  elsif h like 'id:%' then
    select p.id into o from public.profiles p where p.id::text = substr(h, 4)
      and exists (select 1 from public.messages m where (m.sender_id = me and m.recipient_id = p.id) or (m.sender_id = p.id and m.recipient_id = me));
  else
    select p.id into o from public.profiles p where lower(p.display_name) = lower(h);
  end if;
  return o;
end $$;
revoke all on function public.dm_is_business(uuid), public.dm_name(uuid), public.dm_handle(uuid), public.dm_resolve(text) from public, anon, authenticated;

-- May the signed-in member write to this one? Returns null when allowed, else the reason.
create or replace function public.dm_refusal(p_to uuid) returns text language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); r record;
begin
  if me is null then return 'sign_in'; end if;
  select id, is_public, accept_dms into r from public.profiles where id = p_to;
  if not found or r.id = me then return 'no_such_member'; end if;
  if exists (select 1 from public.dm_blocks where (blocker_id = r.id and blocked_id = me) or (blocker_id = me and blocked_id = r.id)) then return 'blocked'; end if;
  if not r.accept_dms then return 'closed'; end if;
  if not (r.is_public
          or (public.dm_is_business(me) and public.dm_is_business(r.id))
          or exists (select 1 from public.follows f where f.follower_id = r.id and f.followee_id = me)
          or exists (select 1 from public.messages m where m.sender_id = r.id and m.recipient_id = me)) then
    return 'closed';
  end if;
  return null;
end $$;
revoke all on function public.dm_refusal(uuid) from public, anon, authenticated;

create or replace function public.send_message(p_to text, p_body text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; why text; b text := btrim(coalesce(p_body, ''));
begin
  if me is null then return json_build_object('ok', false, 'error', 'sign_in'); end if;
  if char_length(b) < 1 or char_length(b) > 1000 then return json_build_object('ok', false, 'error', 'length'); end if;
  o := public.dm_resolve(p_to);
  if o is null then return json_build_object('ok', false, 'error', 'no_such_member'); end if;
  why := public.dm_refusal(o);
  if why is not null then return json_build_object('ok', false, 'error', why); end if;
  if (select count(*) from public.messages where sender_id = me and created_at > now() - interval '1 hour') >= 20 then
    return json_build_object('ok', false, 'error', 'rate');
  end if;
  insert into public.messages (sender_id, recipient_id, body) values (me, o, b);
  return json_build_object('ok', true);
end $$;
revoke all on function public.send_message(text, text) from public, anon;
grant execute on function public.send_message(text, text) to authenticated;

-- My conversations, newest first.
create or replace function public.inbox() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.at desc), '[]'::json) from (
    select public.dm_handle(p.id) as handle, public.dm_name(p.id) as name, p.account_type, p.avatar, p.avatar_path,
           max(m.created_at) as at,
           (array_agg(m.body order by m.created_at desc))[1] as last,
           count(*) filter (where m.recipient_id = auth.uid() and m.read_at is null) as unread
    from public.messages m
    join public.profiles p on p.id = case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end
    where auth.uid() is not null and (m.sender_id = auth.uid() or m.recipient_id = auth.uid())
    group by p.id, p.account_type, p.avatar, p.avatar_path
  ) x;
$$;
revoke all on function public.inbox() from public, anon;
grant execute on function public.inbox() to authenticated;

-- The head of a conversation: who it is with, where their page is, and whether I can write.
create or replace function public.dm_contact(p_with text) returns json
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; r record;
begin
  if me is null then return null; end if;
  o := public.dm_resolve(p_with);
  if o is null or o = me then return null; end if;
  select account_type, avatar, avatar_path, display_name, is_public into r from public.profiles where id = o;
  return json_build_object('handle', public.dm_handle(o), 'name', public.dm_name(o), 'account_type', r.account_type, 'avatar', r.avatar, 'avatar_path', r.avatar_path,
    'username', case when r.is_public then r.display_name end, 'refusal', public.dm_refusal(o),
    'blocked', exists (select 1 from public.dm_blocks where blocker_id = me and blocked_id = o));
end $$;
revoke all on function public.dm_contact(text) from public, anon;
grant execute on function public.dm_contact(text) to authenticated;

create or replace function public.thread(p_with text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; res json;
begin
  if me is null then return '[]'::json; end if;
  o := public.dm_resolve(p_with);
  if o is null then return '[]'::json; end if;
  update public.messages set read_at = now() where recipient_id = me and sender_id = o and read_at is null;
  select coalesce(json_agg(json_build_object('id', t.id, 'mine', t.sender_id = me, 'body', t.body, 'at', t.created_at) order by t.created_at), '[]'::json) into res
  from (select * from public.messages where (sender_id = me and recipient_id = o) or (sender_id = o and recipient_id = me) order by created_at desc limit 200) t;
  return res;
end $$;
revoke all on function public.thread(text) from public, anon;
grant execute on function public.thread(text) to authenticated;

create or replace function public.block_member(p_name text, p_block boolean) returns void
language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  if auth.uid() is null then return; end if;
  o := public.dm_resolve(p_name);
  if o is null or o = auth.uid() then return; end if;
  if p_block then insert into public.dm_blocks (blocker_id, blocked_id) values (auth.uid(), o) on conflict do nothing;
  else delete from public.dm_blocks where blocker_id = auth.uid() and blocked_id = o; end if;
end $$;
revoke all on function public.block_member(text, boolean) from public, anon;
grant execute on function public.block_member(text, boolean) to authenticated;

-- Show "Message this business" only to a signed-in business looking at another business that takes messages.
create or replace function public.business_can_dm(p_handle text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid;
begin
  if me is null or not (p_handle like 'cafe:%' or p_handle like 'wholesale:%') or not public.dm_is_business(me) then return false; end if;
  o := public.dm_resolve(p_handle);
  return o is not null and public.dm_refusal(o) is null;
end $$;
revoke all on function public.business_can_dm(text) from public, anon;
grant execute on function public.business_can_dm(text) to authenticated;

-- ---------------------------------------------------------------- email when a new message arrives
create extension if not exists pg_net;

create or replace function public.email_alerts_ready() returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  return exists (select 1 from vault.secrets where name = 'resend_api_key');
exception when others then return false;
end $$;
revoke all on function public.email_alerts_ready() from public, anon;
grant execute on function public.email_alerts_ready() to authenticated;

-- One email per conversation until it is read (or 6 hours pass), at most 12 a day per member. The message text is never put in the email.
-- Any failure is swallowed: sending a message must never depend on email.
create or replace function public.messages_email_alert() returns trigger language plpgsql security definer set search_path = public as $$
declare k text; addr text; who text;
begin
  begin
    select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key';
    if k is null then return new; end if;
    if not exists (select 1 from public.profiles where id = new.recipient_id and email_on_message) then return new; end if;
    if exists (select 1 from public.messages m where m.recipient_id = new.recipient_id and m.sender_id = new.sender_id and m.read_at is null and m.emailed_at > now() - interval '6 hours') then return new; end if;
    if (select count(*) from public.messages m where m.recipient_id = new.recipient_id and m.emailed_at > now() - interval '1 day') >= 12 then return new; end if;
    select email into addr from auth.users where id = new.recipient_id;
    if addr is null then return new; end if;
    who := left(regexp_replace(public.dm_name(new.sender_id), '[[:cntrl:]]', ' ', 'g'), 80);
    perform net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', 'MatchaDB <notifications@matchadb.com>', 'to', jsonb_build_array(addr),
        'subject', 'New message from ' || who || ' on MatchaDB',
        'text', who || ' sent you a message on MatchaDB.' || E'\n\nRead and reply: https://matchadb.com/messages'
                || E'\n\nTo stop these emails, switch off "Email me when I get a new message" in your message settings: https://matchadb.com/messages#settings'));
    update public.messages set emailed_at = now() where id = new.id;
  exception when others then
    raise warning 'message email not sent: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists messages_email_alert on public.messages;
create trigger messages_email_alert after insert on public.messages for each row execute function public.messages_email_alert();
