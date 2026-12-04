# Wrapped Together

An invite-only site where friends name their top artists, songs and albums of the year: five of each, up to ten, and one list is enough. Everyone's lists get wrapped together into one chart per kind. Each person gets a poster to share, and a graph shows who brought in whom and whose taste runs close.

**Live:** https://wrapped-together.pages.dev · **Status:** beta (December 2026), invite-only

## What's there

- **Lists:** artists, songs and albums (in that order everywhere), 5–10 each; search Apple Music, MusicBrainz and entries other members added, or add your own.
- **Charts:** on the home page, one per kind plus styles and two charts about people; signed-in members can narrow them to people within a few steps.
- **People:** a public page per member with their lists, block avatar, social links and closest taste.
- **Connections:** a People tab on `/me` where you add people you know (either of you can undo it); invites stay a separate, permanent tie.
- **Sharing:** an Invite button in the masthead with your invite link (copy, share, or email from the site) and a poster builder: three columns of your own or your friends' picks, under your #1 (cropped as you like) or a picture of your people, with a QR code for your invite.
- **Graph:** who brought in whom, who knows whom and (optionally) whose taste runs close, on a light canvas, with "top within n steps" charts.
- **Beta:** a Feedback button on every page and automatic error capture.

| Doc | What's in it |
|---|---|
| [PRODUCT.md](PRODUCT.md) | What it is, who it's for, what success looks like, the page modes |
| [DESIGN.md](DESIGN.md) | Visual system: ground and palettes, dither and pixel motifs, type, components |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Stack, data model, functions, every flow |
| [docs/PLAN.md](docs/PLAN.md) | What's done, what's left, ideas |
| [docs/RELATEDNESS.md](docs/RELATEDNESS.md) | How relatedness works: artist matching, signals, pair scores, member closeness, styles |
| [docs/ARTIST_MAP.md](docs/ARTIST_MAP.md) | The artist map: related artists and styles from ListenBrainz and Discogs |
| [docs/LOCAL_DEV.md](docs/LOCAL_DEV.md) | Running it locally: setup, the test database and its members, functions, troubleshooting |
| [AGENTS.md](AGENTS.md) | Operating notes and gotchas: deploy order, production config, testing |
| [supabase/schema.sql](supabase/schema.sql) | Read-only snapshot of production's schema (tables, functions, policies, grants); refresh with `scripts/schema/refresh.sh` |

## Stack

- **Web:** Vite, Svelte 5 and TypeScript in `web/`, on Cloudflare Pages, with Pages Functions for link previews and the MusicBrainz search proxy (`/api/musicbrainz`).
- **Backend:** Supabase: Postgres with row-level security, email magic-link auth sent through Resend, two Edge Functions (`save-list`, `send-invite`), and Storage for posters.
- **Email:** Resend, from `noreply@wrapped.tyfi.computer` (sign-in through Supabase's SMTP; invites through Resend's API).
- **Music data:** Apple Music (iTunes Search and Lookup), MusicBrainz with the Cover Art Archive, hand-added entries, and entries other members already added.
- **Taste data:** shared entries, plus related artists from an artist map built from [ListenBrainz](https://listenbrainz.org) and the [Discogs data dumps](https://data.discogs.com) (`scripts/artist-map/`: daily in GitHub Actions; the monthly Discogs step runs by hand).
- **Colors:** [NatParksPalettes](https://github.com/kevinsblake/NatParksPalettes).

## Develop

```bash
# Database (repo root; needs Docker)
supabase start                 # local Postgres, Auth, Storage, Mailpit
supabase db reset              # migrations + the dev seed (supabase/seed.sql)
supabase functions serve       # save-list and send-invite on :54321 (send-invite needs RESEND_API_KEY;
                               #   point RESEND_API_URL at a stand-in to test without emailing anyone)
supabase test db               # pgTAP tests

# Web
cd web
cp .env.example .env.local     # then set VITE_SUPABASE_URL=http://127.0.0.1:54321 and the ANON_KEY
                               #   from `supabase status` (the example points at production)
npm install
npm run dev                    # http://localhost:5173
npm test                       # unit tests (vitest)
npm run check                  # svelte-check / TypeScript
npm run build
```

Sign in as a seeded member (for example `bee@test.local`) and open the link from Mailpit at http://127.0.0.1:54324; scripts can use the password `localpass123`. [docs/LOCAL_DEV.md](docs/LOCAL_DEV.md) has the full walkthrough and what the test database contains.

Production changes (migrations, functions, auth settings) follow [AGENTS.md](AGENTS.md); the order matters.
