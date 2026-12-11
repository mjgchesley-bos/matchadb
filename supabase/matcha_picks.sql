-- "Our matcha" (2026-12-10): the café owner picks brands or products from the product database for their page. Safe to re-run; the existing
-- owner-only policies on cafe_pages apply.
alter table public.cafe_pages add column if not exists matcha_picks jsonb
  check (matcha_picks is null or (jsonb_typeof(matcha_picks) = 'array' and jsonb_array_length(matcha_picks) <= 3 and char_length(matcha_picks::text) <= 1200));
notify pgrst, 'reload schema';
