-- Removes every demo member added by make_demo_sql.py, with their profiles,
-- invites and lists (all cascade from auth.users). Real members are untouched.
-- Demo albums stay: they're real Apple Music albums, harmless when unlisted.
-- Run: supabase db query --remote --yes -f scripts/demo/remove_demo.sql
begin;
delete from auth.users where email like '%@demo.wrapped-together.invalid';
-- Hand-added demo albums no one lists any more.
delete from public.albums a
where a.source = 'custom' and a.created_by is null
  and not exists (select 1 from public.list_items li where li.album_id = a.id);
commit;
