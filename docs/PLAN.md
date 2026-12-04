# Plan and status

Updated 2026-12-04. The site is live at https://wrapped-together.pages.dev and ready for beta testers: email and the new-member flow are tested on a phone, and production holds only @tyfi.

## Done

| Area | What's there |
|---|---|
| Foundations | Repo `ty-fi/wrapped-together`; Cloudflare Pages from `main`; Supabase project with 13 migrations and a read-only schema snapshot (`supabase/schema.sql`); Resend email from `noreply@wrapped.tyfi.computer`; a local stack with a seeded test world (`docs/LOCAL_DEV.md`) |
| Joining | Invite-only during the beta. Invite links (Copy, Share, or emailed from the site), invite landing with the inviter's avatar and #1, email links that work in any browser, handle claim, root claim for the owner |
| Lists | Artists, songs and albums (tabs in that order, artists first), 5–10 each, any one counts. Search across Apple Music, MusicBrainz (Cloudflare proxy, edge-cached) and entries other members added; hand-added entries; drag and keyboard reordering; drafts survive reloads; server-verified saves |
| Pages | Home ("Wrapped, Together", everyone's #1, then the charts: Artists / Songs / Albums / Styles / Tastemakers / Closest pairs, each listing who picked what; signed-in members can narrow them to people within n steps; old `/chart` links land here), person pages with every posted list, avatars, links, styles and closest taste, graph (light surface, avatar nodes, Re-center; invites and connections pull people together, "Pull by taste too" adds taste; related-artist links) with per-kind circle charts, how it works, beta checklist |
| Connections | "People who know each other": one link per pair that either person can add or remove from the People tab on `/me` (a map centred on you plus a list with search). Invites are a separate, permanent and stronger tie. Taps are idempotent ("on"/"off", last one wins) |
| Sharing | An Invite button in the masthead (and after a first publish) opens the invite sheet: invite link, invite emails (limited, addresses never stored) and the poster builder, which is also on `/me` and your own person page. The poster has three columns, each "My" or "Friends'" artists, songs, albums or styles, and a header that's either the first column's #1, dithered and croppable, or "Your people" (your connections within two steps). Feed and story sizes with a QR invite code; link cards; per-person link previews |
| Taste | Shared entries plus related artists from the artist map (ListenBrainz daily in GitHub Actions; Discogs styles, labels and credits monthly, run by hand from the owner's Mac); members' top styles; "why" lines on related pairs; Tastemakers and Closest pairs charts. WXYC is retired |
| Design | Dither system, pixel refine-in, muted background, four NatParksPalettes palettes (Olympic by default), three grounds, block avatars, pixel-W favicon, triangle-shows style footer. Artists come first everywhere |
| Beta tools | BETA pills, floating Feedback button (first-visit nudge, shrinks to an icon on phones; links to the design board), automatic error capture, GitHub issue form, demo-data scripts, design-directions board (branch `design/options`) |
| Tests | 66 unit tests (vitest), 89 database tests (pgTAP), browser runs of each main flow |

## Before beta testers arrive

1. ~~Test email on your phone~~ (works, 2026-12-03).
2. ~~Walk through as a new member~~ (works; the test member was removed 2026-12-03).
3. **Post your songs and artists lists** as @tyfi, so those charts aren't empty.
4. ~~Pick the defaults~~: Olympic palette, olive ground.

## During beta

- Read `feedback` and `client_errors` daily (queries in AGENTS.md); fix what comes up.
- Watch Resend's daily limit (100 emails a day, free plan; invites are capped at 60).
- Watch MusicBrainz "busy" rates; if they bite, show "MusicBrainz is busy, trying again…" in search.
- Run the monthly Discogs step after the 1st of each month (AGENTS.md).
- Collect votes on the design board; then build the chosen direction as a style switch.

## Not yet tested (from the connections and poster work)

- The one-column poster with the "Your people" header.
- Share or Download after cropping the header picture.
- The poster graph with more than about 24 people.
- Screen-reader output for the crop control.

## Decided, on hold

- Spotify-style extras: a taste-twin card, a story sequence.
- Squashing migrations into one baseline: at the end of the beta, checked against production's grants.

## Not done yet

- **Design pass** with impeccable: `critique`, `audit`, `polish`.
- **Graph performance** with about 300 members on a mid-range phone.
- **CI:** a GitHub Action running the unit tests, type check, build and `impeccable detect`. Only the artist-map job runs automatically today.
- **Retire the old Cloudflare project** (`our-top-ten`) and its Supabase redirect URLs; delete the `design/options` branch after voting.
- **Dependabot** for `web/package.json`.
- **Custom domain** (optional): serve the site from `wrapped.tyfi.computer` so the site and email match.

## Ideas

- Merge editions in the chart (an `album_aliases` table), so deluxe and standard editions count as one.
- Past years and an archive (the schema already keys lists by year).
- A graph mode with albums as nodes (people ↔ albums).
- Send in-app feedback to GitHub issues automatically.
- Per-person poster themes from their own palette choice.
- Email updates to members (discussed, not decided). It would need an opt-in (`profiles.email_updates`), new wording on the How it works page, an unsubscribe link, and batching under Resend's daily cap.
