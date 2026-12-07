-- MatchaDB (2026-12-07): "help us verify you are the owner", and an email to the site owner when a claim waits for a decision.
-- Run once in the Supabase SQL editor (safe to re-run), after b2b_flow.sql.
--  * A person whose claim is not approved automatically can add links, a few words and up to 3 photos. Only they and staff can see them.
--  * Staff get an email for every claim (or held café request) that needs a person. Claims the database approves by itself send nothing.

alter table public.account_requests add column if not exists proof text check (proof is null or char_length(proof) <= 1000);
alter table public.account_requests add column if not exists proof_files text[];
alter table public.account_requests add column if not exists proof_at timestamptz;

-- private: these can be photos of licences or receipts
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('claim-proofs', 'claim-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "claim proofs: upload own" on storage.objects;
create policy "claim proofs: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'claim-proofs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "claim proofs: read own or staff" on storage.objects;
create policy "claim proofs: read own or staff" on storage.objects for select to authenticated
  using (bucket_id = 'claim-proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));
drop policy if exists "claim proofs: remove own or staff" on storage.objects;
create policy "claim proofs: remove own or staff" on storage.objects for delete to authenticated
  using (bucket_id = 'claim-proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));

-- ---------------------------------------------------------------- the email to staff
create table if not exists public.staff_notices (id bigint generated always as identity primary key, sent_at timestamptz not null default now());
alter table public.staff_notices enable row level security;
revoke all on table public.staff_notices from anon, authenticated;

-- Internal only: never callable from the browser. At most 40 a day, so a flood of sign-ups cannot flood the inbox.
create or replace function public.notify_staff(p_subject text, p_line text) returns integer
language plpgsql security definer set search_path = public as $$
declare
  k text; addr text; n integer := 0; req bigint;
  url text := 'https://www.matchadb.com/admin';
  s text := left(regexp_replace(coalesce(p_subject, ''), '[[:cntrl:]]+', ' ', 'g'), 150);
  l text := left(coalesce(p_line, ''), 600);
  l_html text;
begin
  select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'resend_api_key';
  if k is null then return 0; end if;
  if (select count(*) from public.staff_notices where sent_at > now() - interval '1 day') >= 40 then return 0; end if;
  l_html := replace(replace(replace(replace(l, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
  for addr in select u.email from public.staff st join auth.users u on u.id = st.user_id where u.email is not null loop
    select net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'from', 'MatchaDB <hello@matchadb.com>',
        'to', jsonb_build_array(addr),
        'subject', s,
        'text', l || E'\n\nReview it: ' || url,
        'html', '<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2a17"><p>' || l_html || '</p>'
          || '<p><a href="' || url || '" style="display:inline-block;background:#3c7a2a;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:999px">Review it</a></p></div>')
    ) into req;
    n := n + 1;
  end loop;
  if n > 0 then insert into public.staff_notices default values; end if;
  return n;
end $$;
revoke all on function public.notify_staff(text, text) from public, anon, authenticated;

-- The same test auto_approve_my_request() applies (claim_auto_approve.sql): will the database approve this one by itself? Keep the two in step.
create or replace function public.claim_will_auto_approve(p_user uuid, p_kind text, p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_key is not null
    and not (p_kind = 'cafe_owner' and exists (select 1 from public.cafe_owners o where o.cafe_id = p_key))
    and not (p_kind = 'wholesaler' and exists (select 1 from public.supplier_owners o where o.slug = p_key))
    and exists (
      select 1 from auth.users u join public.business_contacts c on c.kind = p_kind and c.key = p_key
       where u.id = p_user and u.email_confirmed_at is not null and u.raw_app_meta_data ->> 'provider' = 'google'
         and ((c.type = 'email' and c.value = encode(sha256(convert_to(lower(btrim(u.email)), 'UTF8')), 'hex'))
           or (c.type = 'domain' and c.value = split_part(lower(btrim(u.email)), '@', 2)
               and c.value !~ '^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|mac|aol|proton|protonmail|gmx|mail|naver|daum|hanmail|qq|163|126|yandex|web|zoho)\.')));
$$;
revoke all on function public.claim_will_auto_approve(uuid, text, text) from public, anon, authenticated;

-- Runs when the transaction ends, so a request held with the claim is already there to be mentioned.
create or replace function public.account_requests_staff_email() returns trigger language plpgsql security definer set search_path = public as $$
declare what text; held integer;
begin
  begin
    if new.status <> 'pending' then return null; end if;
    if public.claim_will_auto_approve(new.user_id, new.kind, case when new.kind = 'cafe_owner' then new.cafe_id else new.supplier_slug end) then return null; end if;
    select count(*) into held from public.held_requests where user_id = new.user_id and released_at is null;
    what := case when new.kind = 'cafe_owner' then 'Cafe claim' else 'Wholesaler claim' end;
    perform public.notify_staff(
      what || ' waiting: ' || new.business,
      what || ' for ' || new.business || ' is waiting for your decision.'
        || case when held > 0 and new.kind = 'cafe_owner' then ' A request to wholesalers is held until you approve it.' else '' end
        || case when new.kind = 'cafe_owner' and new.cafe_id is null then ' No cafe on the map is linked yet.' else '' end);
  exception when others then
    raise warning 'staff email not sent: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists account_requests_staff_email on public.account_requests;
create constraint trigger account_requests_staff_email after insert on public.account_requests
  deferrable initially deferred for each row execute function public.account_requests_staff_email();

-- ---------------------------------------------------------------- the proof a person adds to their own pending claim
create or replace function public.claim_add_proof(p_kind text, p_note text, p_files text[]) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); r public.account_requests%rowtype;
  words text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
  files text[];
begin
  if me is null then return false; end if;
  select * into r from public.account_requests where user_id = me and kind = p_kind and status = 'pending' for update;
  if not found then return false; end if;
  -- only files in the person's own folder
  select array_agg(f) into files from (
    select f from unnest(coalesce(p_files, '{}'::text[])) f where f ~ ('^' || me::text || '/[A-Za-z0-9._-]{1,80}$') limit 3) x;
  if words is null and files is null then return false; end if;
  update public.account_requests set proof = words, proof_files = files, proof_at = now() where id = r.id;
  if r.proof_at is null then
    begin
      perform public.notify_staff('Proof added: ' || r.business, 'The person claiming ' || r.business || ' added information to help you verify them.');
    exception when others then
      raise warning 'staff email not sent: %', sqlerrm;
    end;
  end if;
  return true;
end $$;
revoke all on function public.claim_add_proof(text, text, text[]) from public, anon;
grant execute on function public.claim_add_proof(text, text, text[]) to authenticated;

-- ---------------------------------------------------------------- the staff queue shows the proof
create or replace function public.admin_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'created_at', r.created_at, 'kind', r.kind, 'business', r.business, 'website', r.website, 'cafe_id', r.cafe_id, 'supplier_slug', r.supplier_slug, 'note', r.note,
        'proof', r.proof, 'proof_files', r.proof_files,
        'user_id', r.user_id, 'member', p.display_name, 'member_since', p.created_at,
        'email', u.email, 'provider', u.raw_app_meta_data ->> 'provider', 'full_name', u.raw_user_meta_data ->> 'full_name',
        'ratings', (select count(*) from public.ratings x where x.user_id = r.user_id) + (select count(*) from public.cafe_ratings y where y.user_id = r.user_id),
        'comments', (select count(*) from public.comments c where c.user_id = r.user_id),
        'cafe_has_owner', case when r.cafe_id is null then false else exists (select 1 from public.cafe_owners o where o.cafe_id = r.cafe_id) end
      ) order by r.created_at)
      from public.account_requests r join public.profiles p on p.id = r.user_id left join auth.users u on u.id = r.user_id
      where r.status = 'pending'), '[]'::jsonb),
    'done', coalesce((
      select jsonb_agg(q.x order by q.sort_at desc) from (
        select jsonb_build_object('id', r.id, 'decided_at', coalesce(r.decided_at, r.created_at), 'kind', r.kind, 'business', r.business, 'status', r.status, 'member', p.display_name,
          'auto_reason', r.auto_reason,
          'cafe_id', coalesce(r.cafe_id, (select o.cafe_id from public.cafe_owners o where o.user_id = r.user_id limit 1))) as x, coalesce(r.decided_at, r.created_at) as sort_at
        from public.account_requests r join public.profiles p on p.id = r.user_id
        where r.status <> 'pending' and coalesce(r.decided_at, r.created_at) > now() - interval '30 days'
        order by coalesce(r.decided_at, r.created_at) desc limit 30) q), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'created_at', c.created_at, 'member', p.display_name, 'target_type', c.target_type, 'target_key', c.target_key, 'body', c.body, 'photos', c.photos) order by c.created_at)
      from public.comments c join public.profiles p on p.id = c.user_id where c.status = 'pending'), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at, 'member', p.display_name, 'product_id', r.product_id, 'body', r.body) order by r.created_at)
      from public.reviews r join public.profiles p on p.id = r.user_id where r.status = 'pending'), '[]'::jsonb),
    'removals', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at, 'cafe_id', r.cafe_id, 'cafe_name', r.cafe_name, 'note', r.note, 'member', p.display_name,
        'reports', (select count(*) from public.cafe_removal_reports z where z.cafe_id = r.cafe_id and z.status = 'pending')) order by r.created_at)
      from public.cafe_removal_reports r left join public.profiles p on p.id = r.user_id where r.status = 'pending'), '[]'::jsonb),
    'events', (select count(*) from public.event_submissions where status = 'pending'),
    'event_photos', (select count(*) from public.event_photos where status = 'pending')
  );
end;
$$;
revoke all on function public.admin_queue() from public, anon;
grant execute on function public.admin_queue() to authenticated;
