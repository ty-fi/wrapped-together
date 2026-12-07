-- Admin: connect any two members (the /admin page). Same rules as set_connection
-- (sets, not toggles; invite pairs and self-links refused), but for any pair, and
-- only for profiles.is_admin. added_by records the admin who made the link.
create function public.admin_set_connection(p_a uuid, p_b uuid, p_on boolean)
returns void
language plpgsql security definer set search_path = '' as $$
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
revoke all on function public.admin_set_connection(uuid, uuid, boolean) from public, anon;
grant execute on function public.admin_set_connection(uuid, uuid, boolean) to authenticated;

-- Every connection with who added it (added_by is otherwise private). Admins only.
create function public.admin_connections()
returns table (a uuid, b uuid, added_by uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query select c.a, c.b, c.added_by, c.created_at from public.connections c order by c.created_at desc;
end $$;
revoke all on function public.admin_connections() from public, anon;
grant execute on function public.admin_connections() to authenticated;
