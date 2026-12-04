-- Connections: people who know each other. One undirected link per pair, stored
-- once with a < b. Either person can add or remove it (set_connection), and the
-- last call wins, so replaying a member's clicks in order always lands on the
-- same state. Invites are a separate, stronger relationship (profiles.referred_by)
-- and can't be added or removed here.
create table public.connections (
  a uuid not null references public.profiles (id) on delete cascade,
  b uuid not null references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (a, b),
  constraint connections_ordered check (a < b)
);
create index connections_b_idx on public.connections (b);

alter table public.connections enable row level security;
create policy "connections are public" on public.connections for select to anon, authenticated using (true);
revoke all on public.connections from anon, authenticated;
grant select (a, b, created_at) on public.connections to anon, authenticated;

-- Sets (not toggles) the link between the signed-in member and p_other, so a
-- retried or repeated call is harmless.
create function public.set_connection(p_other uuid, p_on boolean)
returns void
language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.set_connection(uuid, boolean) from public, anon;
grant execute on function public.set_connection(uuid, boolean) to authenticated;
