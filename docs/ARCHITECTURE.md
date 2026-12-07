# Architecture

As built (December 2026). Operating notes and gotchas live in [AGENTS.md](../AGENTS.md).

## 1. Overview

```
 ┌──────────── Cloudflare Pages: wrapped-together.pages.dev ─────────────┐
 │ Vite + Svelte 5 + TypeScript SPA (web/)                               │
 │ /  /i/:code  /auth/callback  /me  /u/:handle  /graph                 │
 │ /about  /beta                                                         │
 │ Pages Functions: /i/:code, /u/:handle → per-person link previews;     │
 │   /api/musicbrainz → MusicBrainz search (edge-cached)                 │
 └───┬─────────────────┬───────────────────────┬───────────────────┬─────┘
     │ album search    │ supabase-js           │ covers            │ MB search
     ▼                 ▼                       ▼                   ▼
 itunes.apple.com   ┌──────────── Supabase (our-top-10) ─────┐  coverartarchive.org
 /search (CORS *)   │ Auth: email magic link, Resend SMTP,    │  mzstatic.com
                    │       branded template                  │  (CORS *)
                    │ Postgres: tables, RLS, views, RPCs      │
                    │ Edge Functions:                         │
                    │   save-list ──► iTunes lookup,          │
                    │                 MusicBrainz             │
                    │   send-invite ──► Resend API            │
                    │ Storage: posters (public bucket)        │
                    └─────────────────────────────────────────┘
```

| Decision | Choice |
|---|---|
| Hosting | Cloudflare Pages, Git integration on `main` (root `web`, build `npm run build`, output `dist`) |
| Backend | Supabase project `our-top-10` (ref `ydjsuchsmylgwegotwhq`) |
| Access | Invite link required to join; @tyfi is the root. Reading is public. |
| Sign-in | Email magic link via Resend SMTP from `noreply@wrapped.tyfi.computer`; branded template; token-hash links verified by the app |
| Invites | Invite links (Copy, Share, or emailed by `send-invite`); posters carry the link as a QR code |
| Lists | Artists, songs and albums (tabs in that order, artists first; wherever the site shows someone's "first" list, it's in that order too: home #1s, the lead list on person pages and posters, link previews), 5–10 each, any one counts. Sources: Apple Music, members' existing entries, MusicBrainz, hand-added |
| Taste | Shared entries plus related artists from the artist map (ListenBrainz + Discogs); members' top styles from Discogs |
| Year | 2026 lists; any release year may be listed |

## 2. Frontend (`web/`)

- **Routing:** a small history-API router (`lib/router.svelte.ts`). Cloudflare serves `index.html` for unknown paths, so deep links work.
- **Config:** the Supabase URL and publishable key are public by design and committed in `web/.env.production` (build) and `web/wrangler.toml` (Pages Functions). The variables are `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (`lib/supabase.ts`); Pages Functions read `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from `wrangler.toml`. Local dev uses `web/.env.local` (gitignored) pointed at the local stack; see [LOCAL_DEV.md](LOCAL_DEV.md).
- **Data loading:**
  - `lib/world.ts` loads everything public for the year in paged requests (1000 rows per page): profiles with links, list items with their entries embedded, related-artist pairs (`artist_similarity`), connections (`a`, `b`), and each listed artist's Discogs styles (`artist_signals.styles`, the only readable columns). It's cached for the session and refreshed after saves.
  - The home charts, person pages, the graph, circle charts and posters are all computed client-side from that load (`lib/ranking.ts`, `taste.ts`, `styles.ts`, `social.ts`, `posterColumns.ts`).
- **State modules:**
  - `session.svelte.ts`: auth, profile, invite code, link errors, token-hash verification.
  - `draft.svelte.ts`: the editor's ten slots, local draft persistence, publish.
  - `theme.svelte.ts`: palette and ground, CSS variables.
  - `backdrop.svelte.ts`: each page's background picture.
  - `connections.svelte.ts`: the People tab's connections and its queue of `set_connection` calls (§8a).
  - `invite.svelte.ts`: whether the invite sheet is open, and why (§8b).
  - `feedback.svelte.ts`: the Feedback panel's state.
- **Rendering:**
  - `dither.ts` and `customCover.ts`: dither core and covers.
  - `mosaic.ts`: image loading and the pixel refine-in.
  - `poster.ts`: canvas posters.
  - `avatar.ts`, `Avatar.svelte`: 6×6 block avatars seeded by handle, in muted palette colours.
  - `graph.ts`: d3-force on canvas (`GraphView`, also used by the People tab and the poster's "Your people" header).
  - `spectral.ts`: the graph's starting positions from who-knows-whom.
  - `social.ts`: invite and connection edges, steps, `community()`, `egoLayout()`.
  - `posterColumns.ts`, `CropPicker.svelte`: the poster builder's columns and header crop. `DitherField.svelte`: a static dithered picture (invite sheet).
  - `palette.ts`: the four palettes and their per-page roles.
  - `colors.ts`: OKLab maths, `mute()` (softened colours for the background, avatars) and the dye gradient (no longer shown).
- **Libraries:** `@supabase/supabase-js`, `d3-force`, `d3-zoom`, `d3-selection`, `qrcode`, and `@fontsource` packages for Redaction and Schibsted Grotesk. No UI kit.

### Routes

| Route | Who | What |
|---|---|---|
| `/` | public | "Wrapped, Together" hero over the background field, everyone's #1 (artists first), and "Our 2026, wrapped, so far": the charts (`#charts`; the masthead's Charts link and old `/chart` links land here; `?kind=` picks the tab). Signed in, a sentence filters every tab to "people within 1–3 steps of you, counting invites and connections (or those and shared taste)", remembered per browser (`wt-chart-scope` in localStorage; its stored value `invites` means invites and connections). Tabs Artists / Songs / Albums (top 10 with "Show all", a bar per row scaled to #1, no points, and who picked each at what rank), Styles (everyone's Discogs styles, each person counting equally, with who has each in their top three), Tastemakers ("Members with taste most [similar to / unique from] everyone else's": ranked by average taste distance) and Closest pairs (the ten most similar pairs, each with its why line). Member similarity comes from `lib/taste.ts`, shared with the graph |
| `/i/:code` | public | Invite landing: who invited you and their #1; email sign-in |
| `/auth/callback`, `/auth/callback/:code` | — | Verifies the email link, then picking a handle (claim, with the invite code from the path) or on to `/me` |
| `/me` | member | Editor with Artists, Songs, Albums and People tabs (`?tab=people`, §8a), publish; social links; "Invite friends" (invite link with Copy, Share and Email an invite, and the poster builder); Sign out |
| `/u/:handle` | public | Person page: each posted list, links, inviter, "Brought in" (who they invited), top styles, closest taste, poster builder (own page) |
| `/chart` | — | Retired: redirects to `/#charts` (keeping `?kind=`). The charts live on the home page |
| `/graph` | public | Taste/steps graph, circle charts |
| `/about`, `/beta` | public | How it works; the beta-tester checklist |

## 3. Data model (Postgres)

Migrations in `supabase/migrations/`, in order:

1. `core`: tables, RLS, RPCs, views, posters bucket.
2. `poster_select`: owner select policy, needed for Storage upserts.
3. `explicit_grants`: table privileges stated explicitly (see AGENTS.md).
4. `wrapped_together`: lists of 5–10, custom albums, beta tables, WXYC cache.
5. `wxyc_match_score`.
6. `musicbrainz`.
7. `profile_links`.
8. `songs_and_artists`: `tracks`, `artists`, and a `kind` on lists.
9. `invite_emails`, `invites_service_read`: invite emails and their limits.
10. `artist_map`: the artist map's tables (§7.2).
11. `styles_invite_artists_drop_wxyc`: artist styles readable, `invite_preview` leads with the first posted list (artists, songs, albums) and says its `kind`, `artist_wxyc` dropped.
12. `connections`: who knows whom (§8a), and `set_connection`.

| Table | Purpose |
|---|---|
| `profiles` | `id` (= auth user), `handle` (citext, `^[a-z0-9_]{2,20}$`), `referred_by`, `is_admin`, `links` (jsonb handles), `created_at` |
| `invites` | One 8-character Crockford-base32 code per member; readable only by its owner |
| `connections` | People who know each other: one row per pair (`a < b`), `added_by`, `created_at`. Public read of `a`, `b`, `created_at` (`added_by` stays private). Invites aren't stored here: `referred_by` is its own, stronger tie |
| `albums`, `tracks`, `artists` | One row per album, song or artist, whatever the source (below). Tracks and artists use their own negative-id sequences |
| `lists`, `list_items` | Up to three lists per member per year, keyed by `kind` (`albums`, `songs`, `artists`). Each item fills exactly one of `album_id`, `track_id`, `artist_id`; ranks 1–10, entries distinct, 5–10 items. Any one list makes a member "in" |
| `artist_ids`, `artist_signals`, `artist_similarity`, `artist_map_runs` | The artist map (§7.2): which artist each listed name is, its signals (only `artist_key` and `styles` are public), pair scores (public read), and a run log (public read). Written only by the pipeline (service role) |
| `client_errors`, `feedback` | Beta tools; no read access except SQL by the owner |
| `app_settings` | Private settings (`root_email`) |
| `list_save_log` | Rate limit: 60 saves per member per hour |
| `invite_emails` | One row per invite email sent: sender, HMAC of the recipient's address (never the address), time. Service role only |

**Album sources** (`albums.source`, enforced by a check constraint):

| Source | `id` | Identity | Art |
|---|---|---|---|
| `apple` | iTunes collectionId (> 0) | id | mzstatic template `…/{w}x{h}bb.jpg` |
| `musicbrainz` | negative, from `custom_album_id_seq` | `external_id` = release-group MBID (unique) | `coverartarchive.org/release-group/<mbid>/front-{w}`, snapped to 250, 500 or 1200; null if there's no front cover |
| `custom` | negative, same sequence | `match_key` = normalised `artist\|title` (unique) | none; a generated dither |

**Views** (security invoker):

- `album_ranking` and `affinity_edges` count album lists only; the client ranks songs and artists itself (`world.byKind`).
- `album_ranking`: Borda count, `points = Σ(11 − rank)`, with `mentions`, `firsts`, `avg_rank`.
- `affinity_edges`: pairs sharing ≥ 2 albums, `score = Σ(11 − ra)(11 − rb)/100`.
- `referral_edges`: child to parent.

The client mirrors these in `lib/ranking.ts`, and tests use the same fixtures as the SQL tests.

**RPCs** (security definer):

| Function | Who can call | Does |
|---|---|---|
| `claim_root(handle)` | signed in | Creates the root profile; only for `app_settings.root_email`, only once |
| `claim_profile(handle, code)` | signed in | Joins under the code's owner; issues the new member's own code |
| `invite_preview(code, year)` | anyone | Inviter's handle and their #1 from their first posted list (artists, songs, albums), with its `kind`; the only public view of a code |
| `set_profile_links(links)` | signed in | Validates each handle (or https website) and stores them |
| `set_connection(other, on)` | signed in | Sets (never toggles) the link between you and `other`, so repeats are harmless and the last call wins. Refuses yourself and invite pairs |
| `update_album_colors(id, colors)` | signed in | Fills `albums.colors` once, shape-checked |
| `submit_feedback`, `log_client_error` | anyone | Beta tools, length- and rate-limited |
| `admin_remove_profile(id)` | admins | Removes a member; their invitees move up to the removed member's inviter |
| `claim_invite_sends(sender, hashes)` | service role only | Used by `send-invite`: enforces 10 invite emails a day per member, 60 a day site-wide, and once a week per member per address; records and returns the sends allowed |
| `replace_list_kind(user, year, kind, ids)` (`replace_list` = albums), `upsert_custom_album`, `upsert_external_album`, `upsert_custom_track`, `upsert_mb_track`, `upsert_custom_artist`, `upsert_mb_artist` | service role only | Used by `save-list` |

**Access:** RLS gives public read on profiles, albums, tracks, artists, lists, list items, connections, artist similarity, artist map runs and artist styles (column grants: `connections` a, b, created_at; `artist_signals` artist_key, styles); owner-only read on invites; and no direct writes for `anon` or `authenticated`. Grants are explicit in migrations, because hosted Supabase doesn't add them by default.

**Storage:** the `posters` bucket is public. Members write only under their own `<user_id>/` folder (`2026-portrait.png`, `2026-story.png`, `2026-card.png`).

## 4. Edge Functions (`supabase/functions/`)

`save-list` and `send-invite` run with `verify_jwt = false` (set in `config.toml`) and check the caller itself with `auth.getUser`, which works with Supabase's newer signing keys.

### `save-list`

`POST { year: 2026, kind?: 'albums' | 'songs' | 'artists', items: Item[5..10] }` (kind defaults to albums), where an `Item` is `{ id }` (an Apple id, or a negative id already saved here), `{ mbid }`, `{ custom: { artist, title } }`, or for artists `{ custom: { name } }`. The older `{ album_ids }` payload is still accepted.

Songs use iTunes track ids and MusicBrainz recordings (art from the recording's release group); artists use iTunes artist ids (art borrowed from their first album) and MusicBrainz artists (no art; a generated dither).

1. Validates the payload (`_shared/itunes.ts#validateItems`): 5–10 items, no duplicates, sane ids and lengths.
2. **Apple:** one batched `itunes.apple.com/lookup`; Apple's data is stored, never the client's.
3. **Already-saved negative ids** must exist in the kind's table (`albums`, `tracks` or `artists`).
4. **MusicBrainz:** looks up each release group with an identifying User-Agent, spaced about 1.1s apart, retrying 503s at 1.2s and then 2.5s. It checks the Cover Art Archive for a front cover, then calls `upsert_external_album`.
5. **Custom:** `upsert_custom_album` (find or create by match key).
6. Calls `replace_list_kind` (one transaction, rate-limited), then returns `{ kind, entries }` (plus `albums` for album lists).
New artists reach the artist map on its next daily run (§7.2).

### `send-invite`

`POST { emails: string[1..5], note?: string (≤ 280), replyToMe?: boolean }` with the member's access token. From "Email an invite" under the invite link, on `/me` or in the invite sheet. `SITE_URL` (default the production site) sets the link in the email; `RESEND_API_URL` and `INVITE_FROM` override Resend's endpoint and the sender.

1. Validates the request (`_shared/invite-email.ts#validateInvite`): real-looking addresses, de-duplicated, your own address skipped.
2. Fingerprints each address with HMAC-SHA256 (key: `INVITE_HASH_KEY`, else the service-role key) and calls `claim_invite_sends`, which applies the limits and records the sends before anything goes out.
3. Sends one email per friend through Resend's batch API (`RESEND_API_KEY`, the same key as the Auth SMTP password), from `Wrapped Together <noreply@wrapped.tyfi.computer>` (the domain verified in Resend; `INVITE_FROM` overrides it). Subject "@handle invited you to Wrapped Together"; the note is HTML-escaped; `reply_to` is the member's address only if they ticked "Let them reply to my email address".
4. If Resend fails, the claims are deleted so the member's limit isn't used up.
5. Answers `{ sent, skipped }`. Without `RESEND_API_KEY` it answers 503 ("Invite emails aren't set up yet").

`RESEND_API_URL` can point the sends somewhere else for local tests.

### MusicBrainz search proxy: `/api/musicbrainz` (Cloudflare Pages Function)

`GET /api/musicbrainz?q=…&type=release-group|recording|artist`, in `web/functions/api/musicbrainz.ts`. A proxy, because MusicBrainz throttles anonymous browser requests and browsers can't set its required User-Agent.

- **Query:** for albums `(artist:"q"^4 OR releasegroup:"q"^2 OR (q)) AND primarytype:(album OR ep)`; songs and artists have their own boosts (`_shared/musicbrainz.ts#buildQuery`). Search-syntax characters are stripped.
- **Trimming** (`shapeSearch`): compilations, live albums, remixes, DJ mixes and demos are removed, as are results scoring under 50 (60 for artists).
- **Retries and cache:** a 503 "busy" is retried twice (1.1s, 2.2s). Answers are cached at Cloudflare's edge for 10 minutes, shared by every visitor (`X-Cache: hit`).
- **Limit:** Cloudflare's outbound addresses are shared, so "busy" still happens (in a 16-search test on 2026-12-03, 15 got results, half after a retry). The client then shows Apple's results alone.
- **History:** this used to be a Supabase function (`search-musicbrainz`). Its in-memory cache lived in one short-lived instance, so repeat searches rarely hit it; it was removed on 2026-12-03.
- **Dev:** Vite can't run Pages Functions, so `vite.config.ts` forwards `/api` to the live site.

## 5. Sign-in, invites, identity

```
friend opens /i/K7Q2MX9A  → invite_preview: "@sam invited you" + Sam's #1
  → code saved in localStorage → email → signInWithOtp(emailRedirectTo: <origin>/auth/callback/K7Q2MX9A)
  → email (Resend, sender "Wrapped Together", template supabase/templates/sign-in.html)
     link: <origin>/auth/callback/K7Q2MX9A?token_hash=…&type=email   (no supabase.co hop)
  → app: verifyOtp(token_hash) → works in any browser or device
  → no profile? pick a handle → claim_profile(handle, code)   (the owner: claim_root)
  → /me
```

- **The invite code rides in the sign-in link's path** because the email often opens in a different browser from the invite (a mail app's in-app browser, or another device), where localStorage is empty. Only when neither has it (someone signing in from the home page without an invite) does the handle form ask for it; it accepts the code or the whole invite link.
- **Auth settings** (production): Site URL `https://wrapped-together.pages.dev`. Redirect allow-list: `wrapped-together.pages.dev/auth/callback`, `*.wrapped-together.pages.dev/**`, the `our-top-ten.pages.dev` equivalents (old project), and `http://localhost:5173/**`. Supabase also accepts any redirect on the Site URL's own host, which is what lets `/auth/callback/<code>` through; on the old `our-top-ten.pages.dev` address it isn't allowed, so the link falls back to the Site URL (that still signs in, without the code).
- **Email:** custom SMTP through Resend is on. Supabase's built-in sender only reaches project members, so beta testers depend on Resend.
- **Recovering from a join in another tab:** if a claim fails, the app reloads the profile first, and signed-in tabs without a profile re-check when they regain focus.
- **Failed profile lookups** show the real error; they're never treated as "no profile".

## 6. Search (client, `lib/itunes.ts`, `AlbumSearch.svelte`)

Artist results show one album each (title, year and cover, from one batched Apple lookup), so same-named artists can be told apart; the pick stores Apple's artist ID. The editor (`/me`) has a tab per kind, Artists, Songs, Albums, opening on Artists (`TAB_ORDER` in `_shared/itunes.ts`; `LIST_KINDS` is the storage order and must not change); `AlbumSearch` takes a `kind`. Song results are re-ranked (`rankSongs`) so the named artist comes first and karaoke, tribute and cover versions sink. Drafts are kept per kind in localStorage.

- **Apple** (browser → iTunes Search, CORS allowed): 250ms debounce, aborted on new input, cached per term. Singles are filtered out. Editions are grouped by artist plus normalised title. List-year releases sort first.
- **MusicBrainz** (browser → `/api/musicbrainz`): 700ms debounce. Results Apple already has (same artist and normalised title) are dropped; up to 8 extras are appended, tagged.
- **Added by a member** (browser → PostgREST, `lib/shared-search.ts`): 400ms debounce. Hand-added and MusicBrainz entries (`source` custom or musicbrainz) already on someone's list (`list_items!inner`), matched with `ilike` per word on title or artist (name for artists); filter syntax characters are stripped (`filterWords`). Up to 5, placed after Apple and before MusicBrainz, which drops results they already cover (same artist and title, or same MBID). Picking one keeps its real negative id, so `save-list` takes it as `{ id }` and no duplicate is made. Failures are silent.
- **Hand-added:** "Can't find it? Add it yourself" (artist and album, up to 200 characters each).
- **Picks** carry their source until they're saved: Apple ids, MusicBrainz MBIDs with a temporary id, custom albums with a temporary id. After a save, the server's albums (real ids) replace the draft.

## 7. Taste

### 7.1 Shared entries

`affinities()` in `lib/ranking.ts`: per pair, `Σ(11 − ra)(11 − rb)/100` over shared entries. Albums, songs and artists are pooled with combined ids (`encodeEntry`: id × 3 + kind) so they never collide. In the graph, steps can count pairs with ≥ 2. "Closest" everywhere (person pages, Shared Taste, Tastemakers, Closest pairs) uses `tastePairs` in `lib/taste.ts`: shared entries (a rank-weighted cosine over each pair's own picks) blended 50/50 with related artists (a kernel cosine through the artist map), each 0..1. See RELATEDNESS.md §5.

### 7.2 Related artists (the artist map)

How it works, end to end: [RELATEDNESS.md](RELATEDNESS.md). Design, measurements and decisions: [ARTIST_MAP.md](ARTIST_MAP.md). Pipeline: `scripts/artist-map/`, run by `.github/workflows/artist-map.yml`.

- **Which artist:**
  - a member's MusicBrainz pick (`picked`);
  - their Apple artist pick, linked to MusicBrainz (`id-link`);
  - an album or song from our lists that MusicBrainz attributes to them (`catalogue`);
  - a clear name match, or 10× the ListenBrainz listeners of the next candidate (`heuristic`);
  - otherwise nothing.

  Discogs IDs come from MusicBrainz's links, or by album title in the Discogs dumps. Stored in `artist_ids`.
- **Signals** (`artist_signals`):
  - ListenBrainz similar artists;
  - Discogs style fingerprints (rare styles weigh more);
  - labels (small labels weigh more; "Not On Label" ignored);
  - credited people (busy people weigh less; technical and admin roles ignored).
- **Score** per pair of listed artists: `min(1, 0.3·listening + 0.7·style + 0.2·labels + 0.2·credits)`. Kept when ≥ 0.1, top 50 per artist, with step count (`hops`) and a one-line explanation (`why`: a shared label, person, styles, or listeners) in `artist_similarity`.
- **Schedule:** daily in GitHub Actions (new artists, ListenBrainz refresh after 30 days, rescore); monthly by hand from the owner's Mac (`scripts/artist-map/monthly-from-mac.py`: Discogs dumps, streamed, ~5 minutes of processing for 19.7M releases), because data.discogs.com blocks GitHub's runners. Each run is logged in `artist_map_runs`.
- **People:** `artistAffinities` in `lib/ranking.ts` compares two people's artists through these scores (rank-weighted kernel cosine, normalised by each list's similarity to itself, so 0..1).
- **Graph:** springs are 50% shared picks and 50% related artists, scaled so the closest pair is 1. The related-artists checkbox (`related=off`; old `wxyc=off` links still work), shown only when "Pull by taste too" is on, turns related artists off.
- **Why two people are close** (`pairWhy`/`whyLine` in `lib/taste.ts`): the strongest related pair of *different* artists between them (rank-weighted map score) with its `why` ("MUNA and Remember Sports (both on Saddle Creek)"), and the styles in both their top threes. Shown under each person in Shared Taste (top 10) and Closest taste on person pages.

### 7.3 Styles (`lib/styles.ts`)

- **Per artist:** Discogs styles from `artist_signals.styles` (`s:` keys; genres, `g:`, only for artists with no styles), as shares summing to 1.
- **Per member:** rank-weighted mix over their artists with styles ((11 − best rank)/10 across every list). "Top styles" are the top three; under 15% for the top one reads as "All over the map".
- **Across people** (`rankStyles`): each member's shares sum to 1, so everyone counts equally. Used by the home page's Styles tab, the graph's Shared Media ("Top styles within n of @x"), person pages ("Your top styles") and poster styles columns.

## 8. Graph and circle charts (`/graph`)

- **Surface and controls:** the graph sits on light paper (`--paper-*`, tinted from the ground) for clarity; palette edge colours are darkened to read on it (`onPaper` in `graph.ts`), and labels get a paper halo. The sidebar sentence's first dropdown picks what the circle chart ranks: artists, songs, albums or styles (the graph itself pools every kind). A strip along the bottom of the stage holds "Pull by taste too" and, when that's on, the related-artists checkbox. "What counts as a step" is a dropdown inside the sidebar's sentence ("Top artists within 2 of @x, counting invites and connections").
- **Rendering:** d3-force on a canvas, with d3-zoom (zoom only on the background). Nodes can be dragged; a press without movement is a tap. Nodes are each person's block avatar (`avatarCanvas` in `avatar.ts`). "Re-center" (`GraphView.recenter`) fits every node into view, clearing any zoom or pan.
- **Layout:** one force layout. Invites and connections pull the same: `TIE_PULL` (0.9) divided by √(the busier person's tie count), so someone tied to everyone (the root invited most of the first members) doesn't hold them all in a ring and the ties among them can sort them into groups. More charge doesn't do this: it spreads everyone evenly. (`SOCIAL_WEIGHT` in `social.ts` still weights invites above connections in the poster's still neighbourhood picture.) With taste on (the default; `taste=off` in the URL turns it off), every pair with shared picks or related artists also gets a spring proportional to their similarity, capped at about a typical tie's pull (`TASTE_PULL` in `graph.ts`: 0.25 at the most similar pair) so who-knows-whom shapes the map and taste nudges it. Taste springs only pull (`pullOnly`): their rest length grows as similarity falls, so an ordinary spring would push a weakly matched pair apart, out of the group their connections hold them in. Charge and collision keep nodes apart. The first layout starts from a **spectral layout** of the ties (`spectral.ts`: the 2nd and 3rd eigenvectors of the normalized adjacency, deterministic), so groups start apart instead of settling into a ring around someone tied to everyone; people added to an existing layout start at the middle of the people they're tied to. Forces are phased: each layout starts with collision off and the heat held for 100 ticks so nodes can pass through each other and groups gather, then collision fades in (`GHOST_TICKS`, `SOLID_RAMP`). (The old "By invite" rings layout is gone.)
- **Lines:**
  - **Invites and connections:** solid lines in the palette's invite colour, invites heavier (2.5px against 1.25px).
  - **Style matches:** thin solid lines in the taste colour. These are the closest 10% of all member pairs by taste distance (1 − the similarity the taste layout pulls with: shared picks plus related artists), among pairs with any overlap.
  - **The centre person's nearest three:** bold dotted taste-colour lines, fading from the closest to the third.
  - A key under the canvas explains all four (Invited, Connected, Style match, Nearest 3). Other taste links pull in the layout but aren't drawn.
- **Sidebar:** two tabs. *Shared Media*: the circle chart, whose sentence holds three dropdowns (what to rank, whose circle, what counts as a step) and a step stepper. *Shared Taste*: "Closest to @x", everyone with any overlap ranked by closeness (avatar, shared picks, a bar, a "Style match" tag for the closest 10% of pairs, and a why line for the top 10); the top three carry the same fading accent as their graph lines; tapping a person re-centres.
- **Circle charts:** "Top artists (or songs, albums, styles) within n of @x, counting invites and connections (or those and shared taste)", with the kind chosen by the sentence's first dropdown. Breadth-first search over invites and connections (or those plus pairs with ≥ 2 shared entries); a Borda ranking over just those people; +/− against the overall chart. URL state: `center`, `n`, `via` (`people` or `taste`; the old `invites` reads as `people`), `taste`, `related`. The home page's chart scope counts steps the same way.
- **Accessibility:** a text list of the people in the circle, grouped by step. The canvas is `aria-hidden`.

## 8a. Connections (`social.ts`, `connections.svelte.ts`, `PeoplePanel.svelte`)

- **Model:** two kinds of tie. Invites (`profiles.referred_by`) are permanent and pull hardest. Connections (`connections`) are mutual: one link per pair that either person can add or remove; the last call wins.
- **Writes:** each tap updates the screen at once and queues one `set_connection(other, on)` call. Calls go out one at a time in tap order, and each states the end state rather than toggling, so the database lands where the last tap left it (`applyOps` in `social.ts` is the same rule, tested). If a call fails, the list reloads from the database once the queue is empty. The world cache is dropped when the queue empties.
- **People tab** (`/me?tab=people`, the fourth tab after the lists): a map on paper, centred on you, using `GraphView` without taste. People within two steps (your invites, connections and theirs) are drawn in full; everyone else is faded but still tappable. Your invites and connections get an outline. Taps redraw lines without re-running the layout, so nobody moves under your finger; "Tidy up" re-runs it. Beside it: your invites (locked), your connections (Remove), and "Find someone" (a handle filter, nearest first, Connect). The list does everything the map does, for keyboards and screen readers.
- **Community:** `community(world, uid, steps)` is everyone within `steps` invites or connections, not counting the person; the poster uses it.

## 8b. Inviting (`InviteSheet.svelte`, `invite.svelte.ts`)

- **Where:** an Invite button in the masthead for signed-in members, and automatically after the first publish of each list kind (`publish()` in `Me.svelte`); later publishes offer an "Invite friends" link instead. `/me` keeps its own Invite friends section.
- **What:** a native `<dialog>` with `InviteLink` (copy, share, `InviteEmail`) and `PosterBuilder`, fed from a fresh `loadWorld()` (the member's posted lists, artists first, and their top styles). Behind it, the member's #1 as a static dithered field in their ink (`DitherField.svelte`).

## 9. Poster (`lib/poster.ts`, `PosterBuilder.svelte`)

- **Process:** canvas 2D, using the current ground, palette ink and fonts (waits for `document.fonts`). Covers come from mzstatic or the Cover Art Archive with CORS, so the canvas stays exportable.
- **What's on it:** up to three columns, each "My" or "Friends'" albums, songs, artists or styles (`lib/posterColumns.ts`). Friends are `community(world, me, steps)` from `lib/social.ts`, not counting the member; a stepper sets the steps (default 1). Friends' columns are ranked with `rankAlbums` (or `rankStyles` for styles) over just those people. A column needs at least 5 entries; the builder says why one is left off. One column draws the single-list layout, two or three draw `renderCombined`. The card always uses the first list.
- **Columns:** titled "Top X" or "Friends' top X"; by default the member's own lists, artists, songs, albums. The steps stepper goes up to "all".
- **Header:** "#1 picture" (the first drawn column's #1 as a dithered field; the crop resets when that #1 changes; with a crop the member can drag and zoom in `CropPicker.svelte`, passed as `fit`) or "Your people" (`posterPeople` → `egoLayout(world, me, 2)`, run to rest up front so it's deterministic).
- **Data:** the builder loads the world itself (props `member`, `lists`, `styles` unchanged). Once the People tab has loaded, its live connections replace the cached ones, so taps on `/me` reach the poster at once.
- **Formats:** feed 1080×1350, story 1080×1920, plus a 1200×630 card for link previews (DESIGN.md §7).
- **Share:** `navigator.share({ files })` where supported, otherwise Download.
- **Upload:** the chosen format and the card go to Storage at `posters/<user_id>/2026-<format>.png`.

## 10. Link previews (`web/functions/`)

`/i/:code` and `/u/:handle` run Pages Functions (shared code in `web/preview/`):

1. Fetch `index.html` from assets.
2. Look the person up with the publishable key (`invite_preview` for codes).
3. Rewrite the title, description and `og:image` (the member's card if it exists, else `/og.png`) with `HTMLRewriter`.
4. Cache for 5 minutes.

On any failure they return the plain page. Every other route uses the static `og.png`.

## 11. Theme

`theme.svelte.ts` holds the palette (`chamonix`, `acadia`, `olympic`, `arches`) and ground (`olive`, `palette`, `ink`). It reads them from the URL (`palette=`, `ground=`) or localStorage, and writes CSS variables. Canvases read through `role()`, `inkFor()` and `groundColor()`, and re-render when either changes. See DESIGN.md §2.

## 12. Beta tools

- **Feedback:** the floating Feedback button (bottom right of every page; the footer's "send feedback" link opens it too) needs no account. `submit_feedback` stores the text, contact, page, and handle if signed in. The panel links to the design-directions board.
- **Beta markers:** the BETA pill by the wordmark (links to `/beta`) and on the Feedback button.
- **Errors:** `lib/telemetry.ts` sends browser errors, unhandled rejections, failed saves and failed profile loads to `log_client_error` (deduplicated, at most 20 per session).
- **Reading them:** `supabase db query --remote "select * from feedback order by at desc"` (and the same for `client_errors`).
- **GitHub:** `.github/ISSUE_TEMPLATE/feedback.yml` is a two-field issue form; the about page links to it.

## 13. Repo layout

```
/
├─ README.md, PRODUCT.md, DESIGN.md, AGENTS.md (CLAUDE.md → AGENTS.md)
├─ docs/                  ARCHITECTURE.md (this file), PLAN.md, LOCAL_DEV.md, RELATEDNESS.md, ARTIST_MAP.md
├─ web/                    the app (Vite, Svelte 5, TypeScript)
│  ├─ src/routes/          one component per page
│  ├─ src/lib/             state, rendering, search, ranking, tests (*.test.ts)
│  ├─ src/styles/          tokens.css, base.css
│  ├─ functions/, preview/ Pages Functions: link previews, api/musicbrainz
│  ├─ public/              og.png, favicon.svg, apple-touch-icon.png
│  ├─ .env.production      public Supabase URL and key (committed on purpose)
│  └─ wrangler.toml        Pages project config
├─ supabase/
│  ├─ migrations/          schema history (never edit an applied one)
│  ├─ schema.sql           read-only snapshot of production's schema (scripts/schema/refresh.sh)
│  ├─ functions/           save-list, send-invite, _shared (itunes, musicbrainz, names, invite-email)
│  ├─ templates/sign-in.html
│  ├─ tests/core.test.sql  pgTAP
│  ├─ seed.sql             local dev seed: 8 members, lists of every kind, artist map, connections (docs/LOCAL_DEV.md)
│  └─ config.toml          LOCAL settings (never push it whole; see AGENTS.md)
├─ scripts/demo/           add or remove demo members (production design review)
├─ scripts/artist-map/     the artist map pipeline (daily in Actions; monthly-from-mac.py)
├─ scripts/schema/         refresh.sh: regenerate supabase/schema.sql from production
├─ .claude/                impeccable skill and agents for Claude Code
├─ .github/workflows/     artist-map.yml (daily artist map)
└─ .github/ISSUE_TEMPLATE/ feedback form
```
