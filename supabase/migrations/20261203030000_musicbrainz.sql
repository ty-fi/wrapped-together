-- MusicBrainz as a second album source (https://musicbrainz.org), for releases
-- Apple Music doesn't carry. Albums from it are keyed by release-group MBID in
-- external_id and get negative ids from the same sequence as custom albums.

alter table public.albums add column external_id text;

alter table public.albums drop constraint albums_source_check;
alter table public.albums add constraint albums_source_check check (source in ('apple', 'custom', 'musicbrainz'));

alter table public.albums drop constraint albums_custom_shape;
alter table public.albums add constraint albums_source_shape check (
  (source = 'apple' and id > 0 and artwork_base is not null and match_key is null and external_id is null)
  or (source = 'custom' and id < 0 and match_key is not null and external_id is null)
  or (source = 'musicbrainz' and id < 0 and match_key is null
      and external_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
);

create unique index albums_external_idx on public.albums (source, external_id) where external_id is not null;

-- Find or create an album from an external catalogue (save-list verifies it first).
create function public.upsert_external_album(
  p_source text, p_external_id text, p_title text, p_artist text,
  p_release_date date, p_artwork_base text, p_url text
) returns bigint
language plpgsql security definer set search_path = '' as $$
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
revoke execute on function public.upsert_external_album(text, text, text, text, date, text, text) from public, anon, authenticated;
grant execute on function public.upsert_external_album(text, text, text, text, date, text, text) to service_role;
