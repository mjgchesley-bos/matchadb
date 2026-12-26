-- MatchaDB: turn OFF the automatic notice email to wholesalers with no account (owner, 2026-12-26: emails wait for the owner's templates).
-- Requests are still saved; the "Wholesalers to contact" list in /admin shows who to contact by hand. Run once in the Supabase SQL editor (safe to re-run).
-- To switch it back on later:  update public.app_switches set enabled = true, changed_at = now() where name = 'supplier_request_notice_email';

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
