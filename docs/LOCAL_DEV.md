# Running Wrapped Together locally

How to run the whole site on your own machine against a local database, with test members already in it. Nothing here touches production. For shipping changes to production, see [AGENTS.md](../AGENTS.md).

## What runs where

| Piece | Locally | Address |
|---|---|---|
| Postgres, Auth, Storage, REST | `supabase start` (Docker) | API http://127.0.0.1:54321, DB port 54322 |
| Supabase Studio (table browser) | same | http://127.0.0.1:54323 |
| Mailpit (catches every email) | same | http://127.0.0.1:54324 |
| Edge Functions (`save-list`, `send-invite`) | `supabase functions serve` | http://127.0.0.1:54321/functions/v1/… |
| Web app | `npm run dev` in `web/` | http://localhost:5173 |
| MusicBrainz search proxy (`/api/musicbrainz`) | **not local**: Vite forwards `/api` to the live site | wrapped-together.pages.dev |
| Link previews (`/i/…`, `/u/…` Pages Functions) | not served by Vite | test after deploy |

## Prerequisites

- **Docker Desktop**, running.
- **Supabase CLI 3.5 or later** (`brew install supabase/tap/supabase`; check with `supabase --version`).
- **Node 24** or later (CI uses 24).

## First run

From the repo root:

```bash
supabase start          # first time pulls images; prints the local URLs and keys
supabase db reset       # applies every migration, then supabase/seed.sql
```

Then point the web app at the local stack. `web/.env.example` points at **production**, so don't copy it unchanged:

```bash
cd web
cat > .env.local <<EOF
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=$(supabase status -o env | sed -n 's/^ANON_KEY="\(.*\)"$/\1/p')
EOF
npm install
npm run dev             # http://localhost:5173
```

`.env.local` is ignored by git, and the local anon key is the same fixed demo key on every machine, so it's not a secret.

You should see the home page with charts for artists, songs and albums. If the page is empty, check that `.env.local` has the local URL (Vite only reads it at startup, so restart `npm run dev` after editing it).

## Signing in

The site only offers magic links. Locally they never leave your machine:

1. Click Sign in and enter a seeded address, for example `bee@test.local`.
2. Open Mailpit at http://127.0.0.1:54324 and click the link in the email.

It uses the same template as production (`supabase/templates/sign-in.html`), so this also tests the `token_hash` flow.

Every seeded account also has the password `localpass123`. The site has no password form; the password is for scripts and browser tests, which sign in with a password grant and put the session in `localStorage` under `sb-127-auth-token` (see Testing in AGENTS.md).

## The test database

`supabase/seed.sql` is a small, fixed world that gives every page something to show. It runs on every `supabase db reset` and never runs in production (`supabase db push` doesn't seed).

**Members** (all `@test.local`, password `localpass123`):

| Handle | Invited by | Lists | Worth knowing |
|---|---|---|---|
| owner | (root) | artists, songs, albums | Admin and `root_email`; invite link `/i/WRAP2026`; has profile links |
| bee | owner | artists, songs, albums | Invite link `/i/BEE22222`; sent the sample feedback |
| cat | owner | artists, songs, albums | Lists the hand-added artist "The Basement Tapes" |
| dan | owner | artists, albums | |
| eve | bee | artists, songs, albums | |
| fay | bee | albums only | |
| gus | cat | artists, albums | |
| hal | eve | songs, albums | Lists the hand-added song "Garage Hymn" |
| (none) | | | `new@test.local`: signed up but has no profile, so signing in leads to claiming a handle. Use an invite link above. |

Other members' invite codes are random on each reset: `select p.handle, i.code from invites i join profiles p on p.id = i.owner_id;`

**Also seeded:**

- **Entries:** 24 albums, 13 songs and 20 artists with real Apple ids and artwork, so the links and covers work; plus one hand-added song and artist (negative ids, `source = 'custom'`), made by the same functions `save-list` uses.
- **Artist map:** `artist_ids`, `artist_signals.styles` and 16 `artist_similarity` pairs, with two finished runs in `artist_map_runs`. This is a hand-made stand-in, not pipeline output: enough to light up styles, "closest taste" and the graph's related-artist links. "The Basement Tapes" is deliberately unmatched, and Little Simz has a genre but no styles, like real gaps.
- **Connections:** bee–cat, dan–gus, fay–hal, cat–eve (separate from invites).
- **Owner's inbox:** one `feedback` row and one `client_errors` row.

**Changing it:** edit `supabase/seed.sql` and run `supabase db reset`. Keep it small and keep the rules the database enforces: 5 to 10 distinct entries per list, Apple ids positive, custom and MusicBrainz ids negative, `artist_similarity` pairs stored with `a < b`, and connections never between someone and the person who invited them. Artist keys are the listed name trimmed and lower-cased. If you add an Apple entry, use its real id (look it up with `https://itunes.apple.com/lookup?id=…`) so its links work. The pgTAP tests empty the tables before they run, so they don't depend on the seed.

**Starting over:** `supabase db reset` wipes the local database, including anything you created in the browser, and reseeds it.

## Edge Functions

Saving a list and emailing invites go through Edge Functions. Without `functions serve`, the site loads and shows data, but Publish and Send fail.

```bash
supabase functions serve      # repo root; reloads on save
```

- **`save-list`** needs nothing extra. It calls iTunes and MusicBrainz from your machine to verify picks, so it needs the network (and MusicBrainz sometimes answers 503 "busy"; it retries).
- **`send-invite`** needs `RESEND_API_KEY`, and by default sends **real email** through Resend with links to the **production** site. Locally, point it at a stand-in instead. Create `supabase/functions/.env` (git-ignored):

  ```
  RESEND_API_KEY=dummy
  RESEND_API_URL=http://host.docker.internal:8787/emails/batch
  SITE_URL=http://localhost:5173
  ```

  Run a stand-in that prints each batch and answers 200 (the function only checks for a 2xx):

  ```bash
  node -e "require('http').createServer((q,s)=>{let b='';q.on('data',c=>b+=c);q.on('end',()=>{console.log(b);s.end('{\"data\":[]}')})}).listen(8787)"
  ```

  Then `supabase functions serve --env-file supabase/functions/.env`. Never put the real Resend key in that file.

## Tests and checks

```bash
cd web && npm test && npm run check && npm run build   # unit tests, types, build
supabase test db                                       # pgTAP, repo root, needs the stack running
```

## The artist map pipeline (optional)

You don't need it: the seed already has a map. To run the real pipeline against your local database, **set `SUPABASE_URL` explicitly**, because it otherwise falls back to the production URL in `web/.env.production`:

```bash
eval "$(supabase status -o env | grep -E '^(API_URL|SERVICE_ROLE_KEY)=')"
SUPABASE_URL=$API_URL SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY node scripts/artist-map/run.ts daily
```

It calls ListenBrainz over the network and rewrites the seeded map. `supabase db reset` brings the seeded one back.

## How local differs from production

- **Grants:** the local stack grants table privileges to `anon` and `authenticated` by default; hosted Supabase doesn't. A page can work locally and fail in production if a migration forgot a `grant`. pgTAP checks the important ones; see Database in AGENTS.md.
- **Auth settings:** `supabase/config.toml` is local-only. Never push it whole (AGENTS.md explains how to change one production setting).
- **Email:** Mailpit catches sign-in emails locally; production sends through Resend.
- **Pages Functions:** link previews and the MusicBrainz proxy run on Cloudflare only. In dev, MusicBrainz search uses the live proxy, which is read-only.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `supabase start` fails pulling a PostgREST image | Delete `supabase/.temp/rest-version` and start again. |
| Port already in use (54321–54324) | Another Supabase project is running: `supabase stop --project-id <other>` or `docker ps` to find it. |
| Home page empty or "couldn't load" | `.env.local` still points at production or has the wrong key; fix it and restart `npm run dev`. |
| Publish fails with a network error | `supabase functions serve` isn't running. |
| `supabase db query -f file.sql` fails on a multi-statement file | Known local quirk: `docker exec -i supabase_db_wrapped-together psql -U postgres < file.sql` |
| Seed fails after a new migration | The migration changed a table the seed fills; update `supabase/seed.sql` in the same commit. |
