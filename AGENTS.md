# Working on Wrapped Together

Operating notes for anyone (human or agent) changing this repo. Read ARCHITECTURE.md for how it works; this file covers how to change it without breaking production.

## Ship in this order

Production is three systems that deploy separately: the Supabase database, the Supabase Edge Functions, and the web app (Cloudflare builds every push to `main`, usually live in about 2 minutes).

1. **Migrations first:** `supabase db push --remote --yes`. The web code reads new columns as soon as it's live (for example, `profiles.links`); shipping the code first breaks every page that loads that table. Then refresh the reference schema: `scripts/schema/refresh.sh` (commit `supabase/schema.sql` with the migration).
2. **Functions second:** `supabase functions deploy <name> --yes`. The CLI refuses to deploy to production from an agent without an explicit yes, so ask the owner first.
3. **Code last:** `git push`.

Check after each step: query the live REST API with the publishable key, curl the function, and wait for the new bundle on `wrapped-together.pages.dev` (grep it for a new string).

## Database

- **Never edit an applied migration.** Add a new one.
- **What exists now:** read `supabase/schema.sql`, a snapshot of production (with its real grants). It's for reading only; migrations are the source of truth.
- **Service role needs grants too.** Edge Functions use the service role, and hosted Supabase doesn't grant it table privileges by default either: `send-invite` once couldn't read `invites` in production. Grant what each function reads or writes, and test it in pgTAP.
- **Grant privileges explicitly.** Hosted Supabase no longer grants table privileges to `anon` or `authenticated` by default; the local stack still does. A missing `grant select` once made every page fail in production while every local test passed. Every new table needs its grants (and revokes) in its migration, and `supabase/tests/core.test.sql` checks the important ones with `has_table_privilege`.
- **Writes go through security-definer RPCs or the `save-list` function.** Tables have no write policies for `anon` or `authenticated`.
- **Local quirks:** `supabase db query -f` can't run multi-statement files against the local stack (it works with `--remote`). Locally, pipe them through `docker exec -i <supabase_db_container> psql -U postgres`.

## Production auth and config: never push `supabase/config.toml` whole

`supabase/config.toml` is the **local** configuration. Pushing it would overwrite production settings such as email confirmations, MFA and pool sizes. To change one production setting:

1. Make a temporary folder containing `supabase/config.toml` with only `project_id` and the keys to change (plus any files they reference, such as templates).
2. `supabase config diff --workdir <dir> --remote=ydjsuchsmylgwegotwhq`: the counts must show only your intended `update`s (`remote_only` entries are left alone).
3. `supabase config push --workdir <dir> --remote=ydjsuchsmylgwegotwhq --yes`, then diff again: `update` should be 0.

This is how the auth URLs and the email template were set.

**Email:** custom SMTP through Resend is on (sender "Wrapped Together" <noreply@wrapped.tyfi.computer>; `wrapped.tyfi.computer` is the domain verified in Resend, and every sender address must be on it). Supabase only allows custom templates with custom SMTP. The template is `supabase/templates/sign-in.html`; its link is `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email`, verified in `session.svelte.ts`. If you change how sign-in is handled, keep the deployed site able to verify `token_hash` **before** pushing a template that relies on it.

## External services

- **Resend (invite emails):** `send-invite` calls Resend's API directly and needs the function secret `RESEND_API_KEY` (the same key as the SMTP password in Supabase Auth). Set it with `supabase secrets set RESEND_API_KEY=… --project-ref ydjsuchsmylgwegotwhq`; never commit it or paste it into chat. The free plan allows 100 emails a day across sign-in and invite emails; `claim_invite_sends` caps invites at 60 a day.

- **iTunes:** search runs in the browser (CORS `*`). Lookups happen server-side in `save-list`. Don't trust client album data.
- **MusicBrainz:** needs an identifying User-Agent and allows about 1 request per second per IP. Browsers can't set the User-Agent, so search goes through the Cloudflare Pages Function `web/functions/api/musicbrainz.ts` (edge-cached for every visitor; deploys with a push; in dev, Vite forwards `/api` to the live site). `save-list` verifies picks from Supabase. Both providers' outbound IPs are shared, so 503 "busy" answers are normal; both retry and back off. Query building and result trimming live in `_shared/musicbrainz.ts`. Don't add MusicBrainz calls in loops without spacing them.
- **Cover Art Archive:** only sizes 250, 500 and 1200 (`artworkAt` snaps to them). Not every release group has a front cover.
- **Artist map (related artists):** built by `scripts/artist-map/` from ListenBrainz (similar artists) and the Discogs data dumps (CC0: styles, labels, credits); design in `docs/ARTIST_MAP.md`. It runs daily in GitHub Actions (`.github/workflows/artist-map.yml`: new artists, ListenBrainz, rescoring), which needs the repository secret `SUPABASE_SERVICE_ROLE_KEY`. **The monthly Discogs step is manual**, because data.discogs.com blocks GitHub's runners (a Cloudflare challenge, HTTP 403): after the 1st of each month, from the owner's Mac, run `python3 scripts/artist-map/monthly-from-mac.py`. It takes the secret key from the Supabase CLI login without printing it and streams the dumps (~20 minutes). Last run 2026-12-04 (55 artists with Discogs fingerprints, 484 pairs). Start a daily run by hand: `gh workflow run artist-map.yml -f mode=daily`. Check runs: `select * from artist_map_runs order by at desc limit 5` (a failed run has `ok = false` and the error in `note`). Run locally: `SUPABASE_SERVICE_ROLE_KEY=… node scripts/artist-map/run.ts daily` (`SUPABASE_URL` defaults to **production**; set it to the local API to run locally, see docs/LOCAL_DEV.md); set `DISCOGS_DIR` to read downloaded dumps (`masters.xml.gz`, `releases.xml.gz`). The site reads `artist_similarity` and `artist_signals.styles` (members' top styles; the only public columns of that table). Keep the credit (graph, footer, about page).

## Data on production right now

- **Demo members:** the 14 fake design-review members were removed on 2026-12-03. To add them back for a review: `scripts/demo/make_demo_sql.py`; to remove them: `supabase db query --remote --yes -f scripts/demo/remove_demo.sql`.
- **Root:** the owner is @tyfi (`claim_root` only works for `app_settings.root_email`).
- **Admin page:** `/admin` (linked in the masthead for `profiles.is_admin`) connects any two members through `admin_set_connection` and lists every connection with who added it (`admin_connections`). Both functions check `is_admin` themselves.
- **Feedback and errors:** the floating Feedback button writes to `feedback`. Read it with `supabase db query --remote "select at, handle, contact, url, body from feedback order by at desc limit 20"` (and the same for `client_errors`).

## Cloudflare

Two Pages projects build from `main`: `wrapped-together` (current) and `our-top-ten` (old address, still accepted by Supabase auth). The old one can be deleted once nobody uses its URL. `web/wrangler.toml` names the project; both projects use root `web`, build `npm run build`, output `dist`.

## Testing

```bash
cd web && npm test && npm run check && npm run build   # vitest, types, build
supabase start && supabase db reset && supabase test db   # pgTAP (repo root)
```

- **Coverage:** 66 unit tests and 98 pgTAP tests as of 2026-12-06. The ranking maths is tested against the same fixture as the SQL views; keep them in sync.
- **Browser checks:** we've used `playwright-core` with `channel: 'chrome'` from a scratch folder, signing in seeded users by putting a password-grant session in `localStorage` under `sb-127-auth-token`. The local seed's users all use password `localpass123`; [docs/LOCAL_DEV.md](docs/LOCAL_DEV.md) lists them and what else `supabase/seed.sql` contains. When a migration changes a table the seed fills, update the seed in the same commit.
- **Supabase CLI:** use version 3.5 or later. If `supabase start` fails pulling a PostgREST image, delete `supabase/.temp/rest-version` (it pins the hosted version, which may not exist as an image).

## Where the words live

There's no single copy file; text sits next to the thing it labels.

| Text | File |
|---|---|
| Page copy (home and its charts, invite, sign-in, list editor, person page, graph) | `web/src/routes/<Page>.svelte` |
| How it works page | `web/src/routes/About.svelte` |
| Beta checklist | `web/src/routes/Beta.svelte` |
| Admin page (connect members) | `web/src/routes/Admin.svelte` |
| Masthead, footer and credits, forms, search, publish button, invite sheet, People tab, poster builder and its example | `web/src/lib/*.svelte` (`Masthead`, `Footer`, `FeedbackButton`, `InviteSheet`, `InviteLink`, `InviteEmail`, `EmailForm`, `ClaimHandle`, `AlbumSearch`, `LinksForm`, `PeoplePanel`, `PosterBuilder`, `PosterExample`, `CropPicker`) |
| Poster and link-card text | `web/src/lib/poster.ts` |
| Site title, description, default link preview | `web/index.html` |
| Per-person link previews (`/i/…`, `/u/…`) | `web/functions/i/[code].ts`, `web/functions/u/[handle].ts` |
| Sign-in email | `supabase/templates/sign-in.html` (push it to production as described above) |
| Invite email (subject, body) and its errors | `supabase/functions/_shared/invite-email.ts`, `supabase/functions/send-invite/index.ts` (both need a function deploy) |
| Save errors ("Couldn't reach MusicBrainz…") | `supabase/functions/save-list/index.ts` (needs a function deploy) |
| Database error wording (handle taken, bad invite) | mapped in `web/src/lib/ClaimHandle.svelte` |

Voice rules are in DESIGN.md §8. Edits to `.svelte` and `.ts` files under `web/` go live on the next push; no database step needed.

## Design

The impeccable skill and its design hook are installed for Claude Code (`.claude/`). The hook scans UI edits. DESIGN.md is the source of truth for the visual system; update it when you change a motif, token or component.
