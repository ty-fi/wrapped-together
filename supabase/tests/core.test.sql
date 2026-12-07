-- pgTAP tests for the core schema. Run: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(98);

-- Start from empty tables (the local seed is present); all of this rolls back.
truncate public.invite_emails, public.list_save_log, public.list_items, public.lists, public.invites, public.albums, public.app_settings, public.profiles cascade;
delete from auth.users;

-- Fixture users
insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-0000-0000-000000000001', 'owner@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000002', 'b@example.com',     'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000003', 'c@example.com',     'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000004', 'd@example.com',     'authenticated', 'authenticated');
insert into public.app_settings (key, value) values ('root_email', 'Owner@Example.com');

create function pg_temp.login(p_id uuid, p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'email', p_email, 'role', 'authenticated')::text, true);
$$;

-- Root claim -----------------------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000002', 'b@example.com');
select throws_ok($$ select public.claim_root('bee') $$, '42501', 'not the owner', 'non-owner cannot claim root');

select pg_temp.login('00000000-0000-0000-0000-000000000001', 'owner@example.com');
select lives_ok($$ select public.claim_root('owner') $$, 'owner claims root');
select throws_ok($$ select public.claim_root('owner2') $$, '23505', null, 'root only once');

select is((select count(*)::int from public.invites), 1, 'owner can read own invite');

-- Invites --------------------------------------------------------------------
reset role;
create temp table codes as select owner_id, code from public.invites;
grant select on codes to authenticated, anon;
set local role authenticated;

select pg_temp.login('00000000-0000-0000-0000-000000000002', 'b@example.com');
select is((select count(*)::int from public.invites), 0, 'others cannot read invite codes');
select throws_ok($$ select public.claim_profile('bee', 'ZZZZZZZZ') $$, 'P0002', 'invalid invite code', 'bad code rejected');
select throws_ok(
  $$ select public.claim_profile('Bad Handle!', (select code from codes)) $$,
  '23514', null, 'handle format enforced');
select lives_ok(
  $$ select public.claim_profile('bee', lower((select code from codes where owner_id = '00000000-0000-0000-0000-000000000001'))) $$,
  'claim with a valid code (case-insensitive)');
select throws_ok(
  $$ select public.claim_profile('bee2', (select code from codes)) $$,
  '23505', 'profile already exists', 'cannot claim twice');
select is(
  (select referred_by from public.profiles where handle = 'bee'),
  '00000000-0000-0000-0000-000000000001'::uuid, 'referred_by set to the code owner');

-- Direct writes denied -------------------------------------------------------
select throws_ok($$ insert into public.albums (id, title, artist, artwork_base) values (1, 'x', 'y', 'z') $$,
  '42501', null, 'authenticated cannot insert albums');
select throws_ok($$ update public.profiles set is_admin = true $$, '42501', null, 'cannot update profiles');
select throws_ok($$ select public.replace_list('00000000-0000-0000-0000-000000000002', 2026::smallint, array[1,2,3]::bigint[]) $$,
  '42501', null, 'replace_list not callable by users');

set local role anon;
select is((select count(*)::int from public.profiles), 2, 'anon can read profiles');
select throws_ok($$ select public.claim_profile('anon', 'X') $$, '42501', null, 'anon cannot claim');

-- Lists and rankings (as service role) ----------------------------------------
reset role;
insert into public.albums (id, title, artist, artwork_base)
select g, 'Album ' || g, 'Artist ' || g, 'https://example.com/{w}x{h}bb.jpg' from generate_series(1, 20) g;

set local role service_role;
select throws_ok(
  $$ select public.replace_list('00000000-0000-0000-0000-000000000001', 2026::smallint, array[1,1,2,3,4,5,6,7,8,9]::bigint[]) $$,
  '22023', 'need 5 to 10 distinct entries', 'duplicates rejected');
select lives_ok(
  $$ select public.replace_list('00000000-0000-0000-0000-000000000001', 2026::smallint, array[1,2,3,4,5,6,7,8,9,10]::bigint[]) $$,
  'owner list saved');
select lives_ok(
  $$ select public.replace_list('00000000-0000-0000-0000-000000000002', 2026::smallint, array[2,1,11,12,13,14,15,16,17,3]::bigint[]) $$,
  'bee list saved');

reset role;
set local role anon;
-- Album 1: owner #1 (10 pts) + bee #2 (9 pts) = 19. Album 2: owner #2 (9) + bee #1 (10) = 19.
select is((select points from public.album_ranking where year = 2026 and album_id = 1), 19, 'Borda points');
select is((select mentions from public.album_ranking where year = 2026 and album_id = 3), 2, 'mention count');
-- Shared: 1 (10*9), 2 (9*10), 3 (8*1) = 188 / 100 = 1.88
select is(
  (select score from public.affinity_edges where year = 2026),
  1.88::numeric, 'affinity score');
select is(
  (select handle from public.invite_preview((select code from codes where owner_id = '00000000-0000-0000-0000-000000000001'), 2026::smallint)),
  'owner', 'invite preview shows the inviter');

-- Lists of 5–10, custom albums, beta tools -------------------------------
set local role service_role;
select lives_ok(
  $$ select public.replace_list('00000000-0000-0000-0000-000000000002', 2027::smallint, array[1,2,3,4,5]::bigint[]) $$,
  'five albums is a valid list');
select throws_ok(
  $$ select public.replace_list('00000000-0000-0000-0000-000000000002', 2027::smallint, array[1,2,3,4]::bigint[]) $$,
  '22023', 'need 5 to 10 distinct entries', 'four albums rejected');
select ok(
  public.upsert_custom_album('00000000-0000-0000-0000-000000000002', 'Local Band', 'Basement Tapes') < 0,
  'custom albums get negative ids');
select is(
  public.upsert_custom_album('00000000-0000-0000-0000-000000000001', '  local band ', 'Basement  Tapes!'),
  public.upsert_custom_album('00000000-0000-0000-0000-000000000002', 'Local Band', 'Basement Tapes'),
  'the same custom album typed differently resolves to one row');
select ok(
  public.upsert_external_album('musicbrainz', '15408c1f-f9ab-3d90-a9c3-0068465d1d76', 'Mount Eerie', 'The Microphones', '2002-12-12', null, 'https://musicbrainz.org/release-group/15408c1f-f9ab-3d90-a9c3-0068465d1d76') < 0,
  'MusicBrainz albums get negative ids');
select is(
  public.upsert_external_album('musicbrainz', '15408c1f-f9ab-3d90-a9c3-0068465d1d76', 'Mount Eerie (corrected)', 'The Microphones', '2002-12-12', null, null),
  (select id from public.albums where external_id = '15408c1f-f9ab-3d90-a9c3-0068465d1d76'),
  'the same MusicBrainz album resolves to one row');
select throws_ok(
  $$ insert into public.albums (id, title, artist, source, external_id) values (-999, 'x', 'y', 'musicbrainz', 'not-a-uuid') $$,
  '23514', null, 'MusicBrainz ids must be MBIDs');
reset role;
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000002', 'b@example.com');
select throws_ok($$ select public.upsert_custom_album('00000000-0000-0000-0000-000000000002', 'x', 'y') $$,
  '42501', null, 'members cannot create albums directly');
select lives_ok($$ select public.submit_feedback('The poster is great', null, '/me') $$, 'members can send feedback');
select lives_ok($$ select public.log_client_error('boom', null, '/me', 'test') $$, 'members can log errors');
select throws_ok($$ select * from public.feedback $$, '42501', null, 'feedback is not readable by members');
select lives_ok(
  $$ select public.set_profile_links('{"instagram": "tyfi.jpg", "bluesky": "tyfi.bsky.social", "website": "https://example.com"}') $$,
  'members can set their links');
select is((select links ->> 'bluesky' from public.profiles where handle = 'bee'), 'tyfi.bsky.social', 'links are stored as handles');
select throws_ok($$ select public.set_profile_links('{"website": "javascript:alert(1)"}') $$, '22023', null, 'unsafe website rejected');
select throws_ok($$ select public.set_profile_links('{"myspace": "tom"}') $$, '22023', null, 'unknown platform rejected');
select lives_ok($$ select public.set_profile_links('{"instagram": ""}') $$, 'empty values remove a link');
set local role anon;
select lives_ok($$ select public.submit_feedback('Could not sign in', 'me@example.com', '/me') $$, 'signed-out visitors can send feedback');
reset role;

-- Songs and artists lists --------------------------------------------------
reset role;
insert into public.tracks (id, title, artist, source) select 100 + g, 'Song ' || g, 'Artist ' || g, 'apple' from generate_series(1, 10) g;
insert into public.artists (id, name, source) select 200 + g, 'Artist ' || g, 'apple' from generate_series(1, 10) g;
set local role service_role;
select lives_ok(
  $$ select public.replace_list_kind('00000000-0000-0000-0000-000000000002', 2026::smallint, 'songs', array[101,102,103,104,105]::bigint[]) $$,
  'a songs list saves alongside the albums list');
select lives_ok(
  $$ select public.replace_list_kind('00000000-0000-0000-0000-000000000002', 2026::smallint, 'artists', array[201,202,203,204,205,206]::bigint[]) $$,
  'an artists list saves too');
select is(
  (select count(*)::int from public.lists where user_id = '00000000-0000-0000-0000-000000000002' and year = 2026),
  3, 'one member, three lists');
select throws_ok(
  $$ select public.replace_list_kind('00000000-0000-0000-0000-000000000002', 2026::smallint, 'podcasts', array[1,2,3,4,5]::bigint[]) $$,
  '22023', null, 'unknown kinds rejected');
select ok(public.upsert_custom_track('00000000-0000-0000-0000-000000000002', 'Local Band', 'Basement Song') < 0, 'custom songs get negative ids');
select is(public.upsert_custom_artist(null, '  local band! '), public.upsert_custom_artist(null, 'Local Band'), 'custom artists dedupe by normalised name');
reset role;
select is((select count(*)::int from public.album_ranking where year = 2026 and album_id is null), 0, 'album ranking ignores song and artist rows');
select is(
  (select count(*)::int from public.invite_preview((select code from public.invites where owner_id = '00000000-0000-0000-0000-000000000002'), 2026::smallint)),
  1, 'invite preview returns one row when a member has several lists');
select is(
  (select kind || ':' || title from public.invite_preview((select code from public.invites where owner_id = '00000000-0000-0000-0000-000000000002'), 2026::smallint)),
  'artists:Artist 1', 'invite preview leads with the #1 artist');

-- Invite emails -----------------------------------------------------------------
reset role;
select ok(not has_table_privilege('anon', 'public.invite_emails', 'select'), 'anon cannot read invite emails');
select ok(not has_table_privilege('authenticated', 'public.invite_emails', 'select'), 'members cannot read invite emails');
select ok(not has_function_privilege('authenticated', 'public.claim_invite_sends(uuid, text[])', 'execute'), 'members cannot claim invite sends directly');
select is(
  public.claim_invite_sends('00000000-0000-0000-0000-000000000002', array[repeat('a', 64), repeat('b', 64), repeat('a', 64)]),
  array[repeat('a', 64), repeat('b', 64)], 'claims each new address once, in order');
select is(
  public.claim_invite_sends('00000000-0000-0000-0000-000000000002', array[repeat('a', 64), repeat('c', 64)]),
  array[repeat('c', 64)], 'skips an address the same member emailed this week');
select is(
  public.claim_invite_sends('00000000-0000-0000-0000-000000000001', array[repeat('a', 64)]),
  array[repeat('a', 64)], 'another member may email the same address');
select is(
  cardinality(public.claim_invite_sends('00000000-0000-0000-0000-000000000002',
    array(select lpad(to_hex(g), 64, 'd') from generate_series(1, 12) g))),
  7, 'stops at 10 a day per member');
select throws_ok(
  $$ select public.claim_invite_sends('00000000-0000-0000-0000-000000000002', array[repeat('e', 64)]) $$,
  'P0001', 'invite limit reached', 'no more once the daily limit is used');

-- Connections ---------------------------------------------------------------------
reset role;
insert into public.profiles (id, handle, referred_by) values
  ('00000000-0000-0000-0000-000000000003', 'cee', '00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000004', 'dee', '00000000-0000-0000-0000-000000000001');
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000004', 'd@example.com');
select lives_ok($$ select public.set_connection('00000000-0000-0000-0000-000000000002', true) $$, 'a member connects to someone');
select is((select a::text || '>' || b::text from public.connections),
  '00000000-0000-0000-0000-000000000002>00000000-0000-0000-0000-000000000004', 'stored once, smaller id first');
select pg_temp.login('00000000-0000-0000-0000-000000000002', 'b@example.com');
select lives_ok($$ select public.set_connection('00000000-0000-0000-0000-000000000004', true) $$, 'the other side can set it too');
select is((select count(*)::int from public.connections), 1, 'still one link: setting is idempotent');
select lives_ok($$ select public.set_connection('00000000-0000-0000-0000-000000000004', false) $$, 'either side can remove it');
select is((select count(*)::int from public.connections), 0, 'removed');
select lives_ok($$ select public.set_connection('00000000-0000-0000-0000-000000000004', false) $$, 'removing twice is harmless');
select public.set_connection('00000000-0000-0000-0000-000000000004', true), public.set_connection('00000000-0000-0000-0000-000000000004', false);
select public.set_connection('00000000-0000-0000-0000-000000000004', true);
select is((select count(*)::int from public.connections), 1, 'replaying clicks in order lands on the last one');
select throws_ok($$ select public.set_connection('00000000-0000-0000-0000-000000000001', true) $$, '22023', 'invites are already connected', 'invite pairs are not editable');
select throws_ok($$ select public.set_connection('00000000-0000-0000-0000-000000000002', true) $$, '22023', null, 'cannot connect to yourself');
select throws_ok($$ insert into public.connections (a, b) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003') $$,
  '42501', null, 'members cannot write connections directly');
reset role;
select ok(not has_function_privilege('anon', 'public.set_connection(uuid, boolean)', 'execute'), 'anon cannot set connections');
select ok(has_column_privilege('anon', 'public.connections', 'b', 'select'), 'anon can read connections');
select ok(not has_column_privilege('anon', 'public.connections', 'added_by', 'select'), 'who added a link is private');

-- Admin connections ---------------------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000002', 'b@example.com');
select throws_ok($$ select public.admin_set_connection('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004', true) $$,
  '42501', 'admins only', 'members cannot connect other people');
select throws_ok($$ select * from public.admin_connections() $$, '42501', 'admins only', 'members cannot list who added links');
select pg_temp.login('00000000-0000-0000-0000-000000000001', 'owner@example.com');
select lives_ok($$ select public.admin_set_connection('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000003', true) $$, 'an admin connects two other members');
select is((select added_by::text from public.admin_connections() where a = '00000000-0000-0000-0000-000000000003' and b = '00000000-0000-0000-0000-000000000004'),
  '00000000-0000-0000-0000-000000000001', 'stored in order, with the admin as added_by');
select lives_ok($$ select public.admin_set_connection('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004', true) $$, 'setting again is harmless');
select lives_ok($$ select public.admin_set_connection('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004', false) $$, 'an admin removes it');
select is((select count(*)::int from public.admin_connections()), 1, 'only the members'' own link is left');
select throws_ok($$ select public.admin_set_connection('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', true) $$,
  '22023', 'invites are already connected', 'admins cannot edit invite pairs either');
select throws_ok($$ select public.admin_set_connection('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000003', true) $$,
  '22023', null, 'cannot connect someone to themselves');
reset role;

-- Explicit privileges (hosted projects don't add these by default) ----------
reset role;
select ok(has_table_privilege('anon', 'public.profiles', 'select'), 'anon can select profiles');
select ok(has_table_privilege('anon', 'public.list_items', 'select'), 'anon can select list_items');
select ok(has_table_privilege('anon', 'public.albums', 'select'), 'anon can select albums');
select ok(has_table_privilege('authenticated', 'public.invites', 'select'), 'members can select invites (RLS limits rows)');
select ok(not has_table_privilege('anon', 'public.invites', 'select'), 'anon cannot select invites');
select ok(has_table_privilege('service_role', 'public.invites', 'select'), 'service role can read invites (send-invite)');
select ok(has_table_privilege('service_role', 'public.profiles', 'select'), 'service role can read profiles (send-invite)');
-- Artist map: the site reads pair scores and the run log; only the pipeline (service role) writes.
select ok(has_table_privilege('anon', 'public.artist_similarity', 'select'), 'anon can read artist similarity');
select ok(has_table_privilege('anon', 'public.artist_map_runs', 'select'), 'anon can read artist map runs');
select ok(not has_table_privilege('anon', 'public.artist_signals', 'select'), 'anon cannot read artist signals');
select ok(not has_table_privilege('authenticated', 'public.artist_ids', 'select'), 'members cannot read artist ids');
select ok(not has_table_privilege('authenticated', 'public.artist_similarity', 'insert'), 'members cannot write artist similarity');
select ok(has_table_privilege('service_role', 'public.artist_similarity', 'insert'), 'pipeline can write artist similarity');
select ok(has_table_privilege('service_role', 'public.artist_signals', 'update'), 'pipeline can update artist signals');
select ok(has_table_privilege('service_role', 'public.artist_ids', 'delete'), 'pipeline can prune artist ids');
select ok(has_column_privilege('anon', 'public.artist_signals', 'styles', 'select'), 'anon can read artist styles');
select ok(not has_column_privilege('anon', 'public.artist_signals', 'labels', 'select'), 'anon cannot read artist labels');
select ok(not has_column_privilege('anon', 'public.artist_signals', 'lb_neighbours', 'select'), 'anon cannot read listening neighbours');
select hasnt_table('public', 'artist_wxyc', 'the WXYC index is gone');

select * from finish();
rollback;
