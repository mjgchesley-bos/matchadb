-- MatchaDB café events: a café's verified owner creates events in the dashboard; each shows as a card at the top of that café's page
-- (above "The matcha") until it is over. Nothing is shown unless the owner makes it. Business content goes live at once, with no approval step;
-- staff can remove an event afterwards. Run once in the Supabase SQL editor (idempotent). Needs cafe_pages.sql (cafe_owners) and admin_activity.sql (is_staff).

create table if not exists public.cafe_events (
  id uuid primary key default gen_random_uuid(),
  cafe_id text not null check (cafe_id ~ '^([0-9a-f]{10}|fsq[0-9a-f]{7})$'),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  starts_on date not null,
  ends_on date check (ends_on is null or ends_on >= starts_on),
  time_text text check (time_text is null or char_length(time_text) <= 80),        -- as the owner writes it: "6 to 9 pm", "every Saturday 10:00"
  place text check (place is null or char_length(place) <= 160),                    -- only when it is not at the café itself
  description text check (description is null or char_length(description) <= 1500),
  price_text text check (price_text is null or char_length(price_text) <= 80),
  url text check (url is null or (url ~ '^https://\S+$' and char_length(url) <= 300)),
  source_url text check (source_url is null or (source_url ~ '^https://\S+$' and char_length(source_url) <= 300)),   -- the page or file the details were read from
  media jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array' and jsonb_array_length(media) <= 8),    -- [{path, kind: image|video|pdf, caption}]
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists cafe_events_cafe_idx on public.cafe_events (cafe_id, starts_on);

-- Every media path must sit in the café's own folder; at most 20 events per café.
create or replace function public.cafe_events_clean() returns trigger language plpgsql security definer set search_path = public as $$
declare m jsonb;
begin
  for m in select * from jsonb_array_elements(new.media) loop
    if coalesce(m ->> 'kind', '') not in ('image', 'video', 'pdf') or coalesce(m ->> 'path', '') not like new.cafe_id || '/%' or char_length(m ->> 'path') > 200 then
      raise exception 'bad media';
    end if;
  end loop;
  if tg_op = 'INSERT' and (select count(*) from public.cafe_events where cafe_id = new.cafe_id) >= 20 then raise exception 'event limit reached'; end if;
  return new;
end $$;
drop trigger if exists cafe_events_clean on public.cafe_events;
create trigger cafe_events_clean before insert or update on public.cafe_events for each row execute function public.cafe_events_clean();

alter table public.cafe_events enable row level security;
revoke all on table public.cafe_events from anon, authenticated;
grant select on table public.cafe_events to anon, authenticated;
grant insert, update, delete on table public.cafe_events to authenticated;

drop policy if exists "cafe_events: public read" on public.cafe_events;
create policy "cafe_events: public read" on public.cafe_events for select to anon, authenticated using (true);
drop policy if exists "cafe_events: owner add" on public.cafe_events;
create policy "cafe_events: owner add" on public.cafe_events for insert to authenticated
  with check (exists (select 1 from public.cafe_owners o where o.cafe_id = cafe_events.cafe_id and o.user_id = auth.uid()));
drop policy if exists "cafe_events: owner edit" on public.cafe_events;
create policy "cafe_events: owner edit" on public.cafe_events for update to authenticated
  using (exists (select 1 from public.cafe_owners o where o.cafe_id = cafe_events.cafe_id and o.user_id = auth.uid()))
  with check (exists (select 1 from public.cafe_owners o where o.cafe_id = cafe_events.cafe_id and o.user_id = auth.uid()));
drop policy if exists "cafe_events: owner or staff remove" on public.cafe_events;
create policy "cafe_events: owner or staff remove" on public.cafe_events for delete to authenticated
  using (public.is_staff() or exists (select 1 from public.cafe_owners o where o.cafe_id = cafe_events.cafe_id and o.user_id = auth.uid()));

-- Pictures, short videos and flyers: a public bucket, one folder per café (the folder name is the café id), writable only by that café's owner.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cafe-event-media', 'cafe-event-media', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = 52428800, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4', 'video/webm', 'video/quicktime'];
drop policy if exists "cafe event media: owner add" on storage.objects;
create policy "cafe event media: owner add" on storage.objects for insert to authenticated
  with check (bucket_id = 'cafe-event-media' and exists (select 1 from public.cafe_owners o where o.cafe_id = (storage.foldername(name))[1] and o.user_id = auth.uid()));
drop policy if exists "cafe event media: owner or staff remove" on storage.objects;
create policy "cafe event media: owner or staff remove" on storage.objects for delete to authenticated
  using (bucket_id = 'cafe-event-media' and (public.is_staff() or exists (select 1 from public.cafe_owners o where o.cafe_id = (storage.foldername(name))[1] and o.user_id = auth.uid())));
