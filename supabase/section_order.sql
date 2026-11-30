-- Business owners choose the order of the cards on their own page (2026-11-30). Null means the standard order.
-- Run once in the Supabase SQL editor (safe to re-run). Needs cafe_pages.sql and supplier_pages.sql. The existing owner-only policies apply.
alter table public.cafe_pages add column if not exists section_order text[];
alter table public.cafe_pages drop constraint if exists cafe_pages_section_order_check;
alter table public.cafe_pages add constraint cafe_pages_section_order_check check (
  section_order is null or (coalesce(array_length(section_order, 1), 0) <= 12 and section_order <@ array['photos', 'menu', 'shop', 'reviews', 'web', 'about']::text[]));

alter table public.supplier_pages add column if not exists section_order text[];
alter table public.supplier_pages drop constraint if exists supplier_pages_section_order_check;
alter table public.supplier_pages add constraint supplier_pages_section_order_check check (
  section_order is null or (coalesce(array_length(section_order, 1), 0) <= 12
    and section_order <@ array['about', 'terms', 'products', 'photos', 'files', 'contact', 'offer', 'catalog', 'details']::text[]));

notify pgrst, 'reload schema';
