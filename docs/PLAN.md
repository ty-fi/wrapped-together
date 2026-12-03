# Plan and status

Updated 2026-12-03. The site is live at https://wrapped-together.pages.dev and in pre-beta.

## Done

| Area | What's there |
|---|---|
| Foundations | Repo `ty-fi/wrapped-together`; Cloudflare Pages from `main`; Supabase project with 8 migrations; Resend SMTP with a branded sign-in email |
| Joining | Invite links, invite landing with the inviter's #1, email links that work in any browser, handle claim, root claim for the owner, recovery from joining in another tab |
| Lists | Albums, songs and artists, each 5–10 entries (any one list counts); search across Apple Music and MusicBrainz; hand-added albums; drag and keyboard reordering; drafts survive reloads; server-verified saves |
| Pages | Home patchwork and chart preview, person pages with links and closest taste, "Our 2026, wrapped" chart, graph with circle charts, how it works, beta checklist, not found |
| Sharing | Feed and story posters (pick which lists go on them) with a QR invite code; a link card; per-person link previews for `/i/` and `/u/` links |
| Taste | Shared albums plus WXYC related artists (fuzzy matched, cached, backfilled); a taste-weighted graph layout |
| Design | Dither system, pixel refine-in, gradual muted background, four NatParksPalettes palettes, three grounds, triangle-shows style footer |
| Beta tools | Feedback form, automatic error capture, GitHub issue form, demo-data scripts |
| Profiles | Optional Instagram, Bluesky, Last.fm, Rate Your Music, Bandcamp and website links |
| Tests | 34 unit tests (vitest), 52 database tests (pgTAP), browser runs of each main flow against the local stack |

## Before beta testers arrive

1. **Remove the demo members** from production: `supabase db query --remote --yes -f scripts/demo/remove_demo.sql`.
2. **Post your own list** as @tyfi, so testers see a real one first.
3. **Test on real phones:**
   - the sign-in email arrives and opens the app;
   - sharing a poster to an Instagram story;
   - link previews in iMessage, WhatsApp and Instagram DMs.
4. **Pick the defaults** you want visitors to see first: palette (Chamonix?) and ground (olive?).

## During beta

- Read `feedback` and `client_errors` daily (queries in AGENTS.md); fix what comes up.
- Watch MusicBrainz "busy" rates. If they hurt, cache search results in the database, or move the proxy to Cloudflare (whose outbound IPs differ from Supabase's).
- Check Resend's daily limit (100 emails a day on the free plan) if many people join at once.

## Not done yet

- **Design pass** with impeccable: `critique` on the person page, poster and editor; `audit`; `polish`.
- **Graph performance** with about 300 members on a mid-range phone.
- **CI:** a GitHub Action running `npm test`, `npm run check`, `npm run build` and `impeccable detect`. Nothing runs automatically today.
- **Retire the old Cloudflare project** (`our-top-ten`) and its Supabase redirect URLs.
- **Dependabot** for `web/package.json`.

## Ideas

- Merge editions in the chart (an `album_aliases` table), so the deluxe and standard editions count as one.
- Past years and an archive (the schema already keys lists by year).
- A graph mode with albums as nodes (people ↔ albums).
- Send in-app feedback to GitHub issues automatically (needs a GitHub token in Supabase secrets).
- Per-person poster themes from their own palette choice.
