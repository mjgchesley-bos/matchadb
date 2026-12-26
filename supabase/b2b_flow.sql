-- MatchaDB (2026-12-07): easier café-wholesaler flow. Run once in the Supabase SQL editor (safe to re-run), after orders.sql.
--  * Anyone can write a quote or sample request. A verified café's goes out at once; otherwise it is HELD with their café claim and
--    goes out the moment the claim is approved (or is dropped if declined). Nothing reaches a wholesaler from an unapproved account.
--  * The person's name and town travel with a request and appear in the new-message email. They live in buyer_cards, which only the
--    member can read: never on the public profile.
--  * Orders get a delivery address and remember an unanswered "reorder".

create table if not exists public.buyer_cards (
  user_id uuid primary key references auth.users (id) on delete cascade,
  contact_name text check (contact_name is null or char_length(contact_name) <= 60),
  place text check (place is null or char_length(place) <= 80),
  updated_at timestamptz not null default now()
);
alter table public.buyer_cards enable row level security;
revoke all on table public.buyer_cards from anon, authenticated;
grant select on table public.buyer_cards to authenticated;
drop policy if exists "buyer cards: read own" on public.buyer_cards;
create policy "buyer cards: read own" on public.buyer_cards for select to authenticated using (user_id = auth.uid());

create table if not exists public.held_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('quote', 'sample', 'message')),
  slugs text[] not null,
  body text not null check (char_length(btrim(body)) between 1 and 900),
  created_at timestamptz not null default now(),
  released_at timestamptz
);
alter table public.held_requests enable row level security;
revoke all on table public.held_requests from anon, authenticated;
grant select on table public.held_requests to authenticated;
drop policy if exists "held requests: read own" on public.held_requests;
create policy "held requests: read own" on public.held_requests for select to authenticated using (user_id = auth.uid());

-- a café that is approved but not on the map yet can still write
alter table public.supplier_requests alter column cafe_id drop not null;

create or replace function public.one_line(p text, n integer) returns text language sql immutable as $$
  select nullif(left(btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), n), '');
$$;

-- "Sam at Blue Door Café (Austin)". Null for personal accounts, so ordinary members are never named in an email.
create or replace function public.buyer_who(p_user uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(public.one_line(c.contact_name, 60) || ' at ', '') || public.one_line(p.business_name, 80) || coalesce(' (' || public.one_line(c.place, 80) || ')', '')
  from public.profiles p left join public.buyer_cards c on c.user_id = p.id
  where p.id = p_user and p.account_type <> 'general' and public.one_line(p.business_name, 80) is not null;
$$;
revoke all on function public.buyer_who(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- the email to a wholesaler with no account, now saying who asked
drop function if exists public.send_supplier_request_notice(text, text, uuid, integer);
create table if not exists public.app_switches (
  name text primary key,
  enabled boolean not null default false,
  note text,
  changed_at timestamptz not null default now()
);
alter table public.app_switches enable row level security;
revoke all on public.app_switches from public, anon, authenticated;
insert into public.app_switches (name, enabled, note) values ('supplier_request_notice_email', false, 'Email to a wholesaler with no account when a cafe sends a request. Off until the owner supplies the email templates.')
  on conflict (name) do nothing;

create or replace function public.send_supplier_request_notice(p_to text, p_slug text, p_token uuid, p_waiting integer, p_who text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  k text; n integer := greatest(coalesce(p_waiting, 1), 1); line text; line_html text; req bigint;
  view_url text := 'https://www.matchadb.com/messages?claim=' || p_slug;
  page_url text := 'https://www.matchadb.com/wholesale/' || p_slug;
  off_url text := 'https://www.matchadb.com/wholesale/email-off?t=' || p_token::text;
  l2 text := 'It was sent through your free wholesale listing on MatchaDB, a matcha database that cafe owners use to find suppliers: ';
  l3 text := 'Sign in to open your inbox and reply to the cafe directly. Signing in with an address at your company confirms the listing is yours.';
begin
  -- off until the owner's email templates exist (public.app_switches, 'supplier_request_notice_email')
  if not coalesce((select enabled from public.app_switches where name = 'supplier_request_notice_email'), false) then return null; end if;
  if p_slug !~ '^[a-z0-9-]{2,80}$' or p_to is null or p_token is null then return null; end if;
  select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'resend_api_key';
  if k is null then return null; end if;
  line := case
    when n = 1 and p_who is not null then p_who || ' sent you a request on MatchaDB.'
    when n = 1 then '1 new request from a cafe awaits your response on MatchaDB.'
    else n || ' new requests from cafes await your response on MatchaDB.' end;
  line_html := replace(replace(replace(replace(line, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'MatchaDB <hello@matchadb.com>',
      'to', jsonb_build_array(p_to),
      'subject', rtrim(line, '.'),
      'text', line || E'\n\n' || l2 || page_url || E'\n\n' || l3 || E'\n\nView request: ' || view_url || E'\n\nStop emails about requests to this listing: ' || off_url,
      'html', '<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2a17">'
        || '<p>' || line_html || '</p>'
        || '<p>' || l2 || '<a href="' || page_url || '" style="color:#3c7a2a">' || page_url || '</a></p>'
        || '<p>' || l3 || '</p>'
        || '<p><a href="' || view_url || '" style="display:inline-block;background:#3c7a2a;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:999px">View request</a></p>'
        || '<p style="font-size:12px;color:#6b7264;margin-top:28px"><a href="' || off_url || '" style="color:#6b7264">Stop emails about requests to this listing</a></p></div>')
  ) into req;
  return req;
end $$;
revoke all on function public.send_supplier_request_notice(text, text, uuid, integer, text) from public, anon, authenticated;

-- supplier_requests.sql's function, changed in two places: an approved café with no map entry may send, and the notice names the sender
create or replace function public.send_supplier_request(p_kind text, p_slugs text[], p_body text) returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); cafe text; b text := btrim(coalesce(p_body, '')); body_full text; s text; o uuid; slugs text[];
  batch uuid := gen_random_uuid(); c public.supplier_contact_emails%rowtype;
  n_inbox integer := 0; n_email integer := 0; n_wait integer := 0; n_closed integer := 0; n_dup integer := 0;
begin
  if me is null then return json_build_object('ok', false, 'error', 'sign_in'); end if;
  if p_kind is null or p_kind not in ('quote', 'sample', 'message') then return json_build_object('ok', false, 'error', 'kind'); end if;
  if not exists (select 1 from public.profiles where id = me and account_type = 'cafe_owner') then return json_build_object('ok', false, 'error', 'cafes_only'); end if;
  select x.cafe_id into cafe from public.cafe_owners x where x.user_id = me order by x.created_at limit 1;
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
                 (select count(*)::integer from public.supplier_requests where slug = s and delivered_at is null), public.buyer_who(me)) is not null then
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

-- ---------------------------------------------------------------- one door for every request
create or replace function public.buyer_request(p_kind text, p_slugs text[], p_body text, p_name text, p_place text,
  p_cafe_id text default null, p_business text default null, p_website text default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); who text := public.one_line(p_name, 60); town text := public.one_line(p_place, 80); biz text := public.one_line(p_business, 80);
  cid text := case when p_cafe_id ~ '^([0-9a-f]{10}|fsq[0-9a-f]{7})$' then p_cafe_id end;
  site text := case when p_website ~ '^https://\S+$' and char_length(p_website) <= 160 then p_website end;
  b text := btrim(coalesce(p_body, '')); slugs text[]; kind_now text;
begin
  if me is null then return json_build_object('ok', false, 'error', 'sign_in'); end if;
  if who is null or char_length(who) < 2 then return json_build_object('ok', false, 'error', 'name'); end if;
  insert into public.buyer_cards (user_id, contact_name, place) values (me, who, town)
    on conflict (user_id) do update set contact_name = excluded.contact_name, place = coalesce(excluded.place, public.buyer_cards.place), updated_at = now();
  select account_type into kind_now from public.profiles where id = me;
  if kind_now = 'cafe_owner' then return public.send_supplier_request(p_kind, p_slugs, p_body); end if;
  if kind_now = 'wholesaler' then return json_build_object('ok', false, 'error', 'cafes_only'); end if;

  if p_kind is null or p_kind not in ('quote', 'sample', 'message') then return json_build_object('ok', false, 'error', 'kind'); end if;
  if char_length(b) < 1 or char_length(b) > 900 then return json_build_object('ok', false, 'error', 'length'); end if;
  select array_agg(distinct x) into slugs from unnest(coalesce(p_slugs, '{}'::text[])) x where x ~ '^[a-z0-9-]{2,80}$';
  if slugs is null or cardinality(slugs) > 20 then return json_build_object('ok', false, 'error', 'slugs'); end if;
  if biz is null or char_length(biz) < 2 then return json_build_object('ok', false, 'error', 'business'); end if;
  if (select count(*) from public.held_requests where user_id = me and released_at is null) >= 3 then return json_build_object('ok', false, 'error', 'rate'); end if;

  -- the café claim a person approves (one pending at a time)
  if not exists (select 1 from public.account_requests where user_id = me and kind = 'cafe_owner' and status = 'pending') then
    insert into public.account_requests (user_id, kind, business, website, cafe_id, note)
      values (me, 'cafe_owner', biz, site, cid, left('Wrote a ' || p_kind || ' request to ' || cardinality(slugs) || ' wholesaler(s); it is held until you approve. From ' || who || coalesce(' in ' || town, '') || '.'
        || case when cid is null then ' The café is NOT on the map yet: please add it.' else '' end, 500));
  end if;
  insert into public.held_requests (user_id, kind, slugs, body) values (me, p_kind, slugs, b);
  return json_build_object('ok', true, 'held', true);
end $$;
revoke all on function public.buyer_request(text, text[], text, text, text, text, text, text) from public, anon;
grant execute on function public.buyer_request(text, text[], text, text, text, text, text, text) to authenticated;

-- approved: send what was waiting, as that member. declined: drop it. Never allowed to stop the decision itself.
create or replace function public.held_requests_decide() returns trigger language plpgsql security definer set search_path = public as $$
declare h record; claims text := current_setting('request.jwt.claims', true); sub text := current_setting('request.jwt.claim.sub', true);
begin
  if new.kind <> 'cafe_owner' or new.status = old.status then return new; end if;
  if new.status = 'declined' then
    delete from public.held_requests where user_id = new.user_id and released_at is null;
  elsif new.status = 'approved' then
    for h in select * from public.held_requests where user_id = new.user_id and released_at is null order by created_at loop
      begin
        perform set_config('request.jwt.claims', json_build_object('sub', new.user_id, 'role', 'authenticated')::text, true);
        perform set_config('request.jwt.claim.sub', new.user_id::text, true);
        if (public.send_supplier_request(h.kind, h.slugs, h.body)->>'ok')::boolean then
          update public.held_requests set released_at = now() where id = h.id;
        end if;
      exception when others then
        raise warning 'held request % not released: %', h.id, sqlerrm;
      end;
      perform set_config('request.jwt.claims', coalesce(claims, ''), true);
      perform set_config('request.jwt.claim.sub', coalesce(sub, ''), true);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists held_requests_decide on public.account_requests;
create trigger held_requests_decide after update of status on public.account_requests for each row execute function public.held_requests_decide();

-- ---------------------------------------------------------------- the new-message email says who, and what they want
create or replace function public.send_message_notice(p_to text, p_unread integer, p_who text, p_what text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  k text; n integer := greatest(coalesce(p_unread, 1), 1); line text; line_html text; more text := ''; req bigint;
  view_url text := 'https://www.matchadb.com/messages';
  off_url text := 'https://www.matchadb.com/messages#settings';
begin
  if p_who is null then return public.send_message_notice(p_to, p_unread); end if;
  select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'resend_api_key';
  if k is null or p_to is null then return null; end if;
  line := p_who || ' ' || p_what || ' on MatchaDB.';
  line_html := replace(replace(replace(replace(line, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
  if n > 1 then more := 'You have ' || n || ' unread messages.'; end if;
  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'MatchaDB <hello@matchadb.com>',
      'to', jsonb_build_array(p_to),
      'subject', rtrim(line, '.'),
      'text', line || E'\n' || more || E'\n\nView message: ' || view_url || E'\n\nTurn off direct message notification emails: ' || off_url,
      'html', '<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2a17">'
        || '<p>' || line_html || '</p>' || case when more <> '' then '<p>' || more || '</p>' else '' end
        || '<p><a href="' || view_url || '" style="display:inline-block;background:#3c7a2a;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:999px">View message</a></p>'
        || '<p style="font-size:12px;color:#6b7264;margin-top:28px"><a href="' || off_url || '" style="color:#6b7264">Turn off direct message notification emails</a></p></div>')
  ) into req;
  return req;
end $$;
revoke all on function public.send_message_notice(text, integer, text, text) from public, anon, authenticated;

create or replace function public.message_what(p_body text) returns text language sql immutable as $$
  select case
    when p_body like 'Quote request%' then 'wants a quote'
    when p_body like 'Sample request%' then 'wants a sample'
    when p_body like 'Reorder of order #%' then 'wants to reorder'
    when p_body like 'Quote #%' then 'sent you a quote'
    when p_body ~ '^Order #[0-9]+ is paid' then 'paid an order'
    when p_body ~ '^Order #[0-9]+ has shipped' then 'shipped your order'
    else 'sent you a message' end;
$$;

create or replace function public.messages_email_alert() returns trigger language plpgsql security definer set search_path = public as $$
declare addr text;
begin
  begin
    if coalesce(current_setting('app.quiet_messages', true), '') = '1' then return new; end if;
    if not exists (select 1 from public.profiles where id = new.recipient_id and email_on_message) then return new; end if;
    if exists (select 1 from public.messages m where m.recipient_id = new.recipient_id and m.sender_id = new.sender_id and m.read_at is null and m.emailed_at > now() - interval '6 hours') then return new; end if;
    if (select count(*) from public.messages m where m.recipient_id = new.recipient_id and m.emailed_at > now() - interval '1 day') >= 12 then return new; end if;
    select email into addr from auth.users where id = new.recipient_id;
    if public.send_message_notice(addr, (select count(*)::integer from public.messages m where m.recipient_id = new.recipient_id and m.read_at is null),
         public.buyer_who(new.sender_id), public.message_what(new.body)) is not null then
      update public.messages set emailed_at = now() where id = new.id;
    end if;
  exception when others then
    raise warning 'message email not sent: %', sqlerrm;
  end;
  return new;
end $$;

-- ---------------------------------------------------------------- orders: delivery address, and reorders not yet answered
alter table public.orders add column if not exists ship_to jsonb;
alter table public.orders add column if not exists reorder_asked_at timestamptz;

create or replace function public.order_set_address(p_id uuid, p_addr jsonb) returns boolean language plpgsql security definer set search_path = public as $$
declare
  a jsonb := jsonb_build_object(
    'name', public.one_line(p_addr->>'name', 80), 'line1', public.one_line(p_addr->>'line1', 120), 'line2', public.one_line(p_addr->>'line2', 120),
    'city', public.one_line(p_addr->>'city', 80), 'state', public.one_line(p_addr->>'state', 60), 'postal', public.one_line(p_addr->>'postal', 20),
    'country', upper(btrim(coalesce(p_addr->>'country', ''))));
begin
  if a->>'name' is null or a->>'line1' is null or a->>'city' is null or a->>'postal' is null or a->>'country' !~ '^[A-Z]{2}$' then return false; end if;
  update public.orders set ship_to = a, updated_at = now() where id = p_id and cafe_user = auth.uid() and status in ('sent', 'failed');
  return found;
end $$;
revoke all on function public.order_set_address(uuid, jsonb) from public, anon;
grant execute on function public.order_set_address(uuid, jsonb) to authenticated;

create or replace function public.orders_mine() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', o.id, 'number', o.number, 'slug', o.slug, 'side', case when o.supplier_user = auth.uid() then 'supplier' else 'cafe' end,
    'other', public.dm_name(case when o.supplier_user = auth.uid() then o.cafe_user else o.supplier_user end),
    'other_handle', public.dm_handle(case when o.supplier_user = auth.uid() then o.cafe_user else o.supplier_user end),
    'items', o.items, 'goods_cents', o.goods_cents, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'fee_cents', case when o.supplier_user = auth.uid() then o.fee_cents end,
    -- the wholesaler sees the address once the order is paid for; the café sees its own
    'ship_to', case when o.cafe_user = auth.uid() or o.status in ('processing', 'paid', 'shipped') then o.ship_to end,
    'reorder_asked_at', o.reorder_asked_at,
    'note', o.note, 'status', o.status, 'tracking', o.tracking, 'created_at', o.created_at, 'paid_at', o.paid_at) order by o.created_at desc), '[]'::json)
  from public.orders o where auth.uid() is not null and auth.uid() in (o.cafe_user, o.supplier_user);
$$;
revoke all on function public.orders_mine() from public, anon;
grant execute on function public.orders_mine() to authenticated;

create or replace function public.order_reorder(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; lines text;
begin
  select * into o from public.orders where id = p_id and cafe_user = auth.uid() and status in ('paid', 'shipped');
  if not found or o.supplier_user is null then return false; end if;
  if exists (select 1 from public.dm_blocks where (blocker_id = o.supplier_user and blocked_id = auth.uid()) or (blocker_id = auth.uid() and blocked_id = o.supplier_user)) then return false; end if;
  if o.reorder_asked_at > now() - interval '1 day' then return true; end if;
  update public.orders set reorder_asked_at = now() where id = p_id;
  select string_agg((x->>'qty') || ' x ' || (x->>'name'), E'\n') into lines from jsonb_array_elements(o.items) x;
  insert into public.messages (sender_id, recipient_id, body)
    values (auth.uid(), o.supplier_user, left('Reorder of order #' || o.number || E'\n\n' || lines, 900) || E'\n\nhttps://www.matchadb.com/orders?id=' || o.id);
  return true;
end $$;
revoke all on function public.order_reorder(uuid) from public, anon;
grant execute on function public.order_reorder(uuid) to authenticated;

-- a new quote to that café answers its reorder
create or replace function public.orders_answer_reorder() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.orders set reorder_asked_at = null where supplier_user = new.supplier_user and cafe_user = new.cafe_user and id <> new.id and reorder_asked_at is not null;
  return new;
end $$;
drop trigger if exists orders_answer_reorder on public.orders;
create trigger orders_answer_reorder after insert on public.orders for each row execute function public.orders_answer_reorder();

-- orders.sql's function, now also handing the server the delivery address
create or replace function public.pay_checkout_info(p_secret text, p_order uuid, p_user uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype; p public.supplier_payments%rowtype; first_paid timestamptz; fee integer := 0;
begin
  if not public.pay_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order and cafe_user = p_user and status in ('sent', 'failed');
  if not found then return null; end if;
  select * into p from public.supplier_payments where slug = o.slug and charges_enabled;
  if not found then return null; end if;
  select min(paid_at) into first_paid from public.orders where cafe_user = o.cafe_user and slug = o.slug and paid_at is not null and status in ('paid', 'shipped');
  if (p.fee_free_until is null or current_date > p.fee_free_until) and (first_paid is null or now() < first_paid + interval '12 months') then
    fee := round(o.goods_cents * 0.10);
  end if;
  return json_build_object('number', o.number, 'items', o.items, 'shipping_cents', o.shipping_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'fee_cents', fee, 'stripe_account', p.stripe_account, 'livemode', p.livemode, 'ship_to', o.ship_to,
    'open_sessions', (select coalesce(json_agg(s.session_id), '[]'::json) from public.order_sessions s where s.order_id = o.id and s.created_at > now() - interval '1 day'));
end $$;

select 'b2b_flow.sql done' as result;
