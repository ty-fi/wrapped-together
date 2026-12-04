# Product: Wrapped Together

## What it is

An invite-only, year-end list swap for a group of friends and friends of friends. Each person names their top 5 artists, songs or albums of the year (up to 10 of each; one list is enough). The site:

- wraps every list into one shared chart, "Our 2026, wrapped"
- gives each person a page, a poster sized for Instagram (feed and story) with a QR code for their invite link, and link previews that show their poster
- maps the group: who invited whom, who knows whom (connections anyone can add from the People tab), and who sits close in taste, including through related artists from the artist map
- re-runs the chart for any corner of the group ("top artists within 2 steps of @sam")

The name nods to the year-end "wrapped" season. The design deliberately borrows none of Spotify's branding.

## Who it's for

A friend group and their friends: dozens to a few hundred people. Music people who already make year-end lists, including plenty of indie, local and self-released records, and want somewhere better for them than an Instagram story.

## What success looks like

- Someone opens a friend's link on their phone, signs in by email, and posts a list within five minutes.
- Nobody gives up because an album is missing: Apple Music, then MusicBrainz, then "add it yourself".
- The poster is good enough that people post it instead of a screenshot of their notes app.
- Each new person invites at least one more. The invite tree shows how the site spread.
- The chart, the taste clusters and circle charts start conversations: "wait, who else had this at #2?"

## Constraints

- **Invite-only.** A profile can only be created from an existing member's invite link. The owner (@tyfi) is the root of the tree.
- **Albums have one identity.** Every pick is an Apple Music album, a MusicBrainz release group, or a hand-added album deduplicated by artist and title, so the same record counts once in the chart.
- **Public to read.** Handles, lists, links, the chart and the graph can be seen by anyone with the URL. Emails are never shown.
- **Phone-first.** Most visits come from a link tapped in a group chat or story.
- **Free tiers.** Supabase, Resend, Cloudflare Pages. WXYC data is used under its noncommercial license; this is a personal project.

## Surfaces and their modes (impeccable vocabulary)

| Surface | Mode | Why |
|---|---|---|
| Home (`/`) | Persuade | First impression: "Wrapped, Together", everyone's #1, then the chart so far (Artists / Songs / Albums tabs, order only). |
| Invite landing (`/i/:code`) | Persuade | The visitor decides whether to join. |
| List editor (`/me`) | Operate | Search, pick, rank, publish, links; the People tab for connections. Precision over expression. |
| Person page (`/u/:handle`) | Experience | The list itself is the show. |
| Poster | Experience | An image object that has to hold up on its own. |
| Chart (`/chart`) | Read | People look things up and compare. |
| Graph (`/graph`) | Experience | Exploration; the visualization leads, on a light surface for clarity. |
| How it works (`/about`), What to try (`/beta`) | Read | Explanations and the beta checklist. |

## Out of scope

- Comments, likes, reactions.
- Years other than the current one (the schema supports them; the UI doesn't).
- Native apps.
- Light mode (the scene is a phone in the evening; see DESIGN.md).
