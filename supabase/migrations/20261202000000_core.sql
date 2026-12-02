-- Our Top Ten: core schema. See docs/ARCHITECTURE.md §3.
-- Writes happen only through security-definer functions and the save-list edge
-- function; RLS denies direct table writes to anon and authenticated.

create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id          uuid primary key references auth.users on delete cascade,
  handle      extensions.citext unique not null check (handle ~ '^[a-z0-9_]{2,20}$'),
  referred_by uuid references public.profiles(id) on delete set null,
  is_admin    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index profiles_referred_by_idx on public.profiles (referred_by);

create table public.invites (
  code       text primary key check (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  owner_id   uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.albums (
  id           bigint primary key,           -- iTunes collectionId
  title        text not null,
  artist       text not null,
  release_date date,
  artwork_base text not null,                 -- mzstatic URL with {w}x{h} placeholder
  apple_url    text,
  colors       jsonb,
  fetched_at   timestamptz not null default now()
);

create table public.lists (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  year       smallint not null check (year between 2000 and 2100),
  updated_at timestamptz not null default now(),
  primary key (user_id, year)
);

create table public.list_items (
  user_id  uuid not null,
  year     smallint not null,
  rank     smallint not null check (rank between 1 and 10),
  album_id bigint not null references public.albums(id),
  primary key (user_id, year, rank),
  unique (user_id, year, album_id),
  foreign key (user_id, year) references public.lists (user_id, year) on delete cascade
);
create index list_items_album_idx on public.list_items (year, album_id);

-- Private: owner settings (root email) and the save log used for rate limiting.
create table public.app_settings (
  key   text primary key,
  value text not null
);

create table public.list_save_log (
  user_id uuid not null references public.profiles(id) on delete cascade,
  at      timestamptz not null default now()
);
create index list_save_log_idx on public.list_save_log (user_id, at desc);

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles      enable row level security;
alter table public.invites       enable row level security;
alter table public.albums        enable row level security;
alter table public.lists         enable row level security;
alter table public.list_items    enable row level security;
alter table public.app_settings  enable row level security;
alter table public.list_save_log enable row level security;

create policy "public read" on public.profiles   for select to anon, authenticated using (true);
create policy "public read" on public.albums     for select to anon, authenticated using (true);
create policy "public read" on public.lists      for select to anon, authenticated using (true);
create policy "public read" on public.list_items for select to anon, authenticated using (true);
create policy "owner read"  on public.invites    for select to authenticated using (owner_id = (select auth.uid()));
-- app_settings and list_save_log: no policies, so no access outside definer functions.

revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on public.app_settings, public.list_save_log from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- 8 characters from Crockford base32 (no I, L, O, U).
create function public.gen_invite_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(b, i) % 32) + 1, 1), '')
  from extensions.gen_random_bytes(8) as b, generate_series(0, 7) as i
$$;
revoke execute on function public.gen_invite_code() from public, anon, authenticated;

create function public.issue_invite(p_owner uuid) returns text
language plpgsql volatile set search_path = '' as $$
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
revoke execute on function public.issue_invite(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Join through someone's invite code.
create function public.claim_profile(p_handle text, p_invite_code text)
returns public.profiles
language plpgsql security definer set search_path = '' as $$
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

-- The owner becomes the root of the tree. Works once, and only for the email
-- stored in app_settings.root_email (set out-of-band, never committed).
create function public.claim_root(p_handle text)
returns public.profiles
language plpgsql security definer set search_path = '' as $$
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

-- Only public view of an invite: who sent it and their #1 for a year.
create function public.invite_preview(p_code text, p_year smallint)
returns table (handle text, album_id bigint, title text, artist text, artwork_base text)
language sql stable security definer set search_path = '' as $$
  select p.handle::text, a.id, a.title, a.artist, a.artwork_base
  from public.invites i
  join public.profiles p on p.id = i.owner_id
  left join public.list_items li on li.user_id = p.id and li.year = p_year and li.rank = 1
  left join public.albums a on a.id = li.album_id
  where i.code = upper(trim(p_code))
$$;

-- Called by the save-list edge function (service role) after verifying albums.
create function public.replace_list(p_user uuid, p_year smallint, p_album_ids bigint[])
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
  if array_length(p_album_ids, 1) is distinct from 10
     or (select count(distinct x) from unnest(p_album_ids) x) <> 10 then
    raise exception 'need 10 distinct albums' using errcode = '22023';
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

-- Colors are computed client-side; fill once, validate shape.
create function public.update_album_colors(p_album_id bigint, p_colors jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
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

-- Admins remove a member; their invitees move up to the removed member's parent.
create function public.admin_remove_profile(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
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

-- Supabase grants execute to anon/authenticated by default; reset, then grant explicitly.
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
grant execute on function public.claim_profile(text, text)           to authenticated;
grant execute on function public.claim_root(text)                    to authenticated;
grant execute on function public.invite_preview(text, smallint)      to anon, authenticated;
grant execute on function public.update_album_colors(bigint, jsonb)  to authenticated;
grant execute on function public.admin_remove_profile(uuid)          to authenticated;

-- ---------------------------------------------------------------------------
-- Views (security_invoker so RLS of the caller applies)
-- ---------------------------------------------------------------------------

create view public.album_ranking with (security_invoker = true) as
select
  li.year,
  li.album_id,
  sum(11 - li.rank)::int             as points,
  count(*)::int                      as mentions,
  count(*) filter (where li.rank = 1)::int as firsts,
  round(avg(li.rank), 2)             as avg_rank
from public.list_items li
group by li.year, li.album_id;

create view public.affinity_edges with (security_invoker = true) as
select
  a.year,
  a.user_id as a,
  b.user_id as b,
  count(*)::int as shared,
  round(sum((11 - a.rank) * (11 - b.rank)) / 100.0, 2) as score
from public.list_items a
join public.list_items b
  on b.year = a.year and b.album_id = a.album_id and a.user_id < b.user_id
group by a.year, a.user_id, b.user_id
having count(*) >= 2;

create view public.referral_edges with (security_invoker = true) as
select id as child, referred_by as parent
from public.profiles
where referred_by is not null;

grant select on public.album_ranking, public.affinity_edges, public.referral_edges to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage: posters/{user_id}/{year}-{format}.png, public read, owner write
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('posters', 'posters', true, 5242880, array['image/png'])
on conflict (id) do nothing;

create policy "poster owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'posters' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "poster owner update" on storage.objects for update to authenticated
  using (bucket_id = 'posters' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "poster owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'posters' and (storage.foldername(name))[1] = (select auth.uid())::text);
