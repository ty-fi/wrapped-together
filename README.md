# Wrapped Together

An invite-only site where friends name their top albums of the year: five, up to ten. Everyone's lists get wrapped together into one chart. Each person gets a poster to share, and a graph shows who brought in whom and whose taste runs close.

**Live:** https://wrapped-together.pages.dev · **Status:** beta (December 2026)

| Doc | What's in it |
|---|---|
| [PRODUCT.md](PRODUCT.md) | What it is, who it's for, what success looks like, the page modes |
| [DESIGN.md](DESIGN.md) | Visual system: ground and palettes, dither and pixel motifs, type, components |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Stack, data model, functions, every flow |
| [docs/PLAN.md](docs/PLAN.md) | What's done, what's left, ideas |
| [AGENTS.md](AGENTS.md) | Operating notes and gotchas: deploy order, production config, testing |

## Stack

- **Web:** Vite, Svelte 5 and TypeScript in `web/`, on Cloudflare Pages, with two Pages Functions for link previews.
- **Backend:** Supabase: Postgres with row-level security, email magic-link auth sent through Resend, two Edge Functions (`save-list`, `search-musicbrainz`), and Storage for posters.
- **Album data:** Apple Music (iTunes Search and Lookup), MusicBrainz with the Cover Art Archive, and hand-added albums.
- **Taste data:** shared albums, plus related artists from the [WXYC semantic index](https://github.com/WXYC/semantic-index).
- **Colors:** [NatParksPalettes](https://github.com/kevinsblake/NatParksPalettes).

## Develop

```bash
# Database (repo root; needs Docker)
supabase start                 # local Postgres, Auth, Storage, Mailpit
supabase db reset              # migrations + the 8-member dev seed
supabase functions serve       # save-list and search-musicbrainz on :54321
supabase test db               # pgTAP tests

# Web
cd web
cp .env.example .env.local     # set VITE_SUPABASE_ANON_KEY from `supabase status`
npm install
npm run dev                    # http://localhost:5173
npm test                       # unit tests (vitest)
npm run check                  # svelte-check / TypeScript
npm run build
```

Seeded test members sign in with password `localpass123` (for example `bee@test.local`). Local sign-in emails land in Mailpit at http://127.0.0.1:54324.

Production changes (migrations, functions, auth settings) follow [AGENTS.md](AGENTS.md); the order matters.
