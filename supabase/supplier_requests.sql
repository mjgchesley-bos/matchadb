-- MatchaDB (2026-12-03): cafés ask wholesalers for quotes and samples, and reach wholesalers that have not joined yet.
--
--  * A café owner writes one request (an open text box) to one or many wholesale listings: send_supplier_request().
--  * A wholesaler that owns its listing gets it as an ordinary message (and the usual "new message" email).
--  * A wholesaler that has not claimed its listing gets one short email at the address it publishes on its own website
--    (supplier_contact_emails, filled by scripts/sync_business_contacts.py), with a link to its inbox. The request waits in
--    supplier_requests and is put into the inbox the moment the listing gets an owner. Every such email has a "stop these emails" link.
--  * Cafés start every conversation; nothing here lets a wholesaler write first (see messages_cafes_first.sql).
--  * cafe_suppliers: a café owner names the wholesalers whose matcha it serves ("Supplied by" on the café page, "Served at" on the listing).
--  * supplier_pages: two more ordering terms a wholesaler can state (lead time, availability).
--
-- Run once in the Supabase SQL editor (safe to re-run). Needs business_messages.sql, messages_cafes_first.sql, message_email_hello.sql,
-- supplier_pages.sql and cafe_pages.sql. The Resend key stays in Vault under resend_api_key.

alter table public.supplier_pages add column if not exists lead_time text check (lead_time is null or char_length(lead_time) <= 300);
alter table public.supplier_pages add column if not exists availability text check (availability is null or char_length(availability) <= 300);

-- ---------------------------------------------------------------- the address a wholesaler publishes for trade enquiries
create table if not exists public.supplier_contact_emails (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,80}$'),
  email text not null check (char_length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  token uuid not null default gen_random_uuid() unique,       -- the "stop these emails" link
  source text not null default 'auto' check (source in ('auto', 'manual')),
  opted_out_at timestamptz,
  last_emailed_at timestamptz,
  added_at timestamptz not null default now()
);
alter table public.supplier_contact_emails enable row level security;
revoke all on table public.supplier_contact_emails from anon, authenticated;
grant select, insert, update, delete on table public.supplier_contact_emails to service_role;

-- ---------------------------------------------------------------- every request a café sends
create table if not exists public.supplier_requests (
  id bigint generated always as identity primary key,
  batch uuid not null,
  kind text not null check (kind in ('quote', 'sample', 'message')),
  cafe_user uuid not null references auth.users (id) on delete cascade,
  cafe_id text not null,
  slug text not null check (slug ~ '^[a-z0-9-]{2,80}$'),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  via text not null check (via in ('inbox', 'email', 'waiting')),     -- how it reached (or will reach) the wholesaler
  created_at timestamptz not null default now(),
  delivered_at timestamptz                                            -- when it was put into the wholesaler's inbox
);
create index if not exists supplier_requests_slug_idx on public.supplier_requests (slug) where delivered_at is null;
create index if not exists supplier_requests_user_idx on public.supplier_requests (cafe_user, created_at desc);
alter table public.supplier_requests enable row level security;
revoke all on table public.supplier_requests from anon, authenticated;
grant select on table public.supplier_requests to authenticated;
drop policy if exists "supplier requests: read mine" on public.supplier_requests;
create policy "supplier requests: read mine" on public.supplier_requests for select to authenticated using (cafe_user = auth.uid());

-- One notice to a wholesaler that has no account yet. Internal: never callable from the browser.
create or replace function public.send_supplier_request_notice(p_to text, p_slug text, p_token uuid, p_waiting integer) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  k text; n integer := greatest(coalesce(p_waiting, 1), 1); line text; req bigint;
  view_url text := 'https://www.matchadb.com/messages?claim=' || p_slug;
  page_url text := 'https://www.matchadb.com/wholesale/' || p_slug;
  off_url text := 'https://www.matchadb.com/wholesale/email-off?t=' || p_token::text;
  l2 text := 'It was sent through your free wholesale listing on MatchaDB, a matcha database that cafe owners use to find suppliers: ';
  l3 text := 'Sign in to open your inbox and reply to the cafe directly. Signing in with an address at your company confirms the listing is yours.';
begin
  if p_slug !~ '^[a-z0-9-]{2,80}$' or p_to is null or p_token is null then return null; end if;
  select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'resend_api_key';
  if k is null then return null; end if;
  line := case when n = 1 then '1 new request from a cafe awaits your response on MatchaDB.' else n || ' new requests from cafes await your response on MatchaDB.' end;
  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'MatchaDB <hello@matchadb.com>',
      'to', jsonb_build_array(p_to),
      'subject', rtrim(line, '.'),
      'text', line || E'\n\n' || l2 || page_url || E'\n\n' || l3 || E'\n\nView request: ' || view_url || E'\n\nStop emails about requests to this listing: ' || off_url,
      'html', '<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2a17">'
        || '<p>' || line || '</p>'
        || '<p>' || l2 || '<a href="' || page_url || '" style="color:#3c7a2a">' || page_url || '</a></p>'
        || '<p>' || l3 || '</p>'
        || '<p><a href="' || view_url || '" style="display:inline-block;background:#3c7a2a;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:999px">View request</a></p>'
        || '<p style="font-size:12px;color:#6b7264;margin-top:28px"><a href="' || off_url || '" style="color:#6b7264">Stop emails about requests to this listing</a></p></div>')
  ) into req;
  return req;
end $$;
revoke all on function public.send_supplier_request_notice(text, text, uuid, integer) from public, anon, authenticated;

-- A café owner sends one request to up to 20 wholesale listings. Returns how each one was reached.
create or replace function public.send_supplier_request(p_kind text, p_slugs text[], p_body text) returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); cafe text; b text := btrim(coalesce(p_body, '')); body_full text; s text; o uuid; slugs text[];
  batch uuid := gen_random_uuid(); c public.supplier_contact_emails%rowtype;
  n_inbox integer := 0; n_email integer := 0; n_wait integer := 0; n_closed integer := 0; n_dup integer := 0;
begin
  if me is null then return json_build_object('ok', false, 'error', 'sign_in'); end if;
  if p_kind is null or p_kind not in ('quote', 'sample', 'message') then return json_build_object('ok', false, 'error', 'kind'); end if;
  select x.cafe_id into cafe from public.cafe_owners x join public.profiles p on p.id = x.user_id and p.account_type = 'cafe_owner'
    where x.user_id = me order by x.created_at limit 1;
  if cafe is null then return json_build_object('ok', false, 'error', 'cafes_only'); end if;
  if char_length(b) < 1 or char_length(b) > 900 then return json_build_object('ok', false, 'error', 'length'); end if;
  select array_agg(distinct x) into slugs from unnest(coalesce(p_slugs, '{}'::text[])) x where x ~ '^[a-z0-9-]{2,80}$';
  if slugs is null or cardinality(slugs) > 20 then return json_build_object('ok', false, 'error', 'slugs'); end if;
  if (select count(*) from public.supplier_requests where cafe_user = me and created_at > now() - interval '1 day') + cardinality(slugs) > 60 then
    return json_build_object('ok', false, 'error', 'rate');
  end if;
  body_full := case p_kind when 'quote' then E'Quote request\n\n' when 'sample' then E'Sample request\n\n' else '' end || b;

  foreach s in array slugs loop
    -- one request of a kind per wholesaler per day
    if exists (select 1 from public.supplier_requests where cafe_user = me and slug = s and kind = p_kind and created_at > now() - interval '1 day') then
      n_dup := n_dup + 1; continue;
    end if;
    o := public.dm_resolve('wholesale:' || s);
    if o is not null then
      if o = me or public.dm_refusal(o) is not null then n_closed := n_closed + 1; continue; end if;
      insert into public.messages (sender_id, recipient_id, body) values (me, o, body_full);   -- the message trigger emails them
      insert into public.supplier_requests (batch, kind, cafe_user, cafe_id, slug, body, via, delivered_at) values (batch, p_kind, me, cafe, s, body_full, 'inbox', now());
      n_inbox := n_inbox + 1;
    else
      select * into c from public.supplier_contact_emails where slug = s and opted_out_at is null;
      if found then
        insert into public.supplier_requests (batch, kind, cafe_user, cafe_id, slug, body, via) values (batch, p_kind, me, cafe, s, body_full, 'email');
        n_email := n_email + 1;
        -- at most one email a day to a listing, however many cafés write
        if c.last_emailed_at is null or c.last_emailed_at < now() - interval '20 hours' then
          begin
            if public.send_supplier_request_notice(c.email, s, c.token,
                 (select count(*)::integer from public.supplier_requests where slug = s and delivered_at is null)) is not null then
              update public.supplier_contact_emails set last_emailed_at = now() where slug = s;
            end if;
          exception when others then
            raise warning 'request email not sent: %', sqlerrm;
          end;
        end if;
      else
        insert into public.supplier_requests (batch, kind, cafe_user, cafe_id, slug, body, via) values (batch, p_kind, me, cafe, s, body_full, 'waiting');
        n_wait := n_wait + 1;
      end if;
    end if;
  end loop;
  return json_build_object('ok', true, 'inbox', n_inbox, 'emailed', n_email, 'waiting', n_wait, 'closed', n_closed, 'already', n_dup);
end $$;
revoke all on function public.send_supplier_request(text, text[], text) from public, anon;
grant execute on function public.send_supplier_request(text, text[], text) to authenticated;

-- The new-message email (message_email_hello.sql), now silent while waiting requests are being moved into a new owner's inbox.
create or replace function public.messages_email_alert() returns trigger language plpgsql security definer set search_path = public as $$
declare addr text;
begin
  begin
    if coalesce(current_setting('app.quiet_messages', true), '') = '1' then return new; end if;
    if not exists (select 1 from public.profiles where id = new.recipient_id and email_on_message) then return new; end if;
    if exists (select 1 from public.messages m where m.recipient_id = new.recipient_id and m.sender_id = new.sender_id and m.read_at is null and m.emailed_at > now() - interval '6 hours') then return new; end if;
    if (select count(*) from public.messages m where m.recipient_id = new.recipient_id and m.emailed_at > now() - interval '1 day') >= 12 then return new; end if;
    select email into addr from auth.users where id = new.recipient_id;
    if public.send_message_notice(addr, (select count(*)::integer from public.messages m where m.recipient_id = new.recipient_id and m.read_at is null)) is not null then
      update public.messages set emailed_at = now() where id = new.id;
    end if;
  exception when others then
    raise warning 'message email not sent: %', sqlerrm;
  end;
  return new;
end $$;

-- When a listing gets its owner, every request that was waiting for it becomes a message in that owner's inbox, in the order it was sent.
-- Any failure is swallowed: approving a claim must never depend on this.
create or replace function public.supplier_requests_deliver() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  begin
    perform set_config('app.quiet_messages', '1', true);
    for r in select * from public.supplier_requests where slug = new.slug and delivered_at is null and cafe_user <> new.user_id order by created_at loop
      insert into public.messages (sender_id, recipient_id, body, created_at) values (r.cafe_user, new.user_id, r.body, r.created_at);
      update public.supplier_requests set delivered_at = now() where id = r.id;
    end loop;
    perform set_config('app.quiet_messages', '', true);
  exception when others then
    raise warning 'waiting requests not delivered: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists supplier_requests_deliver on public.supplier_owners;
create trigger supplier_requests_deliver after insert on public.supplier_owners for each row execute function public.supplier_requests_deliver();

-- How many requests are waiting for a listing nobody owns yet (shown on the "open your inbox" screen; a number only).
create or replace function public.supplier_requests_waiting(p_slug text) returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.supplier_requests where slug = p_slug and delivered_at is null and auth.uid() is not null;
$$;
revoke all on function public.supplier_requests_waiting(text) from public, anon;
grant execute on function public.supplier_requests_waiting(text) to authenticated;

-- The "stop these emails" link. Anyone holding the link's token can switch the emails off for that listing; nothing else is revealed.
create or replace function public.supplier_email_off(p_token uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.supplier_contact_emails set opted_out_at = coalesce(opted_out_at, now()) where token = p_token;
  return found;
end $$;
revoke all on function public.supplier_email_off(uuid) from public;
grant execute on function public.supplier_email_off(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- "Supplied by": the wholesalers a café says it buys its matcha from
create table if not exists public.cafe_suppliers (
  cafe_id text not null check (cafe_id ~ '^([0-9a-f]{10}|fsq[0-9a-f]{7})$'),
  slug text not null check (slug ~ '^[a-z0-9-]{2,80}$'),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (cafe_id, slug)
);
create index if not exists cafe_suppliers_slug_idx on public.cafe_suppliers (slug);
create or replace function public.cafe_suppliers_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.cafe_suppliers where cafe_id = new.cafe_id) >= 6 then raise exception 'supplier limit reached'; end if;
  return new;
end $$;
drop trigger if exists cafe_suppliers_limit on public.cafe_suppliers;
create trigger cafe_suppliers_limit before insert on public.cafe_suppliers for each row execute function public.cafe_suppliers_limit();
alter table public.cafe_suppliers enable row level security;
revoke all on table public.cafe_suppliers from anon, authenticated;
grant select on table public.cafe_suppliers to anon, authenticated;
grant insert (cafe_id, slug), delete on table public.cafe_suppliers to authenticated;
drop policy if exists "cafe suppliers: public read" on public.cafe_suppliers;
create policy "cafe suppliers: public read" on public.cafe_suppliers for select to anon, authenticated using (true);
drop policy if exists "cafe suppliers: owner add" on public.cafe_suppliers;
create policy "cafe suppliers: owner add" on public.cafe_suppliers for insert to authenticated
  with check (exists (select 1 from public.cafe_owners o where o.cafe_id = cafe_suppliers.cafe_id and o.user_id = auth.uid()));
drop policy if exists "cafe suppliers: owner remove" on public.cafe_suppliers;
create policy "cafe suppliers: owner remove" on public.cafe_suppliers for delete to authenticated
  using (exists (select 1 from public.cafe_owners o where o.cafe_id = cafe_suppliers.cafe_id and o.user_id = auth.uid()));
