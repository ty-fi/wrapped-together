-- Reference snapshot of production's public schema. READ-ONLY: never apply this file.
-- Source of truth is supabase/migrations/. Refresh with scripts/schema/refresh.sh
-- after each migration push. Generated 2026-12-07T01:46Z.




SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "public"."admin_connections"() RETURNS TABLE("a" "uuid", "b" "uuid", "added_by" "uuid", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query select c.a, c.b, c.added_by, c.created_at from public.connections c order by c.created_at desc;
end $$;


ALTER FUNCTION "public"."admin_connections"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_remove_profile"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_parent uuid;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select referred_by into v_parent from public.profiles where id = p_id;
  if v_parent is null then
    raise exception 'cannot remove the root' using errcode = '42501';
  end if;
  update public.profiles set referred_by = v_parent where referred_by = p_id;
  delete from public.profiles where id = p_id;
end $$;


ALTER FUNCTION "public"."admin_remove_profile"("p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_set_connection"("p_a" "uuid", "p_b" "uuid", "p_on" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_uid uuid := auth.uid();
  v_a uuid := least(p_a, p_b);
  v_b uuid := greatest(p_a, p_b);
begin
  if not coalesce((select is_admin from public.profiles where id = v_uid), false) then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_a is null or p_b is null or p_a = p_b then
    raise exception 'cannot connect someone to themselves' using errcode = '22023';
  end if;
  if (select count(*) from public.profiles where id in (p_a, p_b)) <> 2 then
    raise exception 'no such member' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.profiles
    where (id = p_a and referred_by = p_b) or (id = p_b and referred_by = p_a)
  ) then
    raise exception 'invites are already connected' using errcode = '22023';
  end if;
  if p_on then
    insert into public.connections (a, b, added_by) values (v_a, v_b, v_uid) on conflict (a, b) do nothing;
  else
    delete from public.connections where a = v_a and b = v_b;
  end if;
end $$;


ALTER FUNCTION "public"."admin_set_connection"("p_a" "uuid", "p_b" "uuid", "p_on" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."album_match_key"("p_artist" "text", "p_title" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select trim(regexp_replace(lower(p_artist), '[^[:alnum:]]+', ' ', 'g'))
      || '|'
      || trim(regexp_replace(lower(p_title), '[^[:alnum:]]+', ' ', 'g'))
$$;


ALTER FUNCTION "public"."album_match_key"("p_artist" "text", "p_title" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."claim_invite_sends"("p_sender" "uuid", "p_hashes" "text"[]) RETURNS "text"[]
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  member_left int;
  site_left   int;
  fresh       text[];
  accepted    text[];
begin
  if p_hashes is null or cardinality(p_hashes) = 0 then
    return '{}';
  end if;
  -- One claimer at a time, so two quick sends can't both slip under a limit.
  perform pg_advisory_xact_lock(hashtext('claim_invite_sends'));

  member_left := 10 - (select count(*) from public.invite_emails
                       where sender = p_sender and at > now() - interval '24 hours');
  site_left   := 60 - (select count(*) from public.invite_emails
                       where at > now() - interval '24 hours');
  if least(member_left, site_left) <= 0 then
    raise exception 'invite limit reached' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(h order by ord), '{}') into fresh
  from (select distinct on (h) h, ord
        from unnest(p_hashes) with ordinality as t(h, ord)
        order by h, ord) d
  where not exists (
    select 1 from public.invite_emails e
    where e.sender = p_sender and e.recipient_hash = d.h and e.at > now() - interval '7 days');

  accepted := fresh[1:least(member_left, site_left)];
  insert into public.invite_emails (sender, recipient_hash)
  select p_sender, h from unnest(accepted) as h;
  return accepted;
end $$;


ALTER FUNCTION "public"."claim_invite_sends"("p_sender" "uuid", "p_hashes" "text"[]) OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "handle" "extensions"."citext" NOT NULL,
    "referred_by" "uuid",
    "is_admin" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "links" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    CONSTRAINT "profiles_handle_check" CHECK ((("handle")::"text" ~ '^[a-z0-9_]{2,20}$'::"text")),
    CONSTRAINT "profiles_links_check" CHECK (("jsonb_typeof"("links") = 'object'::"text"))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."claim_profile"("p_handle" "text", "p_invite_code" "text") RETURNS "public"."profiles"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_uid uuid := auth.uid();
  v_parent uuid;
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'profile already exists' using errcode = '23505';
  end if;
  select owner_id into v_parent from public.invites where code = upper(trim(p_invite_code));
  if v_parent is null then
    raise exception 'invalid invite code' using errcode = 'P0002';
  end if;
  insert into public.profiles (id, handle, referred_by)
  values (v_uid, lower(trim(p_handle)), v_parent)
  returning * into v_profile;
  perform public.issue_invite(v_uid);
  return v_profile;
end $$;


ALTER FUNCTION "public"."claim_profile"("p_handle" "text", "p_invite_code" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."claim_root"("p_handle" "text") RETURNS "public"."profiles"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(auth.jwt() ->> 'email');
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if v_email is distinct from (select lower(value) from public.app_settings where key = 'root_email') then
    raise exception 'not the owner' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where referred_by is null) then
    raise exception 'root already claimed' using errcode = '23505';
  end if;
  insert into public.profiles (id, handle, referred_by, is_admin)
  values (v_uid, lower(trim(p_handle)), null, true)
  returning * into v_profile;
  perform public.issue_invite(v_uid);
  return v_profile;
end $$;


ALTER FUNCTION "public"."claim_root"("p_handle" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."gen_invite_code"() RETURNS "text"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(b, i) % 32) + 1, 1), '')
  from extensions.gen_random_bytes(8) as b, generate_series(0, 7) as i
$$;


ALTER FUNCTION "public"."gen_invite_code"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."invite_preview"("p_code" "text", "p_year" smallint) RETURNS TABLE("handle" "text", "kind" "text", "album_id" bigint, "title" "text", "artist" "text", "artwork_base" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select p.handle::text, top.kind, top.id, top.title, top.artist, top.artwork_base
  from public.invites i
  join public.profiles p on p.id = i.owner_id
  left join lateral (
    select li.kind::text as kind,
           coalesce(ar.id, t.id, a.id) as id,
           coalesce(ar.name, t.title, a.title) as title,
           coalesce(t.artist, a.artist, '') as artist,
           coalesce(ar.artwork_base, t.artwork_base, a.artwork_base) as artwork_base
    from public.list_items li
    left join public.artists ar on ar.id = li.artist_id
    left join public.tracks t on t.id = li.track_id
    left join public.albums a on a.id = li.album_id
    where li.user_id = p.id and li.year = p_year and li.rank = 1
    order by case li.kind when 'artists' then 0 when 'songs' then 1 else 2 end
    limit 1
  ) top on true
  where i.code = upper(trim(p_code))
$$;


ALTER FUNCTION "public"."invite_preview"("p_code" "text", "p_year" smallint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."issue_invite"("p_owner" "uuid") RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare v_code text;
begin
  loop
    v_code := public.gen_invite_code();
    begin
      insert into public.invites (code, owner_id) values (v_code, p_owner);
      return v_code;
    exception when unique_violation then
      if exists (select 1 from public.invites where owner_id = p_owner) then
        return (select code from public.invites where owner_id = p_owner);
      end if;
    end;
  end loop;
end $$;


ALTER FUNCTION "public"."issue_invite"("p_owner" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_client_error"("p_message" "text", "p_stack" "text", "p_url" "text", "p_user_agent" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  -- Cheap flood guard: at most 200 rows a minute across everyone.
  if (select count(*) from public.client_errors where at > now() - interval '1 minute') >= 200 then
    return;
  end if;
  insert into public.client_errors (user_id, message, stack, url, user_agent)
  values (auth.uid(), left(coalesce(p_message, ''), 1000), left(p_stack, 4000), left(p_url, 500), left(p_user_agent, 300));
end $$;


ALTER FUNCTION "public"."log_client_error"("p_message" "text", "p_stack" "text", "p_url" "text", "p_user_agent" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."replace_list"("p_user" "uuid", "p_year" smallint, "p_album_ids" bigint[]) RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select public.replace_list_kind(p_user, p_year, 'albums', p_album_ids)
$$;


ALTER FUNCTION "public"."replace_list"("p_user" "uuid", "p_year" smallint, "p_album_ids" bigint[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."replace_list_kind"("p_user" "uuid", "p_year" smallint, "p_kind" "text", "p_ids" bigint[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."replace_list_kind"("p_user" "uuid", "p_year" smallint, "p_kind" "text", "p_ids" bigint[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_connection"("p_other" "uuid", "p_on" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_uid uuid := auth.uid();
  v_a uuid;
  v_b uuid;
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if p_other is null or p_other = v_uid then
    raise exception 'cannot connect to yourself' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_other) then
    raise exception 'no such member' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.profiles
    where (id = v_uid and referred_by = p_other) or (id = p_other and referred_by = v_uid)
  ) then
    raise exception 'invites are already connected' using errcode = '22023';
  end if;
  v_a := least(v_uid, p_other);
  v_b := greatest(v_uid, p_other);
  if p_on then
    insert into public.connections (a, b, added_by) values (v_a, v_b, v_uid) on conflict (a, b) do nothing;
  else
    delete from public.connections where a = v_a and b = v_b;
  end if;
end $$;


ALTER FUNCTION "public"."set_connection"("p_other" "uuid", "p_on" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_profile_links"("p_links" "jsonb") RETURNS "public"."profiles"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_uid uuid := auth.uid();
  v_clean jsonb := '{}'::jsonb;
  v_key text;
  v_val text;
  v_profile public.profiles;
  patterns constant jsonb := jsonb_build_object(
    'instagram', '^[A-Za-z0-9._]{1,30}$',
    'bluesky',   '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$',
    'lastfm',    '^[A-Za-z][A-Za-z0-9_-]{1,14}$',
    'rym',       '^[A-Za-z0-9_]{1,30}$',
    'bandcamp',  '^[A-Za-z0-9_-]{1,40}$',
    'website',   '^https://[^\s<>"'']{4,200}$'
  );
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if jsonb_typeof(p_links) <> 'object' then
    raise exception 'links must be an object' using errcode = '22023';
  end if;
  for v_key, v_val in select key, value #>> '{}' from jsonb_each(p_links) loop
    if not patterns ? v_key then
      raise exception 'unknown link: %', v_key using errcode = '22023';
    end if;
    v_val := trim(coalesce(v_val, ''));
    continue when v_val = '';                       -- empty = remove
    if v_val !~ (patterns ->> v_key) then
      raise exception 'that % doesn''t look right', v_key using errcode = '22023';
    end if;
    v_clean := v_clean || jsonb_build_object(v_key, v_val);
  end loop;
  update public.profiles set links = v_clean where id = v_uid returning * into v_profile;
  if v_profile.id is null then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
  return v_profile;
end $_$;


ALTER FUNCTION "public"."set_profile_links"("p_links" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_feedback"("p_body" "text", "p_contact" "text", "p_url" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."submit_feedback"("p_body" "text", "p_contact" "text", "p_url" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_album_colors"("p_album_id" bigint, "p_colors" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if jsonb_typeof(p_colors) <> 'array'
     or jsonb_array_length(p_colors) not between 1 and 5
     or exists (
       select 1 from jsonb_array_elements(p_colors) c
       where jsonb_typeof(c -> 'l') <> 'number'
          or jsonb_typeof(c -> 'c') <> 'number'
          or jsonb_typeof(c -> 'h') <> 'number'
          or (c ->> 'l')::numeric not between 0 and 1
          or (c ->> 'c')::numeric not between 0 and 0.5
          or (c ->> 'h')::numeric not between 0 and 360
          or (select count(*) from jsonb_object_keys(c)) <> 3
     ) then
    raise exception 'bad colors' using errcode = '22023';
  end if;
  update public.albums set colors = p_colors where id = p_album_id and colors is null;
end $$;


ALTER FUNCTION "public"."update_album_colors"("p_album_id" bigint, "p_colors" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_custom_album"("p_user" "uuid", "p_artist" "text", "p_title" "text") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."upsert_custom_album"("p_user" "uuid", "p_artist" "text", "p_title" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_custom_artist"("p_user" "uuid", "p_name" "text") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_key text := trim(regexp_replace(lower(p_name), '[^[:alnum:]]+', ' ', 'g')); v_id bigint;
begin
  select id into v_id from public.artists where match_key = v_key;
  if v_id is not null then return v_id; end if;
  insert into public.artists (id, name, source, match_key, created_by)
  values (nextval('public.custom_artist_id_seq'), trim(p_name), 'custom', v_key, p_user)
  returning id into v_id;
  return v_id;
end $$;


ALTER FUNCTION "public"."upsert_custom_artist"("p_user" "uuid", "p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_custom_track"("p_user" "uuid", "p_artist" "text", "p_title" "text") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_key text := public.album_match_key(p_artist, p_title); v_id bigint;
begin
  select id into v_id from public.tracks where match_key = v_key;
  if v_id is not null then return v_id; end if;
  insert into public.tracks (id, title, artist, source, match_key, created_by)
  values (nextval('public.custom_track_id_seq'), trim(p_title), trim(p_artist), 'custom', v_key, p_user)
  returning id into v_id;
  return v_id;
end $$;


ALTER FUNCTION "public"."upsert_custom_track"("p_user" "uuid", "p_artist" "text", "p_title" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_external_album"("p_source" "text", "p_external_id" "text", "p_title" "text", "p_artist" "text", "p_release_date" "date", "p_artwork_base" "text", "p_url" "text") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_id bigint;
begin
  if p_source <> 'musicbrainz' then
    raise exception 'unknown source %', p_source using errcode = '22023';
  end if;
  select id into v_id from public.albums where source = p_source and external_id = p_external_id;
  if v_id is not null then
    -- Refresh what the catalogue says now (titles get corrected, art gets added).
    update public.albums
       set title = left(p_title, 200), artist = left(p_artist, 200), release_date = p_release_date,
           artwork_base = p_artwork_base, apple_url = p_url, fetched_at = now()
     where id = v_id;
    return v_id;
  end if;
  insert into public.albums (id, title, artist, release_date, artwork_base, apple_url, source, external_id)
  values (nextval('public.custom_album_id_seq'), left(p_title, 200), left(p_artist, 200), p_release_date,
          p_artwork_base, p_url, p_source, p_external_id)
  returning id into v_id;
  return v_id;
end $$;


ALTER FUNCTION "public"."upsert_external_album"("p_source" "text", "p_external_id" "text", "p_title" "text", "p_artist" "text", "p_release_date" "date", "p_artwork_base" "text", "p_url" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_mb_artist"("p_mbid" "text", "p_name" "text", "p_art" "text", "p_url" "text") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."upsert_mb_artist"("p_mbid" "text", "p_name" "text", "p_art" "text", "p_url" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_mb_track"("p_mbid" "text", "p_title" "text", "p_artist" "text", "p_album" "text", "p_date" "date", "p_art" "text", "p_url" "text") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."upsert_mb_track"("p_mbid" "text", "p_title" "text", "p_artist" "text", "p_album" "text", "p_date" "date", "p_art" "text", "p_url" "text") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."list_items" (
    "user_id" "uuid" NOT NULL,
    "year" smallint NOT NULL,
    "rank" smallint NOT NULL,
    "album_id" bigint,
    "kind" "text" DEFAULT 'albums'::"text" NOT NULL,
    "track_id" bigint,
    "artist_id" bigint,
    CONSTRAINT "list_items_kind_check" CHECK (("kind" = ANY (ARRAY['albums'::"text", 'songs'::"text", 'artists'::"text"]))),
    CONSTRAINT "list_items_one_entry" CHECK (((("kind" = 'albums'::"text") AND ("album_id" IS NOT NULL) AND ("track_id" IS NULL) AND ("artist_id" IS NULL)) OR (("kind" = 'songs'::"text") AND ("track_id" IS NOT NULL) AND ("album_id" IS NULL) AND ("artist_id" IS NULL)) OR (("kind" = 'artists'::"text") AND ("artist_id" IS NOT NULL) AND ("album_id" IS NULL) AND ("track_id" IS NULL)))),
    CONSTRAINT "list_items_rank_check" CHECK ((("rank" >= 1) AND ("rank" <= 10)))
);


ALTER TABLE "public"."list_items" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."affinity_edges" WITH ("security_invoker"='true') AS
 SELECT "a"."year",
    "a"."user_id" AS "a",
    "b"."user_id" AS "b",
    ("count"(*))::integer AS "shared",
    "round"((("sum"(((11 - "a"."rank") * (11 - "b"."rank"))))::numeric / 100.0), 2) AS "score"
   FROM ("public"."list_items" "a"
     JOIN "public"."list_items" "b" ON ((("b"."year" = "a"."year") AND ("b"."kind" = 'albums'::"text") AND ("b"."album_id" = "a"."album_id") AND ("a"."user_id" < "b"."user_id"))))
  WHERE ("a"."kind" = 'albums'::"text")
  GROUP BY "a"."year", "a"."user_id", "b"."user_id"
 HAVING ("count"(*) >= 2);


ALTER VIEW "public"."affinity_edges" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."album_ranking" WITH ("security_invoker"='true') AS
 SELECT "year",
    "album_id",
    ("sum"((11 - "rank")))::integer AS "points",
    ("count"(*))::integer AS "mentions",
    ("count"(*) FILTER (WHERE ("rank" = 1)))::integer AS "firsts",
    "round"("avg"("rank"), 2) AS "avg_rank"
   FROM "public"."list_items" "li"
  WHERE ("kind" = 'albums'::"text")
  GROUP BY "year", "album_id";


ALTER VIEW "public"."album_ranking" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."albums" (
    "id" bigint NOT NULL,
    "title" "text" NOT NULL,
    "artist" "text" NOT NULL,
    "release_date" "date",
    "artwork_base" "text",
    "apple_url" "text",
    "colors" "jsonb",
    "fetched_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "source" "text" DEFAULT 'apple'::"text" NOT NULL,
    "match_key" "text",
    "created_by" "uuid",
    "external_id" "text",
    CONSTRAINT "albums_source_check" CHECK (("source" = ANY (ARRAY['apple'::"text", 'custom'::"text", 'musicbrainz'::"text"]))),
    CONSTRAINT "albums_source_shape" CHECK (((("source" = 'apple'::"text") AND ("id" > 0) AND ("artwork_base" IS NOT NULL) AND ("match_key" IS NULL) AND ("external_id" IS NULL)) OR (("source" = 'custom'::"text") AND ("id" < 0) AND ("match_key" IS NOT NULL) AND ("external_id" IS NULL)) OR (("source" = 'musicbrainz'::"text") AND ("id" < 0) AND ("match_key" IS NULL) AND ("external_id" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::"text")))),
    CONSTRAINT "albums_text_length" CHECK (((("char_length"("title") >= 1) AND ("char_length"("title") <= 200)) AND (("char_length"("artist") >= 1) AND ("char_length"("artist") <= 200))))
);


ALTER TABLE "public"."albums" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."app_settings" (
    "key" "text" NOT NULL,
    "value" "text" NOT NULL
);


ALTER TABLE "public"."app_settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."artist_ids" (
    "artist_key" "text" NOT NULL,
    "name" "text" NOT NULL,
    "apple_id" bigint,
    "mbid" "uuid",
    "discogs_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
    "match_method" "text" DEFAULT 'none'::"text" NOT NULL,
    "match_confidence" real,
    "checked_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "artist_ids_match_confidence_check" CHECK ((("match_confidence" >= (0)::double precision) AND ("match_confidence" <= (1)::double precision))),
    CONSTRAINT "artist_ids_match_method_check" CHECK (("match_method" = ANY (ARRAY['picked'::"text", 'id-link'::"text", 'catalogue'::"text", 'heuristic'::"text", 'manual'::"text", 'none'::"text"])))
);


ALTER TABLE "public"."artist_ids" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."artist_map_runs" (
    "id" bigint NOT NULL,
    "kind" "text" NOT NULL,
    "at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "artists" integer,
    "pairs" integer,
    "ok" boolean DEFAULT false NOT NULL,
    "note" "text",
    CONSTRAINT "artist_map_runs_kind_check" CHECK (("kind" = ANY (ARRAY['daily'::"text", 'monthly'::"text"])))
);


ALTER TABLE "public"."artist_map_runs" OWNER TO "postgres";


ALTER TABLE "public"."artist_map_runs" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."artist_map_runs_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."artist_signals" (
    "artist_key" "text" NOT NULL,
    "lb_neighbours" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "lb_fetched_at" timestamp with time zone,
    "styles" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "labels" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "people" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "names" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "discogs_fetched_at" timestamp with time zone
);


ALTER TABLE "public"."artist_signals" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."artist_similarity" (
    "a" "text" NOT NULL,
    "b" "text" NOT NULL,
    "score" real NOT NULL,
    "listening" real,
    "style" real,
    "labels" real,
    "credits" real,
    "hops" smallint,
    "why" "jsonb",
    "run_id" bigint NOT NULL,
    CONSTRAINT "artist_similarity_check" CHECK (("a" < "b")),
    CONSTRAINT "artist_similarity_score_check" CHECK ((("score" >= (0)::double precision) AND ("score" <= (1)::double precision)))
);


ALTER TABLE "public"."artist_similarity" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."artists" (
    "id" bigint NOT NULL,
    "name" "text" NOT NULL,
    "artwork_base" "text",
    "url" "text",
    "source" "text" DEFAULT 'apple'::"text" NOT NULL,
    "external_id" "text",
    "match_key" "text",
    "created_by" "uuid",
    "fetched_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "artists_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 200))),
    CONSTRAINT "artists_source_check" CHECK (("source" = ANY (ARRAY['apple'::"text", 'musicbrainz'::"text", 'custom'::"text"]))),
    CONSTRAINT "artists_source_shape" CHECK (((("source" = 'apple'::"text") AND ("id" > 0) AND ("external_id" IS NULL) AND ("match_key" IS NULL)) OR (("source" = 'musicbrainz'::"text") AND ("id" < 0) AND ("match_key" IS NULL) AND ("external_id" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::"text")) OR (("source" = 'custom'::"text") AND ("id" < 0) AND ("match_key" IS NOT NULL) AND ("external_id" IS NULL))))
);


ALTER TABLE "public"."artists" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."client_errors" (
    "id" bigint NOT NULL,
    "user_id" "uuid",
    "message" "text" NOT NULL,
    "stack" "text",
    "url" "text",
    "user_agent" "text",
    "at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."client_errors" OWNER TO "postgres";


ALTER TABLE "public"."client_errors" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."client_errors_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."connections" (
    "a" "uuid" NOT NULL,
    "b" "uuid" NOT NULL,
    "added_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "connections_ordered" CHECK (("a" < "b"))
);


ALTER TABLE "public"."connections" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."custom_album_id_seq"
    START WITH -1
    INCREMENT BY -1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."custom_album_id_seq" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."custom_artist_id_seq"
    START WITH -1
    INCREMENT BY -1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."custom_artist_id_seq" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."custom_track_id_seq"
    START WITH -1
    INCREMENT BY -1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."custom_track_id_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."feedback" (
    "id" bigint NOT NULL,
    "user_id" "uuid",
    "handle" "text",
    "body" "text" NOT NULL,
    "contact" "text",
    "url" "text",
    "at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."feedback" OWNER TO "postgres";


ALTER TABLE "public"."feedback" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."feedback_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."invite_emails" (
    "id" bigint NOT NULL,
    "sender" "uuid" NOT NULL,
    "recipient_hash" "text" NOT NULL,
    "at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "invite_emails_recipient_hash_check" CHECK (("recipient_hash" ~ '^[0-9a-f]{64}$'::"text"))
);


ALTER TABLE "public"."invite_emails" OWNER TO "postgres";


ALTER TABLE "public"."invite_emails" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."invite_emails_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."invites" (
    "code" "text" NOT NULL,
    "owner_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "invites_code_check" CHECK (("code" ~ '^[0-9A-HJKMNP-TV-Z]{8}$'::"text"))
);


ALTER TABLE "public"."invites" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."list_save_log" (
    "user_id" "uuid" NOT NULL,
    "at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."list_save_log" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."lists" (
    "user_id" "uuid" NOT NULL,
    "year" smallint NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "kind" "text" DEFAULT 'albums'::"text" NOT NULL,
    CONSTRAINT "lists_kind_check" CHECK (("kind" = ANY (ARRAY['albums'::"text", 'songs'::"text", 'artists'::"text"]))),
    CONSTRAINT "lists_year_check" CHECK ((("year" >= 2000) AND ("year" <= 2100)))
);


ALTER TABLE "public"."lists" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."referral_edges" WITH ("security_invoker"='true') AS
 SELECT "id" AS "child",
    "referred_by" AS "parent"
   FROM "public"."profiles"
  WHERE ("referred_by" IS NOT NULL);


ALTER VIEW "public"."referral_edges" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tracks" (
    "id" bigint NOT NULL,
    "title" "text" NOT NULL,
    "artist" "text" NOT NULL,
    "album_title" "text",
    "release_date" "date",
    "artwork_base" "text",
    "url" "text",
    "source" "text" DEFAULT 'apple'::"text" NOT NULL,
    "external_id" "text",
    "match_key" "text",
    "created_by" "uuid",
    "fetched_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "tracks_artist_check" CHECK ((("char_length"("artist") >= 1) AND ("char_length"("artist") <= 200))),
    CONSTRAINT "tracks_source_check" CHECK (("source" = ANY (ARRAY['apple'::"text", 'musicbrainz'::"text", 'custom'::"text"]))),
    CONSTRAINT "tracks_source_shape" CHECK (((("source" = 'apple'::"text") AND ("id" > 0) AND ("external_id" IS NULL) AND ("match_key" IS NULL)) OR (("source" = 'musicbrainz'::"text") AND ("id" < 0) AND ("match_key" IS NULL) AND ("external_id" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::"text")) OR (("source" = 'custom'::"text") AND ("id" < 0) AND ("match_key" IS NOT NULL) AND ("external_id" IS NULL)))),
    CONSTRAINT "tracks_title_check" CHECK ((("char_length"("title") >= 1) AND ("char_length"("title") <= 200)))
);


ALTER TABLE "public"."tracks" OWNER TO "postgres";


ALTER TABLE ONLY "public"."albums"
    ADD CONSTRAINT "albums_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."app_settings"
    ADD CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."artist_ids"
    ADD CONSTRAINT "artist_ids_pkey" PRIMARY KEY ("artist_key");



ALTER TABLE ONLY "public"."artist_map_runs"
    ADD CONSTRAINT "artist_map_runs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."artist_signals"
    ADD CONSTRAINT "artist_signals_pkey" PRIMARY KEY ("artist_key");



ALTER TABLE ONLY "public"."artist_similarity"
    ADD CONSTRAINT "artist_similarity_pkey" PRIMARY KEY ("a", "b");



ALTER TABLE ONLY "public"."artists"
    ADD CONSTRAINT "artists_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."client_errors"
    ADD CONSTRAINT "client_errors_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."connections"
    ADD CONSTRAINT "connections_pkey" PRIMARY KEY ("a", "b");



ALTER TABLE ONLY "public"."feedback"
    ADD CONSTRAINT "feedback_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invite_emails"
    ADD CONSTRAINT "invite_emails_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invites"
    ADD CONSTRAINT "invites_owner_id_key" UNIQUE ("owner_id");



ALTER TABLE ONLY "public"."invites"
    ADD CONSTRAINT "invites_pkey" PRIMARY KEY ("code");



ALTER TABLE ONLY "public"."list_items"
    ADD CONSTRAINT "list_items_pkey" PRIMARY KEY ("user_id", "year", "kind", "rank");



ALTER TABLE ONLY "public"."lists"
    ADD CONSTRAINT "lists_pkey" PRIMARY KEY ("user_id", "year", "kind");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_handle_key" UNIQUE ("handle");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tracks"
    ADD CONSTRAINT "tracks_pkey" PRIMARY KEY ("id");



CREATE UNIQUE INDEX "albums_external_idx" ON "public"."albums" USING "btree" ("source", "external_id") WHERE ("external_id" IS NOT NULL);



CREATE UNIQUE INDEX "albums_match_key_idx" ON "public"."albums" USING "btree" ("match_key") WHERE ("match_key" IS NOT NULL);



CREATE INDEX "artist_similarity_b_idx" ON "public"."artist_similarity" USING "btree" ("b");



CREATE UNIQUE INDEX "artists_external_idx" ON "public"."artists" USING "btree" ("source", "external_id") WHERE ("external_id" IS NOT NULL);



CREATE UNIQUE INDEX "artists_match_key_idx" ON "public"."artists" USING "btree" ("match_key") WHERE ("match_key" IS NOT NULL);



CREATE INDEX "connections_b_idx" ON "public"."connections" USING "btree" ("b");



CREATE INDEX "invite_emails_at_idx" ON "public"."invite_emails" USING "btree" ("at" DESC);



CREATE INDEX "invite_emails_sender_at_idx" ON "public"."invite_emails" USING "btree" ("sender", "at" DESC);



CREATE INDEX "list_items_album_idx" ON "public"."list_items" USING "btree" ("year", "album_id");



CREATE INDEX "list_items_artist_idx" ON "public"."list_items" USING "btree" ("year", "artist_id") WHERE ("artist_id" IS NOT NULL);



CREATE UNIQUE INDEX "list_items_distinct_entry" ON "public"."list_items" USING "btree" ("user_id", "year", "kind", COALESCE("album_id", "track_id", "artist_id"));



CREATE INDEX "list_items_track_idx" ON "public"."list_items" USING "btree" ("year", "track_id") WHERE ("track_id" IS NOT NULL);



CREATE INDEX "list_save_log_idx" ON "public"."list_save_log" USING "btree" ("user_id", "at" DESC);



CREATE INDEX "profiles_referred_by_idx" ON "public"."profiles" USING "btree" ("referred_by");



CREATE UNIQUE INDEX "tracks_external_idx" ON "public"."tracks" USING "btree" ("source", "external_id") WHERE ("external_id" IS NOT NULL);



CREATE UNIQUE INDEX "tracks_match_key_idx" ON "public"."tracks" USING "btree" ("match_key") WHERE ("match_key" IS NOT NULL);



ALTER TABLE ONLY "public"."albums"
    ADD CONSTRAINT "albums_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."artist_signals"
    ADD CONSTRAINT "artist_signals_artist_key_fkey" FOREIGN KEY ("artist_key") REFERENCES "public"."artist_ids"("artist_key") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."artists"
    ADD CONSTRAINT "artists_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."connections"
    ADD CONSTRAINT "connections_a_fkey" FOREIGN KEY ("a") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."connections"
    ADD CONSTRAINT "connections_added_by_fkey" FOREIGN KEY ("added_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."connections"
    ADD CONSTRAINT "connections_b_fkey" FOREIGN KEY ("b") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invite_emails"
    ADD CONSTRAINT "invite_emails_sender_fkey" FOREIGN KEY ("sender") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invites"
    ADD CONSTRAINT "invites_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."list_items"
    ADD CONSTRAINT "list_items_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id");



ALTER TABLE ONLY "public"."list_items"
    ADD CONSTRAINT "list_items_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id");



ALTER TABLE ONLY "public"."list_items"
    ADD CONSTRAINT "list_items_list_fkey" FOREIGN KEY ("user_id", "year", "kind") REFERENCES "public"."lists"("user_id", "year", "kind") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."list_items"
    ADD CONSTRAINT "list_items_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "public"."tracks"("id");



ALTER TABLE ONLY "public"."list_save_log"
    ADD CONSTRAINT "list_save_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lists"
    ADD CONSTRAINT "lists_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_referred_by_fkey" FOREIGN KEY ("referred_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."tracks"
    ADD CONSTRAINT "tracks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE "public"."albums" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."app_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "artist map runs are public" ON "public"."artist_map_runs" FOR SELECT USING (true);



CREATE POLICY "artist similarity is public" ON "public"."artist_similarity" FOR SELECT USING (true);



CREATE POLICY "artist styles are public" ON "public"."artist_signals" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."artist_ids" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."artist_map_runs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."artist_signals" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."artist_similarity" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."artists" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."client_errors" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."connections" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "connections are public" ON "public"."connections" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."feedback" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."invite_emails" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."invites" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."list_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."list_save_log" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."lists" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "owner read" ON "public"."invites" FOR SELECT TO "authenticated" USING (("owner_id" = ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "public read" ON "public"."albums" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "public read" ON "public"."artists" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "public read" ON "public"."list_items" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "public read" ON "public"."lists" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "public read" ON "public"."profiles" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "public read" ON "public"."tracks" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."tracks" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_connections"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_connections"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_remove_profile"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_remove_profile"("p_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_set_connection"("p_a" "uuid", "p_b" "uuid", "p_on" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_set_connection"("p_a" "uuid", "p_b" "uuid", "p_on" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."claim_invite_sends"("p_sender" "uuid", "p_hashes" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."claim_invite_sends"("p_sender" "uuid", "p_hashes" "text"[]) TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."profiles" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."profiles" TO "authenticated";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."profiles" TO "service_role";



REVOKE ALL ON FUNCTION "public"."claim_profile"("p_handle" "text", "p_invite_code" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."claim_profile"("p_handle" "text", "p_invite_code" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."claim_root"("p_handle" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."claim_root"("p_handle" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."gen_invite_code"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."invite_preview"("p_code" "text", "p_year" smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."invite_preview"("p_code" "text", "p_year" smallint) TO "anon";
GRANT ALL ON FUNCTION "public"."invite_preview"("p_code" "text", "p_year" smallint) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."issue_invite"("p_owner" "uuid") FROM PUBLIC;



GRANT ALL ON FUNCTION "public"."log_client_error"("p_message" "text", "p_stack" "text", "p_url" "text", "p_user_agent" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."log_client_error"("p_message" "text", "p_stack" "text", "p_url" "text", "p_user_agent" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."replace_list"("p_user" "uuid", "p_year" smallint, "p_album_ids" bigint[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."replace_list"("p_user" "uuid", "p_year" smallint, "p_album_ids" bigint[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."replace_list_kind"("p_user" "uuid", "p_year" smallint, "p_kind" "text", "p_ids" bigint[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."replace_list_kind"("p_user" "uuid", "p_year" smallint, "p_kind" "text", "p_ids" bigint[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_connection"("p_other" "uuid", "p_on" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_connection"("p_other" "uuid", "p_on" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."set_profile_links"("p_links" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_profile_links"("p_links" "jsonb") TO "authenticated";



GRANT ALL ON FUNCTION "public"."submit_feedback"("p_body" "text", "p_contact" "text", "p_url" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."submit_feedback"("p_body" "text", "p_contact" "text", "p_url" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."update_album_colors"("p_album_id" bigint, "p_colors" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_album_colors"("p_album_id" bigint, "p_colors" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."upsert_custom_album"("p_user" "uuid", "p_artist" "text", "p_title" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_custom_album"("p_user" "uuid", "p_artist" "text", "p_title" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."upsert_custom_artist"("p_user" "uuid", "p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_custom_artist"("p_user" "uuid", "p_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."upsert_custom_track"("p_user" "uuid", "p_artist" "text", "p_title" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_custom_track"("p_user" "uuid", "p_artist" "text", "p_title" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."upsert_external_album"("p_source" "text", "p_external_id" "text", "p_title" "text", "p_artist" "text", "p_release_date" "date", "p_artwork_base" "text", "p_url" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_external_album"("p_source" "text", "p_external_id" "text", "p_title" "text", "p_artist" "text", "p_release_date" "date", "p_artwork_base" "text", "p_url" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."upsert_mb_artist"("p_mbid" "text", "p_name" "text", "p_art" "text", "p_url" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_mb_artist"("p_mbid" "text", "p_name" "text", "p_art" "text", "p_url" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."upsert_mb_track"("p_mbid" "text", "p_title" "text", "p_artist" "text", "p_album" "text", "p_date" "date", "p_art" "text", "p_url" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_mb_track"("p_mbid" "text", "p_title" "text", "p_artist" "text", "p_album" "text", "p_date" "date", "p_art" "text", "p_url" "text") TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."list_items" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."list_items" TO "authenticated";
GRANT ALL ON TABLE "public"."list_items" TO "service_role";



GRANT SELECT,MAINTAIN ON TABLE "public"."affinity_edges" TO "anon";
GRANT SELECT,MAINTAIN ON TABLE "public"."affinity_edges" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."affinity_edges" TO "service_role";



GRANT SELECT,MAINTAIN ON TABLE "public"."album_ranking" TO "anon";
GRANT SELECT,MAINTAIN ON TABLE "public"."album_ranking" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."album_ranking" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."albums" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."albums" TO "authenticated";
GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."albums" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."app_settings" TO "service_role";



GRANT ALL ON TABLE "public"."artist_ids" TO "service_role";



GRANT ALL ON TABLE "public"."artist_map_runs" TO "service_role";
GRANT SELECT ON TABLE "public"."artist_map_runs" TO "anon";
GRANT SELECT ON TABLE "public"."artist_map_runs" TO "authenticated";



GRANT ALL ON TABLE "public"."artist_signals" TO "service_role";



GRANT SELECT("artist_key") ON TABLE "public"."artist_signals" TO "anon";
GRANT SELECT("artist_key") ON TABLE "public"."artist_signals" TO "authenticated";



GRANT SELECT("styles") ON TABLE "public"."artist_signals" TO "anon";
GRANT SELECT("styles") ON TABLE "public"."artist_signals" TO "authenticated";



GRANT ALL ON TABLE "public"."artist_similarity" TO "service_role";
GRANT SELECT ON TABLE "public"."artist_similarity" TO "anon";
GRANT SELECT ON TABLE "public"."artist_similarity" TO "authenticated";



GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."artists" TO "service_role";
GRANT SELECT ON TABLE "public"."artists" TO "anon";
GRANT SELECT ON TABLE "public"."artists" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."client_errors" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."connections" TO "service_role";



GRANT SELECT("a") ON TABLE "public"."connections" TO "anon";
GRANT SELECT("a") ON TABLE "public"."connections" TO "authenticated";



GRANT SELECT("b") ON TABLE "public"."connections" TO "anon";
GRANT SELECT("b") ON TABLE "public"."connections" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."connections" TO "anon";
GRANT SELECT("created_at") ON TABLE "public"."connections" TO "authenticated";



GRANT USAGE ON SEQUENCE "public"."custom_album_id_seq" TO "service_role";



GRANT USAGE ON SEQUENCE "public"."custom_artist_id_seq" TO "service_role";



GRANT USAGE ON SEQUENCE "public"."custom_track_id_seq" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."feedback" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."invite_emails" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."invites" TO "authenticated";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."invites" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."list_save_log" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."lists" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."lists" TO "authenticated";
GRANT ALL ON TABLE "public"."lists" TO "service_role";



GRANT SELECT,MAINTAIN ON TABLE "public"."referral_edges" TO "anon";
GRANT SELECT,MAINTAIN ON TABLE "public"."referral_edges" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."referral_edges" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."tracks" TO "service_role";
GRANT SELECT ON TABLE "public"."tracks" TO "anon";
GRANT SELECT ON TABLE "public"."tracks" TO "authenticated";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "service_role";







