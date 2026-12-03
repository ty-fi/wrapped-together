-- Optional social links on profiles. Stored as handles (not URLs) so the site
-- builds every link itself: nobody can smuggle a javascript: or look-alike URL in.
-- Keys: instagram, bluesky, lastfm, rym, bandcamp, website (website is a full https URL).

alter table public.profiles
  add column links jsonb not null default '{}'::jsonb check (jsonb_typeof(links) = 'object');

create function public.set_profile_links(p_links jsonb)
returns public.profiles
language plpgsql security definer set search_path = '' as $$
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
end $$;

revoke execute on function public.set_profile_links(jsonb) from public, anon;
grant execute on function public.set_profile_links(jsonb) to authenticated;
