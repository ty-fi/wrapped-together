-- Wrapped Together changes:
--  1. Lists of 5–10 albums (was exactly 10)
--  2. Custom albums for releases Apple Music doesn't have
--  3. Beta tools: client error log and feedback
--  4. WXYC semantic-index cache for artist-level taste similarity

-- ---------------------------------------------------------------------------
-- 1 + 2. Albums: custom entries, and lists of 5–10
-- ---------------------------------------------------------------------------

-- Custom albums get negative ids so they never collide with iTunes collectionIds.
create sequence public.custom_album_id_seq as bigint increment by -1 start with -1 maxvalue -1;

alter table public.albums
  add column source text not null default 'apple' check (source in ('apple', 'custom')),
  add column match_key text,               -- normalised "artist|title" for custom albums
  add column created_by uuid references public.profiles(id) on delete set null,
  alter column artwork_base drop not null;

alter table public.albums
  add constraint albums_custom_shape check (
    (source = 'apple' and id > 0 and artwork_base is not null and match_key is null)
    or (source = 'custom' and id < 0 and match_key is not null)
  ),
  add constraint albums_text_length check (char_length(title) between 1 and 200 and char_length(artist) between 1 and 200);

create unique index albums_match_key_idx on public.albums (match_key) where match_key is not null;

-- Same normalisation as the client: lower-case, strip punctuation, collapse spaces.
create function public.album_match_key(p_artist text, p_title text) returns text
language sql immutable set search_path = '' as $$
  select trim(regexp_replace(lower(p_artist), '[^[:alnum:]]+', ' ', 'g'))
      || '|'
      || trim(regexp_replace(lower(p_title), '[^[:alnum:]]+', ' ', 'g'))
$$;

-- Find or create a custom album; two people typing the same album share one row.
create function public.upsert_custom_album(p_user uuid, p_artist text, p_title text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_key text := public.album_match_key(p_artist, p_title);
  v_id bigint;
begin
  if char_length(trim(p_artist)) not between 1 and 200 or char_length(trim(p_title)) not between 1 and 200 then
    raise exception 'artist and title must be 1–200 characters' using errcode = '22023';
  end if;
  select id into v_id from public.albums where match_key = v_key;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.albums (id, title, artist, artwork_base, source, match_key, created_by)
  values (nextval('public.custom_album_id_seq'), trim(p_title), trim(p_artist), null, 'custom', v_key, p_user)
  on conflict (match_key) where match_key is not null do update set match_key = excluded.match_key
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.upsert_custom_album(uuid, text, text) from public, anon, authenticated;
grant execute on function public.upsert_custom_album(uuid, text, text) to service_role;

-- Lists may now hold 5–10 albums.
create or replace function public.replace_list(p_user uuid, p_year smallint, p_album_ids bigint[])
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_n int := coalesce(array_length(p_album_ids, 1), 0);
begin
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
  if v_n not between 5 and 10
     or (select count(distinct x) from unnest(p_album_ids) x) <> v_n then
    raise exception 'need 5 to 10 distinct albums' using errcode = '22023';
  end if;
  if (select count(*) from public.list_save_log
      where user_id = p_user and at > now() - interval '1 hour') >= 30 then
    raise exception 'too many saves, try again later' using errcode = '53400';
  end if;

  insert into public.lists (user_id, year) values (p_user, p_year)
  on conflict (user_id, year) do update set updated_at = now();
  delete from public.list_items where user_id = p_user and year = p_year;
  insert into public.list_items (user_id, year, rank, album_id)
  select p_user, p_year, ord::smallint, id
  from unnest(p_album_ids) with ordinality as t(id, ord);
  insert into public.list_save_log (user_id) values (p_user);
end $$;
revoke execute on function public.replace_list(uuid, smallint, bigint[]) from public, anon, authenticated;
grant execute on function public.replace_list(uuid, smallint, bigint[]) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Beta tools
-- ---------------------------------------------------------------------------

create table public.client_errors (
  id         bigint generated always as identity primary key,
  user_id    uuid,
  message    text not null,
  stack      text,
  url        text,
  user_agent text,
  at         timestamptz not null default now()
);

create table public.feedback (
  id      bigint generated always as identity primary key,
  user_id uuid,
  handle  text,
  body    text not null,
  contact text,
  url     text,
  at      timestamptz not null default now()
);

alter table public.client_errors enable row level security;
alter table public.feedback enable row level security;
-- No policies: written only through the functions below, read by the owner via SQL.
revoke all on public.client_errors, public.feedback from anon, authenticated;

create function public.log_client_error(p_message text, p_stack text, p_url text, p_user_agent text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Cheap flood guard: at most 200 rows a minute across everyone.
  if (select count(*) from public.client_errors where at > now() - interval '1 minute') >= 200 then
    return;
  end if;
  insert into public.client_errors (user_id, message, stack, url, user_agent)
  values (auth.uid(), left(coalesce(p_message, ''), 1000), left(p_stack, 4000), left(p_url, 500), left(p_user_agent, 300));
end $$;

create function public.submit_feedback(p_body text, p_contact text, p_url text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if char_length(trim(coalesce(p_body, ''))) not between 1 and 4000 then
    raise exception 'feedback must be 1–4000 characters' using errcode = '22023';
  end if;
  if (select count(*) from public.feedback where at > now() - interval '1 minute') >= 30 then
    raise exception 'too much feedback right now, try again in a minute' using errcode = '53400';
  end if;
  insert into public.feedback (user_id, handle, body, contact, url)
  values (auth.uid(), (select handle::text from public.profiles where id = auth.uid()),
          trim(p_body), left(trim(p_contact), 200), left(p_url, 500));
end $$;

grant execute on function public.log_client_error(text, text, text, text) to anon, authenticated;
grant execute on function public.submit_feedback(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. WXYC semantic index cache (https://github.com/WXYC/semantic-index)
-- ---------------------------------------------------------------------------

-- One row per artist name as it appears on albums. neighbors: [{"id": int, "w": 0..1}]
-- from the WXYC Graph API's djTransition edges; community: its Louvain community.
create table public.artist_wxyc (
  artist_key text primary key,             -- lower(trim(artist))
  wxyc_id    int,                          -- null: no confident match in the WXYC graph
  name       text,
  community  int,
  neighbors  jsonb not null default '[]',
  fetched_at timestamptz not null default now()
);
alter table public.artist_wxyc enable row level security;
create policy "public read" on public.artist_wxyc for select to anon, authenticated using (true);
grant select on public.artist_wxyc to anon, authenticated;
grant select, insert, update on public.artist_wxyc to service_role;

-- service_role writes custom albums through upsert_custom_album (definer) and reads
-- them back in save-list.
grant usage on sequence public.custom_album_id_seq to service_role;
