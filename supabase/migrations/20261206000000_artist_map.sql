-- Artist map (docs/ARTIST_MAP.md): related artists from ListenBrainz and Discogs,
-- replacing the WXYC semantic index. Written only by the pipeline in
-- scripts/artist-map (GitHub Actions, service role); the site reads pair scores.
--
-- artist_key everywhere is the site's key: the listed artist name, trimmed and
-- lower-cased (web/src/lib/world.ts#artistKeyOf).

-- Which real artist each listed name means, and how we know.
create table public.artist_ids (
  artist_key       text primary key,
  name             text not null,
  apple_id         bigint,
  mbid             uuid,
  discogs_ids      integer[] not null default '{}',
  match_method     text not null default 'none'
                   check (match_method in ('picked', 'id-link', 'catalogue', 'heuristic', 'manual', 'none')),
  match_confidence real check (match_confidence between 0 and 1),
  checked_at       timestamptz not null default now()
);

-- Per-artist inputs, kept so scores can be recomputed without refetching.
create table public.artist_signals (
  artist_key         text primary key references public.artist_ids(artist_key) on delete cascade,
  lb_neighbours      jsonb not null default '[]',  -- [{name, score}], ListenBrainz order
  lb_fetched_at      timestamptz,
  styles             jsonb not null default '{}',  -- Discogs style/genre tag -> weight
  labels             jsonb not null default '{}',  -- Discogs label id -> weight
  people             jsonb not null default '{}',  -- Discogs person id -> weight (taste-relevant roles only)
  names              jsonb not null default '{}',  -- 'L<id>' / 'P<id>' -> display name (and role), for explanations
  discogs_fetched_at timestamptz
);

-- What the site reads: one row per related pair of listed artists (a < b).
create table public.artist_similarity (
  a         text not null,
  b         text not null,
  score     real not null check (score between 0 and 1),
  listening real,
  style     real,
  labels    real,
  credits   real,
  hops      smallint,
  why       jsonb,  -- {label?: name, person?: {name, role}, styles?: [..]}
  run_id    bigint not null,
  primary key (a, b),
  check (a < b)
);
create index artist_similarity_b_idx on public.artist_similarity (b);

-- One row per pipeline run, so stale data is visible.
create table public.artist_map_runs (
  id      bigint generated always as identity primary key,
  kind    text not null check (kind in ('daily', 'monthly')),
  at      timestamptz not null default now(),
  artists integer,
  pairs   integer,
  ok      boolean not null default false,
  note    text
);

alter table public.artist_ids enable row level security;
alter table public.artist_signals enable row level security;
alter table public.artist_similarity enable row level security;
alter table public.artist_map_runs enable row level security;

create policy "artist similarity is public" on public.artist_similarity for select using (true);
create policy "artist map runs are public" on public.artist_map_runs for select using (true);

-- Explicit grants: hosted Supabase adds none by default, for any role (AGENTS.md).
revoke all on public.artist_ids, public.artist_signals, public.artist_similarity, public.artist_map_runs from anon, authenticated;
grant select on public.artist_similarity, public.artist_map_runs to anon, authenticated;
grant select, insert, update, delete on public.artist_ids, public.artist_signals, public.artist_similarity, public.artist_map_runs to service_role;
