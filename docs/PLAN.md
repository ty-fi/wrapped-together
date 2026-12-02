# Execution plan

Each phase ends with something you can open in a browser. Steps marked **(you)** need your accounts or decisions.

## Status (2026-12-02)

| Phase | State |
|---|---|
| 0 Accounts and scaffold | Done, except connecting Cloudflare Pages (owner) and the Supabase Auth URLs (owner) |
| 1 Database | Done. Migrations live on Supabase, `save-list` deployed, 22 pgTAP tests |
| 2 Auth and invites | Built and browser-tested locally; real email sign-in untested until Auth URLs are set |
| 3 List editor | Done, browser-tested (search, add, drag and keyboard reorder, save) |
| 4 Public pages | Done: person page, chart, home |
| 5 Poster | Done: feed, story, and link card; share, download, upload. Phone testing pending |
| 6 Graph | Done: hop-ring layout, circle charts, URL state, text fallback. 300-node perf check pending |
| 7 Design pass | Not started |
| 8 Launch | Link-preview functions and og.png done; rest pending |

## Phase 0: Accounts and scaffold

1. **(you)** Create a Supabase project. Send the project URL and anon key. Add me (or a CLI access token) if you want me to run migrations myself.
2. **(you)** Set up email: create a Resend account, verify a sending domain, and enter its SMTP details in Supabase → Auth → SMTP. Set the Supabase Auth Site URL and redirect URLs (ARCHITECTURE §5), or let Claude push them from `supabase/config.toml`.
3. Create the GitHub repo `our-top-ten`. **(you)** In the Cloudflare dashboard, go to Workers & Pages, create a Pages project named `our-top-ten`, connect it to the GitHub repo, and set root `web`, build `npm run build`, output `dist`. Add the two `VITE_SUPABASE_*` variables.
4. Scaffold `web/` (Vite, Svelte 5, TypeScript) with `wrangler.toml` and an empty `functions/` folder, then run `supabase init` and commit `config.toml` with the auth URLs.
5. Run `npx impeccable install`, adding the design hook for Claude Code. Check that PRODUCT.md and DESIGN.md load under `impeccable context`.
6. Check the Redaction and Schibsted Grotesk licenses and sources, then self-host both.

**Exit:** a placeholder page is live at `our-top-ten.pages.dev`, and a deep link like `/u/test` loads the app. The design tokens and fonts render.

## Phase 1: Database

1. Migrations: tables, RLS, `claim_profile`, `replace_list`, `update_album_colors`, and the views (`album_ranking`, `affinity_edges`, `referral_edges`).
2. `seed.sql` creates the root profile (you), once you've signed in for the first time.
3. Edge function `save-list` with iTunes lookup verification and a rate limit.
4. SQL tests (pgTAP or plain `do $$ … assert` scripts) covering:
   - an invalid invite code is rejected
   - a user can't claim a second profile
   - direct table writes are denied for anon and authenticated users
   - ranking math is correct on fixture data

**Exit:** `supabase db push` and `supabase functions deploy` succeed, and the tests pass.

## Phase 2: Auth and invites

1. Supabase client and session store.
2. `/i/:code`: shows who invited you, then sends the magic link.
3. `/auth/callback`: claim-handle form with a live uniqueness check and the claim step.
4. `/me` stub with the invite link and copy button.

**Exit:** you invite a second email you own, sign in with it, and it shows up as your child in the `referral_edges` view.

## Phase 3: List editor

1. iTunes search module: debounce, abort, cache, edition grouping, sorting with this year's releases first.
2. Combobox and rank list: drag plus keyboard reorder, and empty, loading, and error states.
3. Saving through `save-list`, followed by client-side color extraction and `update_album_colors`.
4. Mosaic renderer and the "develop" interaction (`lib/mosaic.ts`, shared by the editor, poster, and graph).

**Exit:** a full list of ten saves, reloads correctly, and the albums table holds the server-verified metadata.

## Phase 4: Public pages

1. `/u/:handle`: dye header, the ten, invited-by line, and taste matches.
2. `/chart`: ranking table with expandable rows.
3. `/`: hero patchwork of everyone's #1s, the top of the chart, and the way in for members.

**Exit:** with 3–5 test accounts, the chart and matches show the expected numbers.

## Phase 5: Poster

1. Canvas poster renderer for the Portrait and Story layouts (`lib/poster.ts`), plus the QR code.
2. Builder UI: preview, format toggle, share or download, and upload to Storage, including the 1200×630 `card` image used for link previews.
3. Test on iOS Safari and Android Chrome: font loading, canvas size limits, `navigator.share` with files.

**Exit:** a poster shared from a phone looks right in Instagram Stories and in a feed post.

## Phase 6: Graph

1. Fetch the graph data, then build the force layout on canvas with zoom, pan, and node picking.
2. Layer toggle (invites and shared taste), a focus mode, and the side sheet.
3. Accessible table fallback.
4. Circle charts: BFS over the selected edge types, per-radius Borda rankings in `lib/ranking.ts`, the circle control, hop rings, the ranked side sheet with +/− against the overall chart, and URL state. Test that "everyone" equals the `album_ranking` view.

**Exit:** it stays smooth at 60fps with 300 synthetic users on a mid-range phone.

## Phase 7: Design pass (impeccable)

1. `/impeccable critique` on each surface, starting with the person page and the poster, then the editor.
2. `/impeccable audit`, then `harden` and `adapt` on the editor and graph.
3. `/impeccable polish` the whole site, then `document` to rewrite DESIGN.md from the real tokens.
4. Add `npx impeccable detect --sarif` to CI.

**Exit:** no P0 or P1 audit findings, and the detector passes clean.

## Phase 8: Launch

1. Static `og.png`, favicon, and a not-found page in the site's voice.
2. Link-preview Pages Functions for `/i/:code` and `/u/:handle` (ARCHITECTURE §8). Check previews in iMessage, WhatsApp, and Instagram DMs.
3. You claim the root profile and post your list, then send the first invites.
4. Watch Supabase logs and email sending for the first 48 hours.

## v1.1 candidates

- An `album_aliases` table to merge editions in the chart.
- Older years and an archive.
- Graph mode with albums as nodes (people ↔ albums).
