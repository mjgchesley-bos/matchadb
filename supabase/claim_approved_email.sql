-- MatchaDB (2026-12-01): the email a café owner gets when their ownership request is approved, as worded by the site owner, from
-- hello@matchadb.com. Run once in the Supabase SQL editor (safe to re-run). The Resend key stays in Vault under resend_api_key.

alter table public.account_requests add column if not exists approval_emailed_at timestamptz;

-- One approval email. Internal: never callable from the browser, or anyone could send mail from the site's address.
create or replace function public.send_claim_approved(p_to text, p_cafe text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  k text; req bigint;
  cafe text := coalesce(nullif(btrim(p_cafe), ''), 'your café');
  cafe_html text;
  login_url text := 'https://www.matchadb.com/business';               -- asks the reader to log in if they aren't
  hi text := 'Hello! ' || U&'\+01F44B';                                   -- waving hand
  l1b text := ' has been reviewed by our team and approved. Thank you for claiming your business! ' || U&'\+01F64F';      -- folded hands
  l2 text := 'Your user account with this email address has now been converted to a business account. Please login below to customize your profile.';
  l3 text := 'Thank you for being a part of our community.';
begin
  select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'resend_api_key';
  if k is null or p_to is null then return null; end if;
  cafe_html := replace(replace(replace(cafe, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'MatchaDB <hello@matchadb.com>',
      'to', jsonb_build_array(p_to),
      'subject', 'Ownership verification request approved',
      'text', hi || E'

Your ownership verification request for ' || cafe || l1b || E'

' || l2 || E'

' || l3 || E'

Log in to your business profile: ' || login_url,
      'html', '<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2a17">'
        || '<p>' || hi || '</p>'
        || '<p>Your ownership verification request for <strong>' || cafe_html || '</strong>' || l1b || '</p>'
        || '<p>' || l2 || '</p>'
        || '<p>' || l3 || '</p>'
        || '<p><a href="' || login_url || '" style="display:inline-block;background:#3c7a2a;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:999px">Log in to your business profile</a></p></div>')
  ) into req;
  return req;
end $$;
revoke all on function public.send_claim_approved(text, text) from public, anon, authenticated;
grant execute on function public.send_claim_approved(text, text) to service_role;      -- for a test send by the site owner's tooling only

-- Sent once, when a café-owner request becomes approved (by staff or by the automatic check). Any failure is swallowed:
-- approving a request must never depend on email.
create or replace function public.account_requests_approved_email() returns trigger language plpgsql security definer set search_path = public as $$
declare addr text;
begin
  begin
    if new.kind = 'cafe_owner' and new.status = 'approved' and new.approval_emailed_at is null
       and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
      select email into addr from auth.users where id = new.user_id;
      if public.send_claim_approved(addr, new.business) is not null then
        update public.account_requests set approval_emailed_at = now() where id = new.id;
      end if;
    end if;
  exception when others then
    raise warning 'approval email not sent: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists account_requests_approved_email on public.account_requests;
create trigger account_requests_approved_email after insert or update of status on public.account_requests
  for each row execute function public.account_requests_approved_email();
