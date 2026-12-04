-- 1. Styles: the site reads each listed artist's Discogs styles (CC0) to show members'
--    top styles. Only artist_key and styles are readable; the rest of artist_signals
--    (listening neighbours, labels, credits) stays with the pipeline.
create policy "artist styles are public" on public.artist_signals for select to anon, authenticated using (true);
grant select (artist_key, styles) on public.artist_signals to anon, authenticated;

-- 2. invite_preview shows the inviter's #1 from their first posted list, in the
--    site's display order: artists, then songs, then albums. It now says which kind.
--    (For artists, title is the name and artist is empty.)
drop function public.invite_preview(text, smallint);
create function public.invite_preview(p_code text, p_year smallint)
returns table (handle text, kind text, album_id bigint, title text, artist text, artwork_base text)
language sql stable security definer set search_path = '' as $$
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
revoke all on function public.invite_preview(text, smallint) from public;
grant execute on function public.invite_preview(text, smallint) to anon, authenticated;

-- 3. The WXYC semantic index is retired (replaced by the artist map, docs/ARTIST_MAP.md).
drop table public.artist_wxyc;
