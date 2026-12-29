-- MatchaDB (2026-12-28): a café whose claim is declined is told, instead of its held requests vanishing silently.
-- b2b_flow.sql holds a quote/sample request until the café claim is approved, and drops it if the claim is declined. Now, when it is
-- dropped, the person who declined (a staff member) leaves a message in the café's MatchaDB inbox saying so and how to put it right.
-- No email is sent (app.quiet_messages), so nothing new reaches anyone's mailbox; they see it when they next open Messages.
-- Run once in the Supabase SQL editor (safe to re-run). Needs b2b_flow.sql.

create or replace function public.held_requests_decide() returns trigger language plpgsql security definer set search_path = public as $$
declare h record; claims text := current_setting('request.jwt.claims', true); sub text := current_setting('request.jwt.claim.sub', true);
        who uuid := auth.uid(); n integer;
begin
  if new.kind <> 'cafe_owner' or new.status = old.status then return new; end if;
  if new.status = 'declined' then
    -- one location declined while others are still waiting or already approved: the held requests stay
    if exists (select 1 from public.account_requests x where x.user_id = new.user_id and x.kind = 'cafe_owner' and x.id <> new.id and x.status = 'pending')
       or exists (select 1 from public.cafe_owners o where o.user_id = new.user_id) then return new; end if;
    select count(*) into n from public.held_requests where user_id = new.user_id and released_at is null;
    delete from public.held_requests where user_id = new.user_id and released_at is null;
    if n > 0 and who is not null and who <> new.user_id then
      begin
        perform set_config('app.quiet_messages', '1', true);
        insert into public.messages (sender_id, recipient_id, body) values (who, new.user_id,
          left('Your ' || case when n = 1 then 'request' else n || ' requests' end || ' to wholesalers ' || case when n = 1 then 'was' else 'were' end
            || ' not sent, because we could not confirm your claim as ' || new.business || E'.\n\nIf that is a mistake, reply here with how we can confirm it (your café''s own website or email address, for example) and we will look again.', 900));
        perform set_config('app.quiet_messages', '', true);
      exception when others then
        raise warning 'declined-claim message not sent: %', sqlerrm;
      end;
    end if;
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

select 'claim_declined_notice.sql done' as result;
