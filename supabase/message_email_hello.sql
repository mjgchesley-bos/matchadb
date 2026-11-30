-- MatchaDB (2026-11-30): the new-message email, as worded by the site owner, from hello@matchadb.com. Replaces the email trigger of
-- business_messages.sql. Run once in the Supabase SQL editor (safe to re-run). The Resend key stays in Vault under resend_api_key.

-- One notice. Internal: never callable from the browser, or anyone could send mail from the site's address.
create or replace function public.send_message_notice(p_to text, p_unread integer) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  k text; n integer := greatest(coalesce(p_unread, 1), 1); line text; req bigint;
  view_url text := 'https://www.matchadb.com/messages';               -- asks the reader to log in if they aren't
  off_url text := 'https://www.matchadb.com/messages#settings';
begin
  select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'resend_api_key';
  if k is null or p_to is null then return null; end if;
  line := case when n = 1 then '1 new message awaits your response on MatchaDB.' else n || ' new messages await your response on MatchaDB.' end;
  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'MatchaDB <hello@matchadb.com>',
      'to', jsonb_build_array(p_to),
      'subject', rtrim(line, '.'),
      'text', line || E'\n\nView message: ' || view_url || E'\n\nTurn off direct message notification emails: ' || off_url,
      'html', '<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2a17">'
        || '<p>' || line || '</p>'
        || '<p><a href="' || view_url || '" style="display:inline-block;background:#3c7a2a;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:999px">View message</a></p>'
        || '<p style="font-size:12px;color:#6b7264;margin-top:28px"><a href="' || off_url || '" style="color:#6b7264">Turn off direct message notification emails</a></p></div>')
  ) into req;
  return req;
end $$;
revoke all on function public.send_message_notice(text, integer) from public, anon, authenticated;

-- One email per conversation until it is read (or 6 hours pass), at most 12 a day per member. The message text is never put in the email.
-- Any failure is swallowed: sending a message must never depend on email.
create or replace function public.messages_email_alert() returns trigger language plpgsql security definer set search_path = public as $$
declare addr text;
begin
  begin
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
