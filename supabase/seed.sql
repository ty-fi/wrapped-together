-- Local dev seed: 8 members in an invite tree with overlapping lists of artists, songs
-- and albums (real Apple ids), a small artist map, connections, fixed invite codes for
-- owner and bee, one account with no profile yet, and a feedback note.
-- What's in it and how to use it: docs/LOCAL_DEV.md.
-- Never runs in production (supabase db push doesn't seed).
insert into auth.users (id, email, aud, role, email_confirmed_at, encrypted_password, instance_id, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000001', 'owner@test.local', 'authenticated', 'authenticated', now(), extensions.crypt('localpass123', extensions.gen_salt('bf')), '00000000-0000-0000-0000-000000000000', '', '', '', '', '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000002', 'bee@test.local', 'authenticated', 'authenticated', now(), extensions.crypt('localpass123', extensions.gen_salt('bf')), '00000000-0000-0000-0000-000000000000', '', '', '', '', '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000003', 'cat@test.local', 'authenticated', 'authenticated', now(), extensions.crypt('localpass123', extensions.gen_salt('bf')), '00000000-0000-0000-0000-000000000000', '', '', '', '', '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000004', 'dan@test.local', 'authenticated', 'authenticated', now(), extensions.crypt('localpass123', extensions.gen_salt('bf')), '00000000-0000-0000-0000-000000000000', '', '', '', '', '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000005', 'eve@test.local', 'authenticated', 'authenticated', now(), extensions.crypt('localpass123', extensions.gen_salt('bf')), '00000000-0000-0000-0000-000000000000', '', '', '', '', '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000006', 'fay@test.local', 'authenticated', 'authenticated', now(), extensions.crypt('localpass123', extensions.gen_salt('bf')), '00000000-0000-0000-0000-000000000000', '', '', '', '', '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000007', 'gus@test.local', 'authenticated', 'authenticated', now(), extensions.crypt('localpass123', extensions.gen_salt('bf')), '00000000-0000-0000-0000-000000000000', '', '', '', '', '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000008', 'hal@test.local', 'authenticated', 'authenticated', now(), extensions.crypt('localpass123', extensions.gen_salt('bf')), '00000000-0000-0000-0000-000000000000', '', '', '', '', '', '', '', '', now(), now());
insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at) values
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'email', 'owner@test.local'), 'email', now(), now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'email', 'bee@test.local'), 'email', now(), now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000003', json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'email', 'cat@test.local'), 'email', now(), now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'email', 'dan@test.local'), 'email', now(), now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000005', json_build_object('sub', '00000000-0000-0000-0000-000000000005', 'email', 'eve@test.local'), 'email', now(), now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000006', json_build_object('sub', '00000000-0000-0000-0000-000000000006', 'email', 'fay@test.local'), 'email', now(), now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007', json_build_object('sub', '00000000-0000-0000-0000-000000000007', 'email', 'gus@test.local'), 'email', now(), now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000008', json_build_object('sub', '00000000-0000-0000-0000-000000000008', 'email', 'hal@test.local'), 'email', now(), now());
insert into public.profiles (id, handle, referred_by, is_admin) values
  ('00000000-0000-0000-0000-000000000001', 'owner', null, true),
  ('00000000-0000-0000-0000-000000000002', 'bee', '00000000-0000-0000-0000-000000000001', false),
  ('00000000-0000-0000-0000-000000000003', 'cat', '00000000-0000-0000-0000-000000000001', false),
  ('00000000-0000-0000-0000-000000000004', 'dan', '00000000-0000-0000-0000-000000000001', false),
  ('00000000-0000-0000-0000-000000000005', 'eve', '00000000-0000-0000-0000-000000000002', false),
  ('00000000-0000-0000-0000-000000000006', 'fay', '00000000-0000-0000-0000-000000000002', false),
  ('00000000-0000-0000-0000-000000000007', 'gus', '00000000-0000-0000-0000-000000000003', false),
  ('00000000-0000-0000-0000-000000000008', 'hal', '00000000-0000-0000-0000-000000000005', false);
select public.issue_invite(id) from public.profiles;
insert into public.app_settings (key, value) values ('root_email', 'owner@test.local');
insert into public.albums (id, title, artist, release_date, artwork_base, apple_url) values
  (1781316864, 'GNX', 'Kendrick Lamar', '2024-11-21', 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/54/28/14/54281424-eece-0935-299d-fdd2ab403f92/24UM1IM28978.rgb.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/gnx/1781316864'),
  (1852566184, 'Wuthering Heights', 'Charli xcx', '2026-02-13', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/a8/e6/66/a8e6669b-9028-900c-adb9-05d4ddee4625/075679591906.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/wuthering-heights/1852566184'),
  (1451381939, 'Dogrel', 'Fontaines D.C.', '2019-04-12', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/d4/eb/cc/d4ebcc22-7fa0-1394-1eee-5120724b6d4a/720841216605_Cover.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/dogrel/1451381939'),
  (1554171597, 'Fool', 'Mk.gee', '2018-11-15', 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/04/ad/b8/04adb8dc-05d1-939c-a47c-13fa86184b91/5054526637825_01_img001.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/fool/1554171597'),
  (1822229022, 'Projector', 'Geese', '2021-10-29', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/9b/b4/4e/9bb44ee2-de81-4d21-65bd-f57c2c26b00d/5400863192792_Cover.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/projector/1822229022'),
  (1742301413, 'Charm', 'Clairo', '2024-07-12', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/f7/8c/19/f78c1951-ced5-fea6-251b-50914d96fd62/00196922948305_Cover.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/charm/1742301413'),
  (1789446415, 'CHROMAKOPIA', 'Tyler, The Creator', '2024-10-28', 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/b6/ef/ee/b6efeefa-fc99-37d1-ad21-0d769b2a4958/196872796971.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/chromakopia/1789446415'),
  (1836002188, 'Man’s Best Friend', 'Sabrina Carpenter', '2025-08-29', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/1f/60/6e/1f606e12-c37f-4218-5e20-602286429c31/25UMGIM81699.rgb.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/mans-best-friend/1836002188'),
  (201274359, 'Dangerously in Love', 'Beyoncé', '2003-06-23', 'https://is1-ssl.mzstatic.com/image/thumb/Music/03/c5/d4/mzi.ldvrmhxt.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/dangerously-in-love/201274359'),
  (1772253426, 'Tigers Blood', 'Waxahatchee', '2024-03-22', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/82/17/be/8217be1f-58ae-cd64-5a9c-7cc9e62f43b5/0045778805365.png/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/tigers-blood/1772253426'),
  (1764954656, 'Night Palace', 'Mount Eerie', '2024-11-01', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/a3/cd/98/a3cd98f9-cf82-f7f7-5874-b3fdb427f16c/85218091910.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/night-palace/1764954656'),
  (1470962625, 'i,i', 'Bon Iver', '2019-08-09', 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/de/f0/bf/def0bfe3-6b57-34fa-3a40-bb67aa6284b2/656605235066.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/i-i/1470962625'),
  (1591284600, 'Dragon New Warm Mountain I Believe In You', 'Big Thief', '2022-02-11', 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/14/c8/ea/14c8ea65-2155-8d44-f0c5-6faa8f51f95d/191400040878.png/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/dragon-new-warm-mountain-i-believe-in-you/1591284600'),
  (681237313, 'Days Are Gone', 'HAIM', '2013-09-27', 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/f1/0c/21/f10c2105-fed1-b727-fb61-b0c96cc73eea/886444152648.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/days-are-gone/681237313'),
  (1572940891, 'Solar Power', 'Lorde', '2021-08-20', 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/46/9d/e2/469de216-6c4f-eb7f-7240-396f167bfe07/21UMGIM51680.rgb.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/solar-power/1572940891'),
  (1436309944, 'EL MAL QUERER', 'ROSALÍA', '2018-11-02', 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/2c/55/e1/2c55e13f-15d8-1c7c-1826-c5fa55deaa8f/886447217139.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/el-mal-querer/1436309944'),
  (1179332853, 'Stillness in Wonderland', 'Little Simz', '2016-12-16', 'https://is1-ssl.mzstatic.com/image/thumb/Music71/v4/8d/ca/de/8dcadedf-3d9d-70b1-3012-e809502bb7b6/5060384611662.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/stillness-in-wonderland/1179332853'),
  (1576430192, 'GLOW ON', 'Turnstile', '2021-08-27', 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/bd/ed/05/bded05c9-3355-c885-3840-b9a4b427b118/075679792839.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/glow-on/1576430192'),
  (1553364590, 'Jubilee', 'Japanese Breakfast', '2021-06-04', 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/93/8b/8b/938b8b5d-1022-414f-995e-a25608fc68c3/17251.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/jubilee/1553364590'),
  (1695915238, 'Wednesday (Original Soundtrack from the Netflix Series)', 'Wednesday Addams, Nevermore Academy Orchestra & Danny Elfman', '2023-07-21', 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/68/ff/98/68ff9808-2742-9c3d-fa8e-fa4889a578b5/780163643923.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/wednesday-original-soundtrack-from-the-netflix-series/1695915238'),
  (1635185171, 'Lush', 'Mitski', '2012-01-31', 'https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/af/40/98/af4098cb-5331-1490-407b-e4b9f8659d41/885767337015.png/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/lush/1635185171'),
  (1505690048, 'I Cannot F*****g Wait Til Jpegmafia Dies', 'Proptosis', '2020-03-25', 'https://is1-ssl.mzstatic.com/image/thumb/Music123/v4/7f/36/c1/7f36c145-8b4f-56f6-5544-d7c218dd1945/artwork.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/i-cannot-f-g-wait-til-jpegmafia-dies/1505690048'),
  (1669095245, 'Desire, I Want to Turn Into You', 'Caroline Polachek', '2023-02-14', 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/10/51/f2/1051f2cc-195f-ddb6-2d9e-26c74f0387fd/197187988518.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/desire-i-want-to-turn-into-you/1669095245'),
  (1440858094, 'Beauty Behind the Madness', 'The Weeknd', '2015-08-28', 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/30/05/1e/30051e57-a63a-3acc-4b30-42568293f5f7/15UMGIM36514.rgb.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/beauty-behind-the-madness/1440858094');
insert into public.lists (user_id, year) values ('00000000-0000-0000-0000-000000000001', 2026);
insert into public.list_items (user_id, year, rank, album_id) values ('00000000-0000-0000-0000-000000000001', 2026, 1, 1451381939), ('00000000-0000-0000-0000-000000000001', 2026, 2, 1789446415), ('00000000-0000-0000-0000-000000000001', 2026, 3, 1852566184), ('00000000-0000-0000-0000-000000000001', 2026, 4, 1635185171), ('00000000-0000-0000-0000-000000000001', 2026, 5, 1772253426), ('00000000-0000-0000-0000-000000000001', 2026, 6, 1591284600), ('00000000-0000-0000-0000-000000000001', 2026, 7, 681237313), ('00000000-0000-0000-0000-000000000001', 2026, 8, 1742301413), ('00000000-0000-0000-0000-000000000001', 2026, 9, 1781316864), ('00000000-0000-0000-0000-000000000001', 2026, 10, 1576430192);
insert into public.lists (user_id, year) values ('00000000-0000-0000-0000-000000000002', 2026);
insert into public.list_items (user_id, year, rank, album_id) values ('00000000-0000-0000-0000-000000000002', 2026, 1, 1742301413), ('00000000-0000-0000-0000-000000000002', 2026, 2, 1669095245), ('00000000-0000-0000-0000-000000000002', 2026, 3, 1505690048), ('00000000-0000-0000-0000-000000000002', 2026, 4, 1591284600), ('00000000-0000-0000-0000-000000000002', 2026, 5, 1781316864), ('00000000-0000-0000-0000-000000000002', 2026, 6, 1789446415), ('00000000-0000-0000-0000-000000000002', 2026, 7, 1554171597), ('00000000-0000-0000-0000-000000000002', 2026, 8, 1553364590), ('00000000-0000-0000-0000-000000000002', 2026, 9, 1852566184), ('00000000-0000-0000-0000-000000000002', 2026, 10, 201274359);
insert into public.lists (user_id, year) values ('00000000-0000-0000-0000-000000000003', 2026);
insert into public.list_items (user_id, year, rank, album_id) values ('00000000-0000-0000-0000-000000000003', 2026, 1, 1764954656), ('00000000-0000-0000-0000-000000000003', 2026, 2, 201274359), ('00000000-0000-0000-0000-000000000003', 2026, 3, 1451381939), ('00000000-0000-0000-0000-000000000003', 2026, 4, 1669095245), ('00000000-0000-0000-0000-000000000003', 2026, 5, 1505690048), ('00000000-0000-0000-0000-000000000003', 2026, 6, 1772253426), ('00000000-0000-0000-0000-000000000003', 2026, 7, 1852566184), ('00000000-0000-0000-0000-000000000003', 2026, 8, 1576430192), ('00000000-0000-0000-0000-000000000003', 2026, 9, 1436309944), ('00000000-0000-0000-0000-000000000003', 2026, 10, 1822229022);
insert into public.lists (user_id, year) values ('00000000-0000-0000-0000-000000000004', 2026);
insert into public.list_items (user_id, year, rank, album_id) values ('00000000-0000-0000-0000-000000000004', 2026, 1, 1836002188), ('00000000-0000-0000-0000-000000000004', 2026, 2, 1742301413), ('00000000-0000-0000-0000-000000000004', 2026, 3, 1440858094), ('00000000-0000-0000-0000-000000000004', 2026, 4, 1436309944), ('00000000-0000-0000-0000-000000000004', 2026, 5, 1764954656), ('00000000-0000-0000-0000-000000000004', 2026, 6, 1451381939), ('00000000-0000-0000-0000-000000000004', 2026, 7, 1772253426), ('00000000-0000-0000-0000-000000000004', 2026, 8, 1572940891), ('00000000-0000-0000-0000-000000000004', 2026, 9, 1470962625), ('00000000-0000-0000-0000-000000000004', 2026, 10, 681237313);
insert into public.lists (user_id, year) values ('00000000-0000-0000-0000-000000000005', 2026);
insert into public.list_items (user_id, year, rank, album_id) values ('00000000-0000-0000-0000-000000000005', 2026, 1, 1852566184), ('00000000-0000-0000-0000-000000000005', 2026, 2, 201274359), ('00000000-0000-0000-0000-000000000005', 2026, 3, 1695915238), ('00000000-0000-0000-0000-000000000005', 2026, 4, 1451381939), ('00000000-0000-0000-0000-000000000005', 2026, 5, 1742301413), ('00000000-0000-0000-0000-000000000005', 2026, 6, 1789446415), ('00000000-0000-0000-0000-000000000005', 2026, 7, 1553364590), ('00000000-0000-0000-0000-000000000005', 2026, 8, 681237313), ('00000000-0000-0000-0000-000000000005', 2026, 9, 1470962625), ('00000000-0000-0000-0000-000000000005', 2026, 10, 1591284600);
insert into public.lists (user_id, year) values ('00000000-0000-0000-0000-000000000006', 2026);
insert into public.list_items (user_id, year, rank, album_id) values ('00000000-0000-0000-0000-000000000006', 2026, 1, 1179332853), ('00000000-0000-0000-0000-000000000006', 2026, 2, 1505690048), ('00000000-0000-0000-0000-000000000006', 2026, 3, 1695915238), ('00000000-0000-0000-0000-000000000006', 2026, 4, 1470962625), ('00000000-0000-0000-0000-000000000006', 2026, 5, 1822229022), ('00000000-0000-0000-0000-000000000006', 2026, 6, 1836002188), ('00000000-0000-0000-0000-000000000006', 2026, 7, 1852566184), ('00000000-0000-0000-0000-000000000006', 2026, 8, 1781316864), ('00000000-0000-0000-0000-000000000006', 2026, 9, 1440858094), ('00000000-0000-0000-0000-000000000006', 2026, 10, 1764954656);
insert into public.lists (user_id, year) values ('00000000-0000-0000-0000-000000000007', 2026);
insert into public.list_items (user_id, year, rank, album_id) values ('00000000-0000-0000-0000-000000000007', 2026, 1, 1836002188), ('00000000-0000-0000-0000-000000000007', 2026, 2, 1742301413), ('00000000-0000-0000-0000-000000000007', 2026, 3, 1436309944), ('00000000-0000-0000-0000-000000000007', 2026, 4, 1695915238), ('00000000-0000-0000-0000-000000000007', 2026, 5, 1669095245), ('00000000-0000-0000-0000-000000000007', 2026, 6, 1451381939), ('00000000-0000-0000-0000-000000000007', 2026, 7, 1822229022), ('00000000-0000-0000-0000-000000000007', 2026, 8, 1553364590), ('00000000-0000-0000-0000-000000000007', 2026, 9, 1554171597), ('00000000-0000-0000-0000-000000000007', 2026, 10, 1781316864);
insert into public.lists (user_id, year) values ('00000000-0000-0000-0000-000000000008', 2026);
insert into public.list_items (user_id, year, rank, album_id) values ('00000000-0000-0000-0000-000000000008', 2026, 1, 1436309944), ('00000000-0000-0000-0000-000000000008', 2026, 2, 1669095245), ('00000000-0000-0000-0000-000000000008', 2026, 3, 1852566184), ('00000000-0000-0000-0000-000000000008', 2026, 4, 1742301413), ('00000000-0000-0000-0000-000000000008', 2026, 5, 1789446415), ('00000000-0000-0000-0000-000000000008', 2026, 6, 1554171597), ('00000000-0000-0000-0000-000000000008', 2026, 7, 681237313), ('00000000-0000-0000-0000-000000000008', 2026, 8, 1572940891), ('00000000-0000-0000-0000-000000000008', 2026, 9, 1470962625), ('00000000-0000-0000-0000-000000000008', 2026, 10, 1764954656);

-- ---------------------------------------------------------------------------
-- Songs, artists, the artist map, connections and a few loose ends, so every
-- page has something to show. Real Apple ids (looked up 2026-12-04), plus one
-- hand-added artist and song (negative ids, made by the same RPCs save-list uses).
-- ---------------------------------------------------------------------------

-- Fixed invite codes for the owner and bee (everyone else's came from issue_invite above,
-- so they change on every reset): http://localhost:5173/i/WRAP2026 and /i/BEE22222.
update public.invites set code = 'WRAP2026' where owner_id = '00000000-0000-0000-0000-000000000001';
update public.invites set code = 'BEE22222' where owner_id = '00000000-0000-0000-0000-000000000002';

-- A signed-up account with no profile yet: signs in, then has to claim a handle with an invite code.
insert into auth.users (id, email, aud, role, email_confirmed_at, encrypted_password, instance_id, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000009', 'new@test.local', 'authenticated', 'authenticated', now(), extensions.crypt('localpass123', extensions.gen_salt('bf')), '00000000-0000-0000-0000-000000000000', '', '', '', '', '', '', '', '', now(), now());
insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at) values
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000009', json_build_object('sub', '00000000-0000-0000-0000-000000000009', 'email', 'new@test.local'), 'email', now(), now());

-- Profile links (owner).
update public.profiles set links = '{"bluesky": "owner.example.com", "website": "https://example.com"}' where id = '00000000-0000-0000-0000-000000000001';

insert into public.artists (id, name, artwork_base, url) values
  (1341828470, 'Fontaines D.C.', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/d4/eb/cc/d4ebcc22-7fa0-1394-1eee-5120724b6d4a/720841216605_Cover.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/fontaines-d-c/1341828470'),
  (1187613837, 'Clairo', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/f7/8c/19/f78c1951-ced5-fea6-251b-50914d96fd62/00196922948305_Cover.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/clairo/1187613837'),
  (432942256, 'Charli xcx', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/a8/e6/66/a8e6669b-9028-900c-adb9-05d4ddee4625/075679591906.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/charli-xcx/432942256'),
  (1083255351, 'Big Thief', 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/14/c8/ea/14c8ea65-2155-8d44-f0c5-6faa8f51f95d/191400040878.png/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/big-thief/1083255351'),
  (385592090, 'Caroline Polachek', 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/10/51/f2/1051f2cc-195f-ddb6-2d9e-26c74f0387fd/197187988518.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/caroline-polachek/385592090'),
  (368183298, 'Kendrick Lamar', 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/54/28/14/54281424-eece-0935-299d-fdd2ab403f92/24UM1IM28978.rgb.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/kendrick-lamar/368183298'),
  (420368335, 'Tyler, The Creator', 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/b6/ef/ee/b6efeefa-fc99-37d1-ad21-0d769b2a4958/196872796971.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/tyler-the-creator/420368335'),
  (485087438, 'Waxahatchee', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/82/17/be/8217be1f-58ae-cd64-5a9c-7cc9e62f43b5/0045778805365.png/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/waxahatchee/485087438'),
  (313845115, 'ROSALÍA', 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/2c/55/e1/2c55e13f-15d8-1c7c-1826-c5fa55deaa8f/886447217139.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/rosal%C3%ADa/313845115'),
  (73149328, 'Mount Eerie', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/a3/cd/98/a3cd98f9-cf82-f7f7-5874-b3fdb427f16c/85218091910.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/mount-eerie/73149328'),
  (164483115, 'HAIM', 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/f1/0c/21/f10c2105-fed1-b727-fb61-b0c96cc73eea/886444152648.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/haim/164483115'),
  (1378038472, 'Geese', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/9b/b4/4e/9bb44ee2-de81-4d21-65bd-f57c2c26b00d/5400863192792_Cover.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/geese/1378038472'),
  (1122855735, 'Mk.gee', 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/04/ad/b8/04adb8dc-05d1-939c-a47c-13fa86184b91/5054526637825_01_img001.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/mk-gee/1122855735'),
  (1068874811, 'Japanese Breakfast', 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/93/8b/8b/938b8b5d-1022-414f-995e-a25608fc68c3/17251.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/japanese-breakfast/1068874811'),
  (4472006, 'Turnstile', 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/bd/ed/05/bded05c9-3355-c885-3840-b9a4b427b118/075679792839.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/turnstile/4472006'),
  (390647681, 'Sabrina Carpenter', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/1f/60/6e/1f606e12-c37f-4218-5e20-602286429c31/25UMGIM81699.rgb.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/sabrina-carpenter/390647681'),
  (273428126, 'Bon Iver', 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/de/f0/bf/def0bfe3-6b57-34fa-3a40-bb67aa6284b2/656605235066.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/bon-iver/273428126'),
  (627674564, 'Little Simz', 'https://is1-ssl.mzstatic.com/image/thumb/Music71/v4/8d/ca/de/8dcadedf-3d9d-70b1-3012-e809502bb7b6/5060384611662.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/little-simz/627674564'),
  (602767352, 'Lorde', 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/46/9d/e2/469de216-6c4f-eb7f-7240-396f167bfe07/21UMGIM51680.rgb.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/lorde/602767352'),
  (1419227, 'Beyoncé', 'https://is1-ssl.mzstatic.com/image/thumb/Music/03/c5/d4/mzi.ldvrmhxt.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/artist/beyonc%C3%A9/1419227');
insert into public.tracks (id, title, artist, album_title, release_date, artwork_base, url) values
  (1781270323, 'luther', 'Kendrick Lamar', 'GNX', '2024-11-21', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/50/c2/cc/50c2cc95-3658-9417-0d4b-831abde44ba1/24UM1IM28978.rgb.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/luther/1781270319?i=1781270323'),
  (1742301417, 'Sexy to Someone', 'Clairo', 'Charm', '2024-05-23', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/f7/8c/19/f78c1951-ced5-fea6-251b-50914d96fd62/00196922948305_Cover.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/sexy-to-someone/1742301413?i=1742301417'),
  (1762679426, '360', 'Charli xcx', '360 - Single', '2024-05-10', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/7e/d5/09/7ed50926-eadd-40a8-cf87-85c17f212bb4/075679634283.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/360/1762679425?i=1762679426'),
  (1819377511, 'Manchild', 'Sabrina Carpenter', 'Manchild - Single', '2025-06-05', 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ae/c6/58/aec6589c-f5cf-0d81-2727-bc8775e34049/25UMGIM76990.rgb.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/manchild/1819377509?i=1819377511'),
  (1818549167, 'Taxes', 'Geese', 'Getting Killed', '2025-07-08', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/0b/b8/f1/0bb8f1d7-1df0-20c0-9539-51d08058eeb1/5400863191436_Cover.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/taxes/1818548779?i=1818549167'),
  (1882613332, 'Rylee & I', 'Mk.gee', 'Two Star & The Dream Police', '2024-02-09', 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/1a/78/c9/1a78c9fb-667e-9f77-61b6-35c2f7eabf81/193436368681_Cover.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/rylee-i/1882613139?i=1882613332'),
  (1721222337, 'Right Back to It (feat. MJ Lenderman)', 'Waxahatchee', 'Tigers Blood', '2024-03-22', 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/dc/95/97/dc9597a1-3479-f780-8c51-bfe91236fa09/0045778786060.png/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/right-back-to-it-feat-mj-lenderman/1721222332?i=1721222337'),
  (1591285796, 'Simulation Swarm', 'Big Thief', 'Dragon New Warm Mountain I Believe In You', '2022-01-19', 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/14/c8/ea/14c8ea65-2155-8d44-f0c5-6faa8f51f95d/191400040878.png/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/simulation-swarm/1591284600?i=1591285796'),
  (1665274504, 'Welcome To My Island', 'Caroline Polachek', 'Welcome To My Island (Remix) - Single', '2022-12-05', 'https://is1-ssl.mzstatic.com/image/thumb/Music113/v4/31/a8/84/31a88437-b7c6-5d6b-12d7-100fa723ef52/197187835904.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/welcome-to-my-island/1665274210?i=1665274504'),
  (1553364593, 'Be Sweet', 'Japanese Breakfast', 'Jubilee', '2021-03-02', 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/93/8b/8b/938b8b5d-1022-414f-995e-a25608fc68c3/17251.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/be-sweet/1553364590?i=1553364593'),
  (1576430193, 'MYSTERY', 'Turnstile', 'GLOW ON', '2021-05-26', 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/bd/ed/05/bded05c9-3355-c885-3840-b9a4b427b118/075679792839.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/mystery/1576430192?i=1576430193'),
  (1789446432, 'Sticky (feat. GloRilla, Sexyy Red & Lil Wayne)', 'Tyler, The Creator', 'CHROMAKOPIA', '2024-10-28', 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/b6/ef/ee/b6efeefa-fc99-37d1-ad21-0d769b2a4958/196872796971.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/sticky-feat-glorilla-sexyy-red-lil-wayne/1789446415?i=1789446432'),
  (1386337708, 'MALAMENTE (Cap.1: Augurio)', 'ROSALÍA', 'MALAMENTE (Cap.1: Augurio) - Single', '2018-05-30', 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/72/f8/f0/72f8f0be-932e-cc9b-5ff5-0fa25fa4bb55/886447119815.jpg/{w}x{h}bb.jpg', 'https://music.apple.com/us/album/malamente-cap-1-augurio/1386337219?i=1386337708');

-- Hand-added entries, as save-list makes them (negative ids, source 'custom').
select public.upsert_custom_artist('00000000-0000-0000-0000-000000000003', 'The Basement Tapes');
select public.upsert_custom_track('00000000-0000-0000-0000-000000000008', 'The Basement Tapes', 'Garage Hymn');

-- Artist lists (fay and hal have none) and song lists (dan, fay and gus have none).
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000001', 2026, 'artists');
insert into public.list_items (user_id, year, kind, rank, artist_id) values ('00000000-0000-0000-0000-000000000001', 2026, 'artists', 1, 1341828470), ('00000000-0000-0000-0000-000000000001', 2026, 'artists', 2, 1083255351), ('00000000-0000-0000-0000-000000000001', 2026, 'artists', 3, 485087438), ('00000000-0000-0000-0000-000000000001', 2026, 'artists', 4, 368183298), ('00000000-0000-0000-0000-000000000001', 2026, 'artists', 5, 432942256), ('00000000-0000-0000-0000-000000000001', 2026, 'artists', 6, 1378038472), ('00000000-0000-0000-0000-000000000001', 2026, 'artists', 7, 1187613837), ('00000000-0000-0000-0000-000000000001', 2026, 'artists', 8, 73149328);
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000002', 2026, 'artists');
insert into public.list_items (user_id, year, kind, rank, artist_id) values ('00000000-0000-0000-0000-000000000002', 2026, 'artists', 1, 1187613837), ('00000000-0000-0000-0000-000000000002', 2026, 'artists', 2, 385592090), ('00000000-0000-0000-0000-000000000002', 2026, 'artists', 3, 1068874811), ('00000000-0000-0000-0000-000000000002', 2026, 'artists', 4, 1083255351), ('00000000-0000-0000-0000-000000000002', 2026, 'artists', 5, 1122855735), ('00000000-0000-0000-0000-000000000002', 2026, 'artists', 6, 368183298);
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000003', 2026, 'artists');
insert into public.list_items (user_id, year, kind, rank, artist_id) values ('00000000-0000-0000-0000-000000000003', 2026, 'artists', 1, 73149328), ('00000000-0000-0000-0000-000000000003', 2026, 'artists', 2, 1341828470), ('00000000-0000-0000-0000-000000000003', 2026, 'artists', 3, 1419227), ('00000000-0000-0000-0000-000000000003', 2026, 'artists', 4, 4472006), ('00000000-0000-0000-0000-000000000003', 2026, 'artists', 5, (select id from public.artists where match_key is not null)), ('00000000-0000-0000-0000-000000000003', 2026, 'artists', 6, 313845115), ('00000000-0000-0000-0000-000000000003', 2026, 'artists', 7, 1378038472);
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000004', 2026, 'artists');
insert into public.list_items (user_id, year, kind, rank, artist_id) values ('00000000-0000-0000-0000-000000000004', 2026, 'artists', 1, 390647681), ('00000000-0000-0000-0000-000000000004', 2026, 'artists', 2, 1187613837), ('00000000-0000-0000-0000-000000000004', 2026, 'artists', 3, 313845115), ('00000000-0000-0000-0000-000000000004', 2026, 'artists', 4, 602767352), ('00000000-0000-0000-0000-000000000004', 2026, 'artists', 5, 164483115), ('00000000-0000-0000-0000-000000000004', 2026, 'artists', 6, 273428126);
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000005', 2026, 'artists');
insert into public.list_items (user_id, year, kind, rank, artist_id) values ('00000000-0000-0000-0000-000000000005', 2026, 'artists', 1, 432942256), ('00000000-0000-0000-0000-000000000005', 2026, 'artists', 2, 1419227), ('00000000-0000-0000-0000-000000000005', 2026, 'artists', 3, 1187613837), ('00000000-0000-0000-0000-000000000005', 2026, 'artists', 4, 1341828470), ('00000000-0000-0000-0000-000000000005', 2026, 'artists', 5, 1068874811), ('00000000-0000-0000-0000-000000000005', 2026, 'artists', 6, 420368335), ('00000000-0000-0000-0000-000000000005', 2026, 'artists', 7, 164483115);
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000007', 2026, 'artists');
insert into public.list_items (user_id, year, kind, rank, artist_id) values ('00000000-0000-0000-0000-000000000007', 2026, 'artists', 1, 390647681), ('00000000-0000-0000-0000-000000000007', 2026, 'artists', 2, 313845115), ('00000000-0000-0000-0000-000000000007', 2026, 'artists', 3, 385592090), ('00000000-0000-0000-0000-000000000007', 2026, 'artists', 4, 1378038472), ('00000000-0000-0000-0000-000000000007', 2026, 'artists', 5, 1122855735);
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000001', 2026, 'songs');
insert into public.list_items (user_id, year, kind, rank, track_id) values ('00000000-0000-0000-0000-000000000001', 2026, 'songs', 1, 1781270323), ('00000000-0000-0000-0000-000000000001', 2026, 'songs', 2, 1721222337), ('00000000-0000-0000-0000-000000000001', 2026, 'songs', 3, 1591285796), ('00000000-0000-0000-0000-000000000001', 2026, 'songs', 4, 1762679426), ('00000000-0000-0000-0000-000000000001', 2026, 'songs', 5, 1818549167);
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000002', 2026, 'songs');
insert into public.list_items (user_id, year, kind, rank, track_id) values ('00000000-0000-0000-0000-000000000002', 2026, 'songs', 1, 1742301417), ('00000000-0000-0000-0000-000000000002', 2026, 'songs', 2, 1665274504), ('00000000-0000-0000-0000-000000000002', 2026, 'songs', 3, 1553364593), ('00000000-0000-0000-0000-000000000002', 2026, 'songs', 4, 1882613332), ('00000000-0000-0000-0000-000000000002', 2026, 'songs', 5, 1781270323), ('00000000-0000-0000-0000-000000000002', 2026, 'songs', 6, 1762679426);
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000003', 2026, 'songs');
insert into public.list_items (user_id, year, kind, rank, track_id) values ('00000000-0000-0000-0000-000000000003', 2026, 'songs', 1, 1576430193), ('00000000-0000-0000-0000-000000000003', 2026, 'songs', 2, 1721222337), ('00000000-0000-0000-0000-000000000003', 2026, 'songs', 3, 1818549167), ('00000000-0000-0000-0000-000000000003', 2026, 'songs', 4, 1386337708), ('00000000-0000-0000-0000-000000000003', 2026, 'songs', 5, 1591285796);
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000005', 2026, 'songs');
insert into public.list_items (user_id, year, kind, rank, track_id) values ('00000000-0000-0000-0000-000000000005', 2026, 'songs', 1, 1762679426), ('00000000-0000-0000-0000-000000000005', 2026, 'songs', 2, 1789446432), ('00000000-0000-0000-0000-000000000005', 2026, 'songs', 3, 1742301417), ('00000000-0000-0000-0000-000000000005', 2026, 'songs', 4, 1819377511), ('00000000-0000-0000-0000-000000000005', 2026, 'songs', 5, 1553364593), ('00000000-0000-0000-0000-000000000005', 2026, 'songs', 6, 1781270323), ('00000000-0000-0000-0000-000000000005', 2026, 'songs', 7, 1576430193);
insert into public.lists (user_id, year, kind) values ('00000000-0000-0000-0000-000000000008', 2026, 'songs');
insert into public.list_items (user_id, year, kind, rank, track_id) values ('00000000-0000-0000-0000-000000000008', 2026, 'songs', 1, 1386337708), ('00000000-0000-0000-0000-000000000008', 2026, 'songs', 2, (select id from public.tracks where match_key is not null)), ('00000000-0000-0000-0000-000000000008', 2026, 'songs', 3, 1665274504), ('00000000-0000-0000-0000-000000000008', 2026, 'songs', 4, 1819377511), ('00000000-0000-0000-0000-000000000008', 2026, 'songs', 5, 1882613332), ('00000000-0000-0000-0000-000000000008', 2026, 'songs', 6, 1742301417);

-- The artist map, as if one daily and one monthly run had finished (the real pipeline,
-- scripts/artist-map, needs the network and service key; this is a fixed stand-in).
-- artist_key is the listed name trimmed and lower-cased (web/src/lib/world.ts#artistKeyOf).
-- 'the basement tapes' (hand-added) is deliberately unmatched, with no styles or pairs.
insert into public.artist_map_runs (kind, at, artists, pairs, ok, note) values
  ('monthly', now() - interval '3 days', 20, 0, true, 'local seed'),
  ('daily', now() - interval '2 hours', 21, 16, true, 'local seed');
insert into public.artist_ids (artist_key, name, apple_id, match_method, match_confidence) values
  ('fontaines d.c.', 'Fontaines D.C.', 1341828470, 'catalogue', 0.9),
  ('clairo', 'Clairo', 1187613837, 'catalogue', 0.9),
  ('charli xcx', 'Charli xcx', 432942256, 'catalogue', 0.9),
  ('big thief', 'Big Thief', 1083255351, 'catalogue', 0.9),
  ('caroline polachek', 'Caroline Polachek', 385592090, 'catalogue', 0.9),
  ('kendrick lamar', 'Kendrick Lamar', 368183298, 'catalogue', 0.9),
  ('tyler, the creator', 'Tyler, The Creator', 420368335, 'catalogue', 0.9),
  ('waxahatchee', 'Waxahatchee', 485087438, 'catalogue', 0.9),
  ('rosalía', 'ROSALÍA', 313845115, 'catalogue', 0.9),
  ('mount eerie', 'Mount Eerie', 73149328, 'catalogue', 0.9),
  ('haim', 'HAIM', 164483115, 'catalogue', 0.9),
  ('geese', 'Geese', 1378038472, 'catalogue', 0.9),
  ('mk.gee', 'Mk.gee', 1122855735, 'catalogue', 0.9),
  ('japanese breakfast', 'Japanese Breakfast', 1068874811, 'catalogue', 0.9),
  ('turnstile', 'Turnstile', 4472006, 'catalogue', 0.9),
  ('sabrina carpenter', 'Sabrina Carpenter', 390647681, 'catalogue', 0.9),
  ('bon iver', 'Bon Iver', 273428126, 'catalogue', 0.9),
  ('little simz', 'Little Simz', 627674564, 'catalogue', 0.9),
  ('lorde', 'Lorde', 602767352, 'catalogue', 0.9),
  ('beyoncé', 'Beyoncé', 1419227, 'catalogue', 0.9),
  ('the basement tapes', 'The Basement Tapes', null, 'none', null);
insert into public.artist_signals (artist_key, styles, discogs_fetched_at) values
  ('fontaines d.c.', '{"s:Post-Punk": 6, "s:Indie Rock": 4, "g:Rock": 10}', now()),
  ('clairo', '{"s:Indie Pop": 6, "s:Soft Rock": 3, "g:Pop": 9}', now()),
  ('charli xcx', '{"s:Synth-pop": 6, "s:Electro": 4, "g:Electronic": 10}', now()),
  ('big thief', '{"s:Indie Rock": 6, "s:Folk Rock": 4, "g:Rock": 10}', now()),
  ('caroline polachek', '{"s:Synth-pop": 5, "s:Art Rock": 3, "g:Pop": 8}', now()),
  ('kendrick lamar', '{"s:Conscious": 7, "s:Pop Rap": 3, "g:Hip Hop": 10}', now()),
  ('tyler, the creator', '{"s:Neo Soul": 4, "s:Pop Rap": 4, "g:Hip Hop": 8}', now()),
  ('waxahatchee', '{"s:Indie Rock": 5, "s:Country Rock": 4, "g:Rock": 9}', now()),
  ('rosalía', '{"s:Flamenco": 5, "s:Contemporary R&B": 4, "g:Latin": 9}', now()),
  ('mount eerie', '{"s:Lo-Fi": 5, "s:Folk": 4, "g:Rock": 9}', now()),
  ('haim', '{"s:Pop Rock": 6, "s:Soft Rock": 3, "g:Rock": 9}', now()),
  ('geese', '{"s:Indie Rock": 5, "s:Post-Punk": 4, "g:Rock": 9}', now()),
  ('mk.gee', '{"s:Soft Rock": 4, "s:Lo-Fi": 4, "g:Rock": 8}', now()),
  ('japanese breakfast', '{"s:Indie Pop": 6, "s:Synth-pop": 3, "g:Pop": 9}', now()),
  ('turnstile', '{"s:Hardcore": 6, "s:Alternative Rock": 4, "g:Rock": 10}', now()),
  ('sabrina carpenter', '{"s:Synth-pop": 5, "s:Disco": 3, "g:Pop": 8}', now()),
  ('bon iver', '{"s:Indie Rock": 4, "s:Folk": 4, "g:Rock": 8}', now()),
  ('lorde', '{"s:Synth-pop": 5, "s:Indie Pop": 4, "g:Pop": 9}', now()),
  ('beyoncé', '{"s:Contemporary R&B": 6, "s:Neo Soul": 3, "g:Funk / Soul": 9}', now()),
  ('little simz', '{"g:Hip Hop": 5}', now());
insert into public.artist_similarity (a, b, score, listening, style, labels, credits, hops, why, run_id) values
  ('fontaines d.c.', 'geese', 0.82, 0.8, 0.9, null, null, 1, '{"styles": ["Post-Punk", "Indie Rock"]}', (select max(id) from public.artist_map_runs)),
  ('big thief', 'waxahatchee', 0.74, 0.7, 0.8, 0.5, null, 1, '{"label": "Anti-", "styles": ["Indie Rock"]}', (select max(id) from public.artist_map_runs)),
  ('big thief', 'mount eerie', 0.55, 0.5, 0.4, null, null, 2, '{"styles": ["Folk"]}', (select max(id) from public.artist_map_runs)),
  ('big thief', 'bon iver', 0.61, 0.6, 0.6, null, null, 1, '{"styles": ["Indie Rock", "Folk"]}', (select max(id) from public.artist_map_runs)),
  ('clairo', 'japanese breakfast', 0.66, 0.7, 0.7, null, null, 1, '{"styles": ["Indie Pop"]}', (select max(id) from public.artist_map_runs)),
  ('clairo', 'mk.gee', 0.58, 0.6, 0.5, null, null, 1, '{"styles": ["Soft Rock"]}', (select max(id) from public.artist_map_runs)),
  ('clairo', 'haim', 0.45, 0.4, 0.5, null, null, 2, '{"styles": ["Soft Rock"]}', (select max(id) from public.artist_map_runs)),
  ('caroline polachek', 'charli xcx', 0.71, 0.7, 0.7, null, 0.4, 1, '{"person": {"name": "A. G. Cook", "role": "Producer"}, "styles": ["Synth-pop"]}', (select max(id) from public.artist_map_runs)),
  ('charli xcx', 'sabrina carpenter', 0.52, 0.6, 0.5, null, null, 1, '{"styles": ["Synth-pop"]}', (select max(id) from public.artist_map_runs)),
  ('charli xcx', 'lorde', 0.57, 0.6, 0.6, null, null, 1, '{"styles": ["Synth-pop"]}', (select max(id) from public.artist_map_runs)),
  ('caroline polachek', 'japanese breakfast', 0.48, 0.4, 0.5, null, null, 2, '{"styles": ["Synth-pop"]}', (select max(id) from public.artist_map_runs)),
  ('kendrick lamar', 'tyler, the creator', 0.69, 0.8, 0.4, null, null, 1, '{"styles": ["Pop Rap"]}', (select max(id) from public.artist_map_runs)),
  ('kendrick lamar', 'little simz', 0.5, 0.6, null, null, null, 1, null, (select max(id) from public.artist_map_runs)),
  ('beyoncé', 'rosalía', 0.44, 0.4, 0.5, null, null, 2, '{"styles": ["Contemporary R&B"]}', (select max(id) from public.artist_map_runs)),
  ('geese', 'turnstile', 0.38, 0.4, 0.3, null, null, 2, null, (select max(id) from public.artist_map_runs)),
  ('lorde', 'sabrina carpenter', 0.47, 0.5, 0.5, null, null, 1, '{"styles": ["Synth-pop"]}', (select max(id) from public.artist_map_runs));

-- Connections (people who know each other, besides invites): bee–cat, dan–gus, fay–hal, cat–eve.
insert into public.connections (a, b, added_by) values
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  ('00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000006'),
  ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000005');

-- One feedback note and one captured error, so the owner's SQL views have rows.
insert into public.feedback (user_id, handle, body, contact, url) values
  ('00000000-0000-0000-0000-000000000002', 'bee', 'The poster QR code is hard to scan on a dark background.', 'bee@test.local', 'http://localhost:5173/me');
insert into public.client_errors (user_id, message, stack, url, user_agent) values
  (null, 'TypeError: Failed to fetch', null, 'http://localhost:5173/', 'seed');
