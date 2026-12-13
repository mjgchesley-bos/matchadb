-- Certificate pictures (or PDFs) a wholesaler uploads; they show at the top of its /wholesale/<slug> page (2026-12-13).
-- Run once in the Supabase SQL editor (safe to re-run). Needs supplier_pages.sql: its policies already limit writes to the supplier's owner.

alter table public.supplier_pages add column if not exists certificates jsonb not null default '[]'::jsonb;

create or replace function public.supplier_certificates_check() returns trigger language plpgsql as $$
declare c jsonb;
begin
  if jsonb_typeof(new.certificates) <> 'array' or jsonb_array_length(new.certificates) > 8 then raise exception 'up to 8 certificates'; end if;
  for c in select value from jsonb_array_elements(new.certificates) loop
    if jsonb_typeof(c) <> 'object'
      or coalesce(c->>'path', '') !~ ('^' || new.slug || '/[A-Za-z0-9-]+[.](jpg|pdf)$')
      or char_length(c->>'path') > 200
      or char_length(coalesce(c->>'name', '')) not between 1 and 60
    then raise exception 'bad certificate'; end if;
  end loop;
  return new;
end $$;
drop trigger if exists supplier_certificates_check on public.supplier_pages;
create trigger supplier_certificates_check before insert or update on public.supplier_pages for each row execute function public.supplier_certificates_check();

select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = 'supplier_pages' and column_name = 'certificates';
