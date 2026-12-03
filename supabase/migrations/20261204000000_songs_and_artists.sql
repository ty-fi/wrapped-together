-- Top songs and top artists, alongside top albums.
-- A list now has a kind ('albums', 'songs', 'artists'); a member can post one of
-- each per year, 5–10 entries each. Existing lists become kind = 'albums'.
-- Songs and artists get their own tables, shaped like albums: Apple ids > 0,
-- MusicBrainz and hand-added entries < 0.

-- ---------------------------------------------------------------------------
-- Songs and artists
-- ---------------------------------------------------------------------------

create sequence public.custom_track_id_seq as bigint increment by -1 start with -1 maxvalue -1;
create sequence public.custom_artist_id_seq as bigint increment by -1 start with -1 maxvalue -1;

create table public.tracks (
  id           bigint primary key,            -- iTunes trackId, or negative (musicbrainz/custom)
  title        text not null check (char_length(title) between 1 and 200),
  artist       text not null check (char_length(artist) between 1 and 200),
  album_title  text,
  release_date date,
  artwork_base text,
  url          text,
  source       text not null default 'apple' check (source in ('apple', 'musicbrainz', 'custom')),
  external_id  text,                          -- MusicBrainz recording MBID
  match_key    text,                          -- custom: normalised "artist|title"
  created_by   uuid references public.profiles(id) on delete set null,
  fetched_at   timestamptz not null default now(),
  constraint tracks_source_shape check (
    (source = 'apple' and id > 0 and external_id is null and match_key is null)
    or (source = 'musicbrainz' and id < 0 and match_key is null
        and external_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    or (source = 'custom' and id < 0 and match_key is not null and external_id is null)
  )
);
create unique index tracks_external_idx on public.tracks (source, external_id) where external_id is not null;
create unique index tracks_match_key_idx on public.tracks (match_key) where match_key is not null;

create table public.artists (
  id           bigint primary key,            -- iTunes artistId, or negative
  name         text not null check (char_length(name) between 1 and 200),
  artwork_base text,                          -- a representative album cover (artists have no photos via these APIs)
  url          text,
  source       text not null default 'apple' check (source in ('apple', 'musicbrainz', 'custom')),
  external_id  text,                          -- MusicBrainz artist MBID
  match_key    text,                          -- custom: normalised name
  created_by   uuid references public.profiles(id) on delete set null,
  fetched_at   timestamptz not null default now(),
  constraint artists_source_shape check (
    (source = 'apple' and id > 0 and external_id is null and match_key is null)
    or (source = 'musicbrainz' and id < 0 and match_key is null
        and external_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    or (source = 'custom' and id < 0 and match_key is not null and external_id is null)
  )
);
create unique index artists_external_idx on public.artists (source, external_id) where external_id is not null;
create unique index artists_match_key_idx on public.artists (match_key) where match_key is not null;

alter table public.tracks enable row level security;
alter table public.artists enable row level security;
create policy "public read" on public.tracks for select to anon, authenticated using (true);
create policy "public read" on public.artists for select to anon, authenticated using (true);
-- Explicit grants: hosted Supabase adds none by default (see AGENTS.md).
revoke all on public.tracks, public.artists from anon, authenticated;
grant select on public.tracks, public.artists to anon, authenticated;
grant select, insert, update on public.tracks, public.artists to service_role;
grant usage on sequence public.custom_track_id_seq, public.custom_artist_id_seq to service_role;

-- ---------------------------------------------------------------------------
-- Lists get a kind
-- ---------------------------------------------------------------------------

alter table public.lists add column kind text not null default 'albums' check (kind in ('albums', 'songs', 'artists'));
alter table public.list_items add column kind text not null default 'albums' check (kind in ('albums', 'songs', 'artists'));

alter table public.list_items drop constraint list_items_user_id_year_fkey;
alter table public.list_items drop constraint list_items_pkey;
alter table public.list_items drop constraint list_items_user_id_year_album_id_key;
alter table public.lists drop constraint lists_pkey;

alter table public.lists add primary key (user_id, year, kind);
alter table public.list_items add primary key (user_id, year, kind, rank);
alter table public.list_items add constraint list_items_list_fkey
  foreign key (user_id, year, kind) references public.lists (user_id, year, kind) on delete cascade;

alter table public.list_items
  alter column album_id drop not null,
  add column track_id bigint references public.tracks(id),
  add column artist_id bigint references public.artists(id),
  add constraint list_items_one_entry check (
    (kind = 'albums'  and album_id  is not null and track_id is null and artist_id is null)
    or (kind = 'songs'   and track_id  is not null and album_id is null and artist_id is null)
    or (kind = 'artists' and artist_id is not null and album_id is null and track_id is null)
  );
create unique index list_items_distinct_entry on public.list_items (user_id, year, kind, coalesce(album_id, track_id, artist_id));
create index list_items_track_idx on public.list_items (year, track_id) where track_id is not null;
create index list_items_artist_idx on public.list_items (year, artist_id) where artist_id is not null;

-- The album views stay album-only.
create or replace view public.album_ranking with (security_invoker = true) as
select li.year, li.album_id,
       sum(11 - li.rank)::int as points,
       count(*)::int as mentions,
       count(*) filter (where li.rank = 1)::int as firsts,
       round(avg(li.rank), 2) as avg_rank
from public.list_items li
where li.kind = 'albums'
group by li.year, li.album_id;

create or replace view public.affinity_edges with (security_invoker = true) as
select a.year, a.user_id as a, b.user_id as b, count(*)::int as shared,
       round(sum((11 - a.rank) * (11 - b.rank)) / 100.0, 2) as score
from public.list_items a
join public.list_items b
  on b.year = a.year and b.kind = 'albums' and b.album_id = a.album_id and a.user_id < b.user_id
where a.kind = 'albums'
group by a.year, a.user_id, b.user_id
having count(*) >= 2;

-- ---------------------------------------------------------------------------
-- Saving
-- ---------------------------------------------------------------------------

create function public.replace_list_kind(p_user uuid, p_year smallint, p_kind text, p_ids bigint[])
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_n int := coalesce(array_length(p_ids, 1), 0);
begin
  if p_kind not in ('albums', 'songs', 'artists') then
    raise exception 'unknown list kind %', p_kind using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
  if v_n not between 5 and 10 or (select count(distinct x) from unnest(p_ids) x) <> v_n then
    raise exception 'need 5 to 10 distinct entries' using errcode = '22023';
  end if;
  if (select count(*) from public.list_save_log where user_id = p_user and at > now() - interval '1 hour') >= 60 then
    raise exception 'too many saves, try again later' using errcode = '53400';
  end if;

  insert into public.lists (user_id, year, kind) values (p_user, p_year, p_kind)
  on conflict (user_id, year, kind) do update set updated_at = now();
  delete from public.list_items where user_id = p_user and year = p_year and kind = p_kind;
  insert into public.list_items (user_id, year, kind, rank, album_id, track_id, artist_id)
  select p_user, p_year, p_kind, ord::smallint,
         case when p_kind = 'albums' then id end,
         case when p_kind = 'songs' then id end,
         case when p_kind = 'artists' then id end
  from unnest(p_ids) with ordinality as t(id, ord);
  insert into public.list_save_log (user_id) values (p_user);
end $$;

-- The old entry point keeps working (albums), so the previous save-list deploy
-- doesn't break between the migration and the function deploy.
create or replace function public.replace_list(p_user uuid, p_year smallint, p_album_ids bigint[])
returns void
language sql security definer set search_path = '' as $$
  select public.replace_list_kind(p_user, p_year, 'albums', p_album_ids)
$$;

create function public.upsert_custom_track(p_user uuid, p_artist text, p_title text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_key text := public.album_match_key(p_artist, p_title); v_id bigint;
begin
  select id into v_id from public.tracks where match_key = v_key;
  if v_id is not null then return v_id; end if;
  insert into public.tracks (id, title, artist, source, match_key, created_by)
  values (nextval('public.custom_track_id_seq'), trim(p_title), trim(p_artist), 'custom', v_key, p_user)
  returning id into v_id;
  return v_id;
end $$;

create function public.upsert_custom_artist(p_user uuid, p_name text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_key text := trim(regexp_replace(lower(p_name), '[^[:alnum:]]+', ' ', 'g')); v_id bigint;
begin
  select id into v_id from public.artists where match_key = v_key;
  if v_id is not null then return v_id; end if;
  insert into public.artists (id, name, source, match_key, created_by)
  values (nextval('public.custom_artist_id_seq'), trim(p_name), 'custom', v_key, p_user)
  returning id into v_id;
  return v_id;
end $$;

create function public.upsert_mb_track(p_mbid text, p_title text, p_artist text, p_album text, p_date date, p_art text, p_url text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  select id into v_id from public.tracks where source = 'musicbrainz' and external_id = p_mbid;
  if v_id is not null then
    update public.tracks set title = left(p_title, 200), artist = left(p_artist, 200), album_title = p_album,
           release_date = p_date, artwork_base = p_art, url = p_url, fetched_at = now() where id = v_id;
    return v_id;
  end if;
  insert into public.tracks (id, title, artist, album_title, release_date, artwork_base, url, source, external_id)
  values (nextval('public.custom_track_id_seq'), left(p_title, 200), left(p_artist, 200), p_album, p_date, p_art, p_url, 'musicbrainz', p_mbid)
  returning id into v_id;
  return v_id;
end $$;

create function public.upsert_mb_artist(p_mbid text, p_name text, p_art text, p_url text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  select id into v_id from public.artists where source = 'musicbrainz' and external_id = p_mbid;
  if v_id is not null then
    update public.artists set name = left(p_name, 200), artwork_base = coalesce(p_art, artwork_base), url = p_url, fetched_at = now() where id = v_id;
    return v_id;
  end if;
  insert into public.artists (id, name, artwork_base, url, source, external_id)
  values (nextval('public.custom_artist_id_seq'), left(p_name, 200), p_art, p_url, 'musicbrainz', p_mbid)
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.replace_list_kind(uuid, smallint, text, bigint[]),
  public.upsert_custom_track(uuid, text, text), public.upsert_custom_artist(uuid, text),
  public.upsert_mb_track(text, text, text, text, date, text, text), public.upsert_mb_artist(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.replace_list_kind(uuid, smallint, text, bigint[]),
  public.upsert_custom_track(uuid, text, text), public.upsert_custom_artist(uuid, text),
  public.upsert_mb_track(text, text, text, text, date, text, text), public.upsert_mb_artist(text, text, text, text)
  to service_role;

-- invite_preview shows the inviter's #1 album; with several lists per member,
-- rank 1 exists once per kind, so pin it to albums.
create or replace function public.invite_preview(p_code text, p_year smallint)
returns table (handle text, album_id bigint, title text, artist text, artwork_base text)
language sql stable security definer set search_path = '' as $$
  select p.handle::text, a.id, a.title, a.artist, a.artwork_base
  from public.invites i
  join public.profiles p on p.id = i.owner_id
  left join public.list_items li on li.user_id = p.id and li.year = p_year and li.kind = 'albums' and li.rank = 1
  left join public.albums a on a.id = li.album_id
  where i.code = upper(trim(p_code))
$$;
