-- MatchaDB: short videos next to pictures. Run once in the Supabase SQL editor (idempotent). No table changes: a video is a file whose name ends in .mp4, .webm or .mov
-- and shows in the same galleries as pictures.
--   cafe-media      café and wholesale galleries (owners): up to 50 MB a file (pictures and PDFs are still capped smaller by the page itself)
--   comment-photos  member reviews and comments: one video per post, up to 25 MB; a post with a picture or video still waits for staff approval
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cafe-media', 'cafe-media', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set file_size_limit = 52428800, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4', 'video/webm', 'video/quicktime'];
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comment-photos', 'comment-photos', true, 26214400, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set file_size_limit = 26214400, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'];
