-- MatchaDB (2026-12-26): structured sample terms on a wholesaler's page, so a café sees "Free sample", "Paid sample, 30 g, $12" or
-- "No samples" before it asks. The text in supplier_pages.samples is written from these fields when the owner saves (and carries the note).
-- Run once in the Supabase SQL editor (safe to re-run). Payment details are NOT stored here: a paid sample is quoted in the conversation,
-- through Stripe if the wholesaler connected it, or with the wholesaler's own payment instructions typed on that quote (orders_samples_routes.sql).
alter table public.supplier_pages add column if not exists sample_policy text check (sample_policy is null or sample_policy in ('free', 'paid', 'none'));
alter table public.supplier_pages add column if not exists sample_size text check (sample_size is null or char_length(sample_size) <= 60);
alter table public.supplier_pages add column if not exists sample_price_cents integer check (sample_price_cents is null or sample_price_cents between 50 and 10000);
alter table public.supplier_pages add column if not exists sample_note text check (sample_note is null or char_length(sample_note) <= 200);
select 'supplier_sample_terms.sql done' as result;
