# Architecture

## 0. Decisions (2026-12-01)

| Topic | Decision |
|---|---|
| Backend | Supabase (Postgres, Auth, Edge Functions, Storage) |
| Hosting | Cloudflare Pages at `wrapped-together.pages.dev`, with Pages Functions for link previews (changed 2026-12-02; renamed from our-top-ten 2026-12-03) |
| Access | Invite link required. The owner is the root of the invite tree. |
| Identity | Email magic link, sent through Resend from the owner's domain |
| Album source | Apple Music / iTunes Search and Lookup APIs |
| Release year | Any album can be listed; there's no year restriction |
| Visibility | Lists, chart, and graph are public to read |
| Name | **Wrapped Together** (renamed from Our Top Ten on 2026-12-03); repo `ty-fi/wrapped-together` |
| List length | 5–10 albums; publishing unlocks at 5 (2026-12-03) |
| Albums not on Apple Music | Custom albums: artist + title typed by hand, negative ids, deduplicated by normalised artist and title, generated pixel covers |
| Artist similarity | [WXYC semantic index](https://github.com/WXYC/semantic-index) related-artist edges, cached per artist in `artist_wxyc` (§9.2) |
| Beta tools | `client_errors` and `feedback` tables, written through RPCs, readable only by the owner via SQL |

## 1. Overview

```
 ┌──────────────── Cloudflare Pages (static + Pages Functions) ────────────┐
 │  Vite + Svelte 5 + TypeScript SPA                                       │
 │  /  /i/:code  /me  /u/:handle  /chart  /graph   (SPA fallback built in) │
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

- **Build and deploy:** Vite, Svelte 5, TypeScript. Cloudflare Pages' GitHub integration builds every push. The project root is `web/`, the build command is `npm run build`, and the output folder is `dist`. Pushes to `main` publish to `wrapped-together.pages.dev`, and every other branch gets its own preview URL.
- **Routing:** path-based client router with `base: '/'`. When a build has no top-level `404.html`, Cloudflare Pages serves `index.html` for unknown paths, so deep links like `/u/sam` work with no extra setup. The "not found" page is drawn by the client router.
- **Config:** the Supabase URL and anon key are public by design, protected by RLS. They're set as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` build variables in the Cloudflare Pages project, and Pages Functions read the same values at runtime. `web/wrangler.toml` records the Pages settings in the repo.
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
- `invite_preview(p_code text) returns (handle, top_album_id)`: the only public way to read an invite code. It returns the inviter's handle and #1 album, and nothing else. It's used by the invite landing page and the `/i/:code` link-preview function.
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

- **Email delivery:** Supabase's built-in SMTP only sends to the project's own team members and has a very low hourly limit, so a custom SMTP provider is required. The plan uses **Resend** (free tier is 3,000 emails/month), which sends from the owner's domain (decision 2026-12-01). The sending domain and the site's address don't need to match.
- Supabase Auth settings: Site URL `https://wrapped-together.pages.dev`. Redirect allow-list: `https://wrapped-together.pages.dev/auth/callback`, `https://*.wrapped-together.pages.dev/**` (branch previews) and `http://localhost:5173/**`. These are set in the Supabase dashboard. `supabase/config.toml` holds the local-dev equivalents only, and isn't pushed: a config push would overwrite the dashboard's SMTP settings.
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
  - The PNG is also uploaded to Storage at `posters/{user_id}/{year}-{format}.png` (public bucket, owner-write policy) so profile pages and link previews can reuse it. The builder also renders and uploads a 1200×630 `card` version (the #1 mosaic, handle, and ranks 2–4) for link previews, because chat apps crop tall images badly.

## 8. Link previews (Pages Functions)

Chat apps and social sites read `<meta>` tags without running JavaScript, so per-person previews need code on the server. Two Pages Functions handle that. They live in `web/functions/` and only run on these routes, so every other path stays static.

| Function | Preview it produces |
|---|---|
| `functions/i/[code].ts` | "@sam invited you to Wrapped Together". The image is Sam's `card` PNG, or the site-wide `og.png` if Sam hasn't made a poster yet. |
| `functions/u/[handle].ts` | "@sam's 2026, wrapped". The description lists #1–#3 and the image is Sam's `card` PNG. |

Each function:
1. Fetches `index.html` with `env.ASSETS.fetch`.
2. Looks the person up with one Supabase REST call using the anon key. Invite codes go through the `invite_preview` RPC (§3).
3. Rewrites `og:title`, `og:description`, `og:image`, and `twitter:card` with `HTMLRewriter`.
4. Returns the page with `Cache-Control: public, max-age=300`.

If Supabase is slow or down, the function returns the unchanged `index.html`, so the page always loads. All other routes use the site-wide `og.png`. The free plan allows 100,000 function requests a day, far more than this site will need.

## 9. Graph

- Data: `profiles` (nodes), `referral_edges`, and `affinity_edges`, all fetched in one round of parallel requests.
- Layout: `d3-force` drawn on `<canvas>` (it holds up to the low thousands of nodes) with `d3-zoom` for pan and zoom. Nodes can be dragged; the simulation reheats and the springs settle again on release.
- Each node is a small square showing that person's #1 cover as a 6×6 pixel mosaic.
- Two layouts, toggled (`layout=taste|rings` in the URL):
  - **By taste** (default): every pair of members who share at least one album is joined by a spring. Its pull is proportional to their overlap score, normalised so the most similar pair in the group is 1, and its rest length shrinks as overlap grows. People with similar lists drift together. To keep it readable, only each person's three strongest taste links (≥ 2 shared) are drawn, plus every link of the node being hovered or dragged. Invite links are drawn dashed and barely pull.
  - **By steps:** nodes are held on rings by hop distance from the centre person, so ring k means "k steps away".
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

### 9.2 Related artists (WXYC semantic index)

[WXYC/semantic-index](https://github.com/WXYC/semantic-index) mines 22 years of WXYC 89.3 FM DJ transitions into an artist graph and serves it at explore.wxyc.org (PolyForm Noncommercial; this is a personal, non-commercial project).

- **Cache:** after each save, `save-list` looks up every artist it hasn't seen in 30 days (search, exact normalised name match with accents folded, then the top 50 `djTransition` neighbours) and stores the result in `artist_wxyc`. It runs after the response, so a slow WXYC API never slows a save.
- **Kernel between two artists:** 1 if the same artist, 0.8 × edge weight if WXYC links them, 0.1 if they share a WXYC community, else 0.
- **Between two people:** rank-weighted, cosine-normalised sum of the kernel over their artists (`artistAffinities` in `lib/ranking.ts`). 1 = same artists at the same ranks.
- **In the graph:** the taste layout's spring weight is 50% shared albums (normalised) and 50% related artists, with a toggle to turn WXYC off (`wxyc=off` in the URL). The source is credited on the graph and in the footer.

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
│  ├─ functions/         Pages Functions: i/[code].ts, u/[handle].ts (link previews)
│  ├─ wrangler.toml      Cloudflare Pages project config
│  ├─ src/lib/           supabase client, itunes search, poster, mosaic, graph
│  └─ public/            fonts (self-hosted), og.png, icons
├─ supabase/
│  ├─ migrations/        SQL (schema, RLS, views, RPCs)
│  ├─ functions/save-list/
│  └─ seed.sql           root profile
└─ .github/workflows/    impeccable detect, supabase db push (manual); deploys run on Cloudflare's GitHub integration
```
