-- Proof that a business ticked "I agree" to the order terms (/terms#orders) before connecting Stripe or paying.
-- Rows are only ever added. No foreign key on purpose: the record outlives a closed account.
create table if not exists public.terms_acceptances (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  version text not null check (char_length(version) between 4 and 40),
  context text not null check (char_length(context) between 3 and 120),
  accepted_at timestamptz not null default now()
);
alter table public.terms_acceptances enable row level security;
revoke all on public.terms_acceptances from anon, authenticated;

create or replace function public.terms_accept(p_version text, p_context text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  insert into public.terms_acceptances (user_id, version, context) values (auth.uid(), p_version, p_context);
  return true;
end $$;
revoke all on function public.terms_accept(text, text) from public, anon;
grant execute on function public.terms_accept(text, text) to authenticated;

select 'terms_acceptances.sql done' as result;
