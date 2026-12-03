-- Hosted projects no longer grant table privileges to anon/authenticated by
-- default (the local stack still does), so every grant the app relies on is
-- stated here. RLS policies still decide which rows are visible.
grant usage on schema public to anon, authenticated;

grant select on public.profiles, public.albums, public.lists, public.list_items to anon, authenticated;
grant select on public.invites to authenticated;  -- RLS: owner's own row only
revoke all on public.invites from anon;           -- codes are only readable via invite_preview()

grant select on public.album_ranking, public.affinity_edges, public.referral_edges to anon, authenticated;
revoke truncate, trigger, references on public.album_ranking, public.affinity_edges, public.referral_edges from anon, authenticated;

-- The save-list edge function writes through the service role.
grant select, insert, update on public.albums to service_role;
grant select, insert, update, delete on public.lists, public.list_items to service_role;
grant select on public.profiles to service_role;
