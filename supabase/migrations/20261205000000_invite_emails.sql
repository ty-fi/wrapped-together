-- Invite emails sent on a member's behalf by the send-invite function.
-- Friends' addresses are never stored: only an HMAC of each (recipient_hash),
-- enough to stop the same member emailing the same person twice in a week and
-- to count sends against the limits below.

create table public.invite_emails (
  id             bigint generated always as identity primary key,
  sender         uuid not null references public.profiles(id) on delete cascade,
  recipient_hash text not null check (recipient_hash ~ '^[0-9a-f]{64}$'),
  at             timestamptz not null default now()
);
create index invite_emails_sender_at_idx on public.invite_emails (sender, at desc);
create index invite_emails_at_idx on public.invite_emails (at desc);

alter table public.invite_emails enable row level security;
-- No policies: only the service role (the function) touches this table.
revoke all on public.invite_emails from anon, authenticated;
grant select, insert, delete on public.invite_emails to service_role;

-- Limits. Resend's free plan sends 100 emails a day, and sign-in emails need room too.
--   per member: 10 invite emails in any 24 hours
--   whole site: 60 invite emails in any 24 hours
--   the same member to the same address: once every 7 days
-- Returns the hashes that may be sent now (already recorded), in input order.
-- Raises 'invite limit reached' (P0001) when the member or the site has none left.
create function public.claim_invite_sends(p_sender uuid, p_hashes text[])
returns text[]
language plpgsql security definer set search_path = '' as $$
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

revoke all on function public.claim_invite_sends(uuid, text[]) from public, anon, authenticated;
grant execute on function public.claim_invite_sends(uuid, text[]) to service_role;
