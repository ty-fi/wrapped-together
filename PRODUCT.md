# Product: Our Top Ten

## What it is

An invite-only site where a circle of friends each post their ten best albums of the year. The site:

- adds every list into one shared chart
- makes each person a poster sized for social media, with a QR code for their personal invite link
- draws a map of the group: who invited whom, and who shares taste with whom

## Who it's for

A friend group and friends of friends, from dozens up to a few hundred people. They're music people who already make year-end lists and want a better place to put them than an Instagram story.

## What success looks like

- Someone opens a friend's link on their phone, signs in by email, and posts their ten within five minutes.
- The poster looks good enough that people post it instead of a screenshot of their notes app.
- Each new person invites at least one more person through their own link. The invite tree shows how the site spread.
- People use circle charts ("top albums within 2 degrees of me") to compare their corner of the group with the whole.
- The overall chart and the "shared taste" view start real conversations: "wait, who else had this at #2?"

## Constraints

- Static frontend on GitHub Pages. All server-side state lives in Supabase.
- Free tiers only (Supabase free, Resend free, GitHub Pages).
- **Invite-only.** You can only create a profile by arriving through an existing member's link. The owner is the root of the tree.
- **One source of truth for albums.** Every album is an Apple Music/iTunes `collectionId`. There's no free-text album entry.
- **Phone-first.** Most visits come from a link tapped in a group chat or story.

## Surfaces and their modes (impeccable vocabulary)

| Surface | Mode | Why |
|---|---|---|
| Invite landing (`/i/:code`) | Persuade | The visitor decides whether to join. |
| List editor (`/me`) | Operate | Search, pick, and rank. Precision over expression. |
| Person page (`/u/:handle`) | Experience | The list itself is the show. |
| Poster | Experience | An image object. It has to hold up as a standalone picture. |
| Overall chart (`/chart`) | Read | People look things up and compare. |
| Graph (`/graph`) | Experience | Exploration. The visualization leads. |

## Out of scope for v1

- Comments, likes, reactions
- Lists for years other than the current one (the schema supports them; the UI doesn't)
- Per-user link previews in iMessage and other apps (see ARCHITECTURE §8)
- Native apps
