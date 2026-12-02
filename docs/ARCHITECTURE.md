# Architecture

## 0. Decisions (2026-12-01)

| Topic | Decision |
|---|---|
| Backend | Supabase (Postgres, Auth, Edge Functions, Storage) |
| Hosting | GitHub Pages, served on the owner's domain |
| Access | Invite link required. The owner is the root of the invite tree. |
| Identity | Email magic link, sent through Resend from the owner's domain |
| Album source | Apple Music / iTunes Search and Lookup APIs |
| Release year | Any album can be listed; there's no year restriction |
| Visibility | Lists, chart, and graph are public to read |

## 1. Overview

```
 ┌───────────────────────── GitHub Pages (static) ─────────────────────────┐
 │  Vite + Svelte 5 + TypeScript SPA                                       │
 │  /  /i/:code  /me  /u/:handle  /chart  /graph   (404.html SPA fallback) │
 └──────┬───────────────────────┬──────────────────────────┬───────────────┘
        │ album search          │ supabase-js (anon key)   │ cover art <img>/canvas
        ▼                       ▼                          ▼
 itunes.apple.com/search   ┌──────────── Supabase ───────────────┐   is1-ssl.mzstatic.com
 (CORS: *)                 │ Auth: email magic link (Resend SMTP)│   (CORS: *)
                           │ Postgres + RLS + views + RPCs       │
                           │ Edge Function: save-list            │──► itunes.apple.com/lookup
                           │ Storage: posters/ (public bucket)   │    (verify ids server-side)
                           └─────────────────────────────────────┘
```

Verified on 2026-12-01: `itunes.apple.com/search` and the `mzstatic.com` art CDN both return `Access-Control-Allow-Origin: *`. Search runs in the browser, so each user uses their own IP's rate allowance. Cover art can be drawn into `<canvas>` with `crossOrigin="anonymous"` without tainting it, so the poster can be exported as an image.

## 2. Frontend

- **Build:** Vite, Svelte 5, TypeScript. Deployed to Pages by a GitHub Action on push to `main`.
- **Routing:** path-based client router. `index.html` is copied to `404.html` at build time so deep links like `/u/sam` work on Pages. `base` is set to `/our-top-ten/` unless a custom domain is used.
- **Config:** the Supabase URL and anon key are public by design, protected by RLS. They're injected as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from repo Action variables.
- **Libraries** (all real npm packages, versions pinned at scaffold time):
  - `@supabase/supabase-js`: auth, queries, RPC, storage
  - `d3-force`, `d3-zoom`, `d3-selection`: graph layout and pan/zoom, rendered on `<canvas>`
  - `qrcode`: QR code drawn onto the poster canvas
  - No UI kit. Components are hand-built against DESIGN.md tokens.

### Routes

| Route | Auth | Purpose |
|---|---|---|
| `/` | public | Shows the overall chart, a mosaic of everyone's #1s, and a link to the graph. Signed-in members get a "your list" link. |
| `/i/:code` | public | Invite landing. Shows who invited you and their #1, saves the code, and starts magic-link sign-in. |
| `/auth/callback` | — | Finishes the magic link. If the user has no profile yet, goes to claim handle; otherwise goes to `/me`. |
| `/me` | member | List editor: search, add, rank, save. Also shows your invite link and the poster builder. |
| `/u/:handle` | public | A person's ten, their poster, who invited them, and the people with the most similar taste. |
| `/chart` | public | Full overall ranking with points, mention counts, and who listed each album. |
| `/graph` | public | Network view: invite tree and shared-taste links. |

Lists are **public to read**. That matches the "post your list" spirit, and it's what makes the chart and graph work without login. If that's wrong, it's a one-line change in the RLS policies: require `auth.uid() is not null` for select.

## 3. Data model (Postgres)

```sql
create extension if not exists citext;

-- One row per member. id = auth.users.id
create table profiles (
  id           uuid primary key references auth.users on delete cascade,
  handle       citext unique not null check (handle ~ '^[a-z0-9_]{2,20}$'),
  referred_by  uuid references profiles(id),          -- null only for the root
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now()
);

-- Invite codes are private to their owner (not readable via profiles)
create table invites (
  code       text primary key,                        -- 8 chars, base32, random
  owner_id   uuid not null unique references profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Canonical album records, keyed by iTunes collectionId
create table albums (
  id            bigint primary key,                    -- collectionId
  title         text not null,
  artist        text not null,
  release_date  date,
  artwork_base  text not null,                         -- mzstatic URL with {w}x{h} placeholder
  apple_url     text,
  colors        jsonb,                                 -- [{l,c,h}] dominant colors, filled client-side on first save
  fetched_at    timestamptz not null default now()
);

create table lists (
  user_id     uuid references profiles(id) on delete cascade,
  year        smallint not null,
  updated_at  timestamptz not null default now(),
  primary key (user_id, year)
);

create table list_items (
  user_id   uuid not null,
  year      smallint not null,
  rank      smallint not null check (rank between 1 and 10),
  album_id  bigint not null references albums(id),
  primary key (user_id, year, rank),
  unique (user_id, year, album_id),
  foreign key (user_id, year) references lists on delete cascade
);
```

### Derived views

- **`album_ranking`** `(year, album_id, points, mentions, firsts, avg_rank)`. Points use a Borda count: #1 scores 10 and #10 scores 1, so `points = sum(11 - rank)`. Ties are broken by mentions, then by firsts.
- **`affinity_edges`** `(year, a, b, shared, score)`. Self-join of `list_items` on `album_id` with `a < b`. `score = sum((11 - rank_a) * (11 - rank_b)) / 100`, so sharing an album you both ranked high counts for more. Pairs are only included when `shared >= 2`. At the expected scale (hundreds of users, ten albums each) a plain view is fine. It becomes a materialized view if that ever changes.
- **`referral_edges`** `(child, parent)`. `select id, referred_by from profiles where referred_by is not null`.

### Row-level security

| Table | select | insert/update/delete |
|---|---|---|
| profiles | anon + auth | only via `claim_profile` RPC |
| invites | owner only | only via `claim_profile` |
| albums | anon + auth | edge function only (service role) |
| lists, list_items | anon + auth | edge function only (service role) |

### RPCs (security definer)

- `claim_profile(p_handle text, p_invite_code text) returns profiles`:
  1. Requires `auth.uid()`, and fails if that user already has a profile.
  2. Looks up the invite code (fails if it's invalid) and inserts the profile with `referred_by` set to the code's owner.
  3. Creates the new member's own invite code.
- The root profile is seeded once by SQL for the owner.

## 4. Edge Function: `save-list`

`POST { year, album_ids: bigint[10] }` with the user's JWT.

1. Checks the user is authenticated and has a profile, and that there are exactly 10 distinct IDs and the year is the current list year.
2. Calls `itunes.apple.com/lookup?id=a,b,c,…&entity=album`: one batched request that confirms every ID is a real album. The server's response is the source of truth for title, artist, artwork, and date. The client's version of those fields is never trusted.
3. Upserts `albums`, then replaces the user's `lists` and `list_items` rows for that year in one transaction, via an internal `replace_list` SQL function.
4. Returns the saved list.

`colors` are extracted client-side from the 64px artwork and sent in a follow-up `update_album_colors` RPC. That RPC only fills a null value and validates the shape. Doing it on the client avoids decoding images inside the function.

## 5. Auth and the invite flow

```
friend taps https://…/i/K7Q2MX9A
  → page shows "Sam invited you" + Sam's #1 (pixel mosaic)
  → code stored in localStorage; user enters email
  → supabase.auth.signInWithOtp({ email, options:{ emailRedirectTo: …/auth/callback } })
  → user taps magic link → /auth/callback
  → no profile? → pick handle → claim_profile(handle, storedCode)
  → /me (editor)
```

- **Email delivery:** Supabase's built-in SMTP only sends to the project's own team members and has a very low hourly limit, so a custom SMTP provider is required. The plan uses **Resend** (free tier is 3,000 emails/month), which sends from the owner's domain (decision 2026-12-01). The same domain can serve the site through a Pages custom domain, which sets `base` to `/`.
- Site URL and redirect allow-list are set in Supabase Auth settings.
- Returning members sign in with the same email flow. Sessions persist in the browser.

## 6. Album search (client)

- `GET https://itunes.apple.com/search?term=…&entity=album&media=music&limit=25&country=US`
- Requests are debounced by 250ms and in-flight ones are aborted when the user types again. Results are cached in memory per term.
- Results show artwork at 100px, title, artist, and release year. Albums released in the list year sort first, but **any release year is allowed** (decision 2026-12-01).
- Artwork at any size: replace the `100x100bb` segment of the URL with `{n}x{n}bb`. Cover art can be fetched up to 3000px, and 1200px is enough for the poster.
- Apple returns separate editions (deluxe, explicit/clean) under different IDs. The client groups results by `artist + normalized title`, shows the main edition, and keeps the others behind an "other editions" option. The chart groups by `album_id`. Cross-edition merging is a v1.1 job, an `album_aliases` table, if duplicates show up in practice.

## 7. Poster (client-side Canvas 2D)

- Formats: **Portrait 1080×1350** (feed) and **Story 1080×1920**.
- Pipeline:
  1. `document.fonts.load()` for the display face.
  2. Load the 10 covers at 1200px with `crossOrigin="anonymous"`.
  3. Draw the background gradient built from the covers' colors.
  4. Draw the #1 cover as a pixel mosaic (DESIGN.md §4).
  5. Draw ranks 2–10 and the type.
  6. Draw the QR code (from `qrcode.toCanvas` into an offscreen canvas) pointing at `/i/:code`.
  7. `canvas.toBlob('image/png')`.
- Output:
  - `navigator.share({ files: [png] })` where the browser supports it (most phones), otherwise a download.
  - The PNG is also uploaded to Storage at `posters/{user_id}/{year}-{format}.png` (public bucket, owner-write policy) so profile pages and future link previews can reuse it.

## 8. Link previews (known limit)

GitHub Pages can only serve static `<meta>` tags, and chat apps don't run JavaScript. So every shared link shows the same site-wide preview card (a static `og.png`).

Per-person previews ("Sam's top ten" with their poster) need something on the server that renders HTML for each person. Supabase Edge Functions on the default `*.supabase.co` domain don't serve `text/html`, so the realistic upgrade is a Cloudflare Worker on a custom domain that serves the meta tags and redirects to the SPA. That's deferred to v1.1.

## 9. Graph

- Data: `profiles` (nodes), `referral_edges`, and `affinity_edges`, all fetched in one round of parallel requests.
- Layout: `d3-force` drawn on `<canvas>` (it holds up to the low thousands of nodes) with `d3-zoom` for pan and zoom.
- Each node is a small square showing that person's #1 cover as a 6×6 pixel mosaic.
- Two layers, toggled:
  - **Invites:** directed tree edges, with a stronger link force so the tree reads clearly.
  - **Shared taste:** edge width and opacity scale with `score`, and the link force pulls similar people together.
- Tapping a node focuses its neighbors and opens a side sheet with that person's ten and what they share with the focused person.
- Accessibility: the canvas has a text fallback, a sortable "closest matches" table with the same information, which is also used on `/u/:handle`.

### 9.1 Circle charts: top albums within n degrees

Anyone viewing the graph can pick a **center** person (themselves by default when signed in, otherwise whoever they tap) and a **radius n**. The page then shows the aggregated top albums of everyone within n hops of that person.

- **Hops** are counted over an undirected graph. The path toggle picks which edges count:
  - **Invites** (default): invite edges count in both directions. One hop covers whoever invited you and everyone you invited.
  - **Invites + shared taste:** affinity edges (`shared >= 2`) count as hops too. This option is secondary because taste edges are dense, so the circle can cover nearly everyone by n = 2.
- **Radius:** a stepper from 1 to the center's eccentricity (their furthest reachable distance), plus "everyone". The center person's own list is always included.
- **Computation is client-side.** The graph page already loads every node and edge. It also loads all `list_items` for the year in one request (about 10 rows per member, so a few thousand rows at the expected scale).
  - A breadth-first search from the center gives each member's distance.
  - Rankings for each radius are built in one pass over the list items, so moving the stepper is instant.
  - Scoring uses the same Borda rule as `album_ranking`, implemented in `lib/ranking.ts`. A test checks that "everyone" exactly matches the SQL view, so the two can't drift apart.
- **Display:**
  - On the canvas, members inside the circle stay at full strength, and nodes outside it fade to 25%. Rings drawn at each hop distance show the radius.
  - A side sheet ranks the top 10 (expandable to 25) with points, the number of people in the circle who listed each album, and a "+/−" against the overall chart. The "+/−" shows what this circle cares about more than everyone else does.
  - The headline reads "Top albums within 2 of @sam · 14 people".
- **URL state:** the view is linkable, for example `/graph?center=sam&n=2&via=invites`. Opening the link restores the same view.
- **Minimum size:** circles with fewer than 3 lists still show their results, but with a note that one person's list is driving them.
- **Scale:** if membership ever passes about 5,000, the same logic moves into a `circle_ranking(center uuid, n int, via text)` SQL function using a recursive CTE. The client interface stays the same.

## 10. Security notes

- The anon key is public. Writes go only through `save-list` (verified with the user's JWT) and the security-definer RPCs, and RLS blocks direct writes to tables.
- Handles are checked by regex. `is_admin` users can delete a profile, which cascades to their lists. Children invited by a deleted member are reattached to the deleted member's parent by the deletion RPC.
- Basic abuse limits: the `save-list` function rejects more than 30 saves per user per hour (a counter in a small `rate_limits` table).

## 11. Repo layout

```
/
├─ PRODUCT.md            impeccable product context
├─ DESIGN.md             visual system (tokens, motifs, components)
├─ docs/ARCHITECTURE.md  this file
├─ docs/PLAN.md          execution plan
├─ web/                  Vite + Svelte app
│  ├─ src/routes/…       one component per route
│  ├─ src/lib/           supabase client, itunes search, poster, mosaic, graph
│  └─ public/            fonts (self-hosted), og.png, icons
├─ supabase/
│  ├─ migrations/        SQL (schema, RLS, views, RPCs)
│  ├─ functions/save-list/
│  └─ seed.sql           root profile
└─ .github/workflows/    deploy-pages.yml, impeccable detect, supabase db push (manual)
```
