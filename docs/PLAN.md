# Plan and status

Updated 2026-12-03. The site is live at https://wrapped-together.pages.dev and ready for beta testers: email and the new-member flow are tested on a phone, and production holds only @tyfi.

## Done

| Area | What's there |
|---|---|
| Foundations | Repo `ty-fi/wrapped-together`; Cloudflare Pages from `main`; Supabase project with 10 migrations and a read-only schema snapshot (`supabase/schema.sql`); Resend email from `noreply@wrapped.tyfi.computer` |
| Joining | Invite-only during the beta. Invite links (Copy, Share, or emailed from the site), invite landing with the inviter's avatar and #1, email links that work in any browser, handle claim, root claim for the owner |
| Lists | Artists, songs and albums (tabs in that order, artists first), 5–10 each, any one counts. Search across Apple Music, MusicBrainz (Cloudflare proxy, edge-cached) and entries other members added; hand-added entries; drag and keyboard reordering; drafts survive reloads; server-verified saves |
| Pages | Home ("Wrapped, Together", everyone's #1, chart preview with Artists / Songs / Albums tabs), a chart per kind, person pages with every posted list, avatars, links and closest taste, graph (light surface, avatar nodes, Re-center, By taste / By invite) with per-kind circle charts, how it works, beta checklist |
| Sharing | "Invite friends" on `/me`: invite link, invite emails (limited, addresses never stored), and the poster builder. Feed and story posters (pick which lists) with a QR invite code; link cards; per-person link previews |
| Taste | Shared entries plus WXYC related artists; a taste-weighted graph layout |
| Design | Dither system, pixel refine-in, muted background, four NatParksPalettes palettes (Olympic by default), three grounds, block avatars, pixel-W favicon, triangle-shows style footer. Artists come first everywhere |
| Beta tools | BETA pills, floating Feedback button (first-visit nudge, shrinks to an icon on phones; links to the design board), automatic error capture, GitHub issue form, demo-data scripts, design-directions board (branch `design/options`) |
| Tests | 48 unit tests (vitest), 62 database tests (pgTAP), browser runs of each main flow |

## Before beta testers arrive

1. ~~Test email on your phone~~ (works, 2026-12-03).
2. ~~Walk through as a new member~~ (works; the test member was removed 2026-12-03).
3. **Post your songs and artists lists** as @tyfi, so those charts aren't empty.
4. ~~Pick the defaults~~: Olympic palette, olive ground.

## During beta

- Read `feedback` and `client_errors` daily (queries in AGENTS.md); fix what comes up.
- Watch Resend's daily limit (100 emails a day, free plan; invites are capped at 60).
- Watch MusicBrainz "busy" rates; if they bite, show "MusicBrainz is busy, trying again…" in search.
- Collect votes on the design board; then build the chosen direction as a style switch.

## Decided, on hold

- "People who know each other" connections (mutual confirmation, plus norms).
- Spotify-style extras: a taste-twin card, a story sequence.
- Squashing migrations into one baseline: at the end of the beta, checked against production's grants.

## Not done yet

- **Artist map:** replace WXYC with ListenBrainz + Discogs; design and phased plan in [ARTIST_MAP.md](ARTIST_MAP.md). Phases 0–2 done (100% coverage, 90% of pairs connected, won the blind test). Phases 3–4 built and tested locally; production rollout pending (migration, the GitHub secret, first runs).

- **Invite page #1:** `invite_preview` still shows the inviter's #1 album; making it artists-first needs a migration.

- **Design pass** with impeccable: `critique`, `audit`, `polish`.
- **Graph performance** with about 300 members on a mid-range phone.
- **CI:** a GitHub Action running the unit tests, type check, build and `impeccable detect`. Nothing runs automatically today.
- **Retire the old Cloudflare project** (`our-top-ten`) and its Supabase redirect URLs; delete the `design/options` branch after voting.
- **Dependabot** for `web/package.json`.
- **Custom domain** (optional): serve the site from `wrapped.tyfi.computer` so the site and email match.

## Ideas

- Merge editions in the chart (an `album_aliases` table), so deluxe and standard editions count as one.
- Past years and an archive (the schema already keys lists by year).
- A graph mode with albums as nodes (people ↔ albums).
- Send in-app feedback to GitHub issues automatically.
- Per-person poster themes from their own palette choice.
