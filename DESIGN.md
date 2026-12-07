# Design

The visual system as built (December 2026). PRODUCT.md holds the product context and page modes. Made with the impeccable workflow (`pbakaus/impeccable`, installed for Claude Code under `.claude/`).

## 1. Scene and direction

People open this on a phone in the evening in late November and December, after tapping a link in a group chat or story. So the site is **dark only**, with a soft, tinted ground, never pure black. The album art supplies the color.

Direction, as briefed: a muted olive palette, and a confident, playful language borrowed in spirit from Hermès: oversized crops, big fields of color, craft and humor, no corporate chrome. Nothing is copied from Hermès (or from Spotify, whose "Wrapped" the name nods to). The pictures are the album covers, rendered as **two-tone dithers**, after the posters on triangle-shows.net.

What it must not become (impeccable calibration): cream paper with a serif and a terracotta accent; near-black with a neon accent and glows; editorial hairlines with tracked mono labels. No gradient text, glass, eyebrow labels, rows of identical cards, emoji icons or hard offset shadows.

## 2. Color

### 2.1 Ground (switchable)

The ground and text scale is generated at runtime (`web/src/lib/theme.svelte.ts`) from a hue and chroma, at fixed lightness steps, and written to CSS custom properties. Canvases (posters, graph, cover paper) read the same values through `groundColor()`.

| Token | Lightness | Use |
|---|---|---|
| `--loden-950` | 0.25 | Page ground, cover paper |
| `--loden-900` | 0.29 | Raised ground, sheets, poster panel |
| `--loden-800` | 0.34 | Inputs, wells, graph rings |
| `--loden-600` | 0.47 | Borders, large fields, disabled buttons |
| `--loden-400` | 0.64 | Quiet marks |
| `--sage-200` | 0.88 | Primary text |
| `--sage-400` | 0.74 | Secondary text (tinted, never gray) |

Ground options, chosen in the footer and remembered per browser (`?ground=` in a URL overrides):

- **olive** (default): hue 118, chroma 0.03. The original loden.
- **palette:** hue taken from the active palette's darkest color, chroma 0.02–0.05. Deep teal for Chamonix, navy for Acadia and Arches, forest for Olympic.
- **ink:** near-neutral (chroma 0.006).

Fixed regardless of ground: `--saddle oklch(0.70 0.11 62)` (primary action, focus ring, the #1 rank), `--saddle-ink` (text on saddle), and `--brick` (errors).

### 2.2 Palettes (switchable accents)

Accents come from [NatParksPalettes](https://github.com/kevinsblake/NatParksPalettes): **Olympic** (default), **Chamonix**, **Acadia**, **Arches**, in `web/src/lib/palette.ts`. Footer swatches switch them; `?palette=` in a URL overrides.

- **Roles** are hand-picked per palette: each page's background ink (home, chart, invite, me, graph, about, beta, callback, not-found; `chart` is unused since the charts moved to home) and the graph's invite-link and taste-line (`edgeTaste`) colors.
- **Inks** for dither pins are chosen automatically: the palette's colors with OKLab lightness ≥ 0.58, so nothing too dark to read on the ground. Chamonix teal, Acadia navy, Olympic forest and Arches deep blue are left out. A unit test keeps this true.
- Each album and each person gets a stable ink from its seed (artist and title, or handle).

### 2.3 Dye

From each cover's three dominant colors (k-means in OKLab on a 64px sample, saved to `albums.colors` after a list is published), a gradient with chroma −15% and lightness pulled toward the middle, interpolated in OKLCH. It's no longer used on the page: the person-page header and the poster both dropped it (the poster on 2026-12-03, the header after it). The colours are still extracted and saved, should a later design want them. It never sits behind text: text over dye sits on a solid ground band.

### 2.4 Contrast and browser surfaces

Body text ≥ 4.5:1, large text ≥ 3:1. Selection is saddle at 35%, the caret is saddle, scrollbars are themed, and `:focus-visible` is a 2px saddle outline with a 3px offset.

## 3. Signature motifs

### 3.1 Dither

Shared core in `web/src/lib/dither.ts`, used by covers, the background, the invite sheet and posters:

1. Luminance of the picture, cover-fit to the cell grid.
2. **Auto-levels:** the 2nd–98th percentile is stretched to 0–1, so each image uses its full range.
3. A gentle S-curve (gain 1.5), mapped to a coverage of **4–80% of cells**. This cap keeps bright or flat covers from filling in as a solid, even grid of pins, which they did before it existed.
4. An 8×8 Bayer ordered dither into square pins (pin about 58% of the pitch), in an ink on the ground. Ordered rather than error-diffused for the even, printed-screen texture.

Where it's used. **One dither layer per screen:** where the background field is showing, foreground covers are photos, not dithers. (The home page once layered a dithered tile patchwork over the dithered background, and it read as noise.)

- **Chart rows and closest-taste tiles:** dithered at rest; the photo fades in on hover or focus.
- **Graph nodes:** no longer dithered; each person is their block avatar (§6).
- **Poster:** the #1 as a large dithered field (about 7px pitch) in the member's ink.
- **Custom albums, and covers that fail to load:** a seeded soft picture (two light sources and rings), dithered the same way.

### 3.2 Pixel refine-in (the loading motion)

- **Photo covers** (your list, person pages, the home chart preview) arrive by pixel refine-in: full-color 6 → 12 → 24 → 48-cell mosaics, 110ms each, then the photo.
- **Dither covers** step 6 → 12 → 24, then settle into the dither.
- It plays once per cover (again when an album is newly added), never on hover, and is skipped with reduced motion.

### 3.3 Background field

Each page dithers a featured picture behind everything (`DitherField.svelte`): the top artist (or song, or album) on home, the chart's #1 on the chart, a person's #1 on their page, your #1 on your list, the inviter's #1 on invites, and a record's grooves elsewhere.

- Inks are **muted** for the field: chroma × 0.5, lightness eased toward the middle, 30% opacity.
- A new picture **builds in over 1.6s** by raising the threshold, so pins arrive in Bayer order with an ease-out.
- Data pages wait for their data, so the field builds once. Resizes and palette or ground changes repaint in place.

### 3.4 Oversize crop

One element per screen may bleed off the edge: the #1 cover on a person page (rotated −3°) or the poster's #1 field. Everything else sits on a firm grid.

## 4. Typography

- **Display: Redaction** (OFL; from @fontsource) for the wordmark, headings, handles, hero titles and rank numerals. Only the regular cut is loaded; the pixelated cuts were dropped along with the title animation.
- **Text and UI: Schibsted Grotesk** (OFL; from @fontsource) at 400, 500 and 700.
- Scale: 14 / 16 / 20 / 28 / 44 / 72px, plus a 120px rank numeral used as a bleed object. Display tracking −0.02em. Body measure ≤ 68ch. `text-wrap: balance` on headings.
- Tabular figures for ranks, points and counts (points are never shown; the home charts show order and bars). Proportional figures in the invite link, where tabular ones made codes like `G1S1A1VG` look spaced out.
- The footer credit line is small, italic and centered, after triangle-shows.net.

## 5. Layout and shape

- 4px base unit; steps 4, 8, 12, 16, 24, 32, 48, 72, 120.
- Gutters 16px on phones, 32px from 720px up; content max 1200px. The home hero's background field goes full bleed; the graph sits inside the text column.
- Radius: 0 for every cover and dither (art is never rounded), 10px for sheets and inputs, full pills only for small chips.
- Elevation by tone (one ground step lighter). The only shadows are under the poster preview and a dragged rank row.
- The masthead wraps onto a second row on phones rather than squeezing.

## 6. Components

| Component | Behavior |
|---|---|
| **Album search** | ARIA combobox over Apple Music and MusicBrainz. Apple results first; MusicBrainz albums and EPs Apple lacks follow, tagged "· MusicBrainz". Editions grouped behind "other editions". "Can't find it? Add it yourself" opens an artist and album form. Albums from the list year sort first. |
| **Rank list** | Ten slots, publishable from five. Large Redaction numerals, #1 in saddle. Reorder by dragging the grip, Alt+↑/↓, or move buttons (shown on hover or focus with a fine pointer). Empty slots read "Pick #7" and target the search box. |
| **Publish button** | "4 of 5 needed" → "Publish 5 albums" → "Published"; "Update albums" (or songs, artists) after changes. |
| **Sticky side column** | On desktop, search, publish, invite link, links and sign-out stay in view together. On phones they sit above and below the list. |
| **Invite link** | Copyable link with a copied state. |
| **Links form** | Optional Instagram, Bluesky, Last.fm, Rate Your Music, Bandcamp, website. Accepts handles, @handles or pasted URLs, and shows inline validation. |
| **Home hero** | Transparent over the background field (the chart's #1, dithered): the big title, a lede, and "Everyone's #1", a single row of 56px photo covers, each linking to that person. |
| **Invite page** | `/i/<code>`: the inviter's avatar, "@handle invited you.", a one-line pitch ("A year-end list swap for friends, and friends of friends…"), the email form, then "N people are in so far. Their #1s:" with everyone's #1 as 44px covers linking to their pages. Beside it on desktop, and below it on phones (so the form is on the first screen), the inviter's #1 cover with a "1" caption. |
| **Person header** | The rotated #1 cover (from their first list: artists, then songs, then albums) on the page's background, then the avatar and handle, "Invited by…", links and an edit link. No gradient and no band behind the text. |
| **Closest taste** | Up to three closest people by blended closeness. Shared picks (any kind) show as dithered tiles labelled with both ranks, with a why line; someone with nothing shared reads "related artists" and has no tiles. |
| **Chart scope** | Signed in: a `step-20` display-face sentence above the chart tabs, "Charts for [everyone ▾], counting [invites and connections ▾]", saddle dropdowns as in Tastemakers, with a quiet count and a graph link underneath. Lists show the top 10, then a quiet "Show all N" / "Show top 10" button. (The separate chart page is gone.) |
| **Graph** | Canvas. Nodes are members' block avatars, drawn exactly as on profiles (muted palette, corners rounded by 1/8; the centre and hovered person get a thin `paper-ink` outline); a "Re-center" button (top right) fits everyone back into view; solid invite lines (2.5px) and thinner connection lines (1.25px) in the invite colour; thin solid **style-match** lines (closest 10% of member pairs) in the taste colour; the centre person's **nearest three** as bold round-dotted taste-colour lines at 90/60/35% opacity; a key below the canvas. One layout (no tabs); "Pull by taste too" and, when it's on, a related-artists checkbox in the footer strip, drag, tap to recenter, a circle control in a side sheet, and a text list of people by step. |
| **People tab** | The fourth `/me` tab, after Artists, Songs and Albums (they scroll sideways on narrow phones). Left: the graph stage, centred on you; people more than two steps away at 25% opacity; your ties outlined in `paper-ink`; "Tidy up" and "Re-center" buttons top right; a key ("Invited", "Connected", "Your people", "Faded: more than two steps away"). Right: "Who you know" (`step-28`), a help line, then Invites (32px avatar, @handle, "invited you" / "you invited", no button), Connected (a quiet Remove), and Find someone (input, then rows with a saddle-outlined Connect that fills on hover; people more than two steps away in `sage-400`; first 8, then "Show all N"). |
| **Beta chip** | `.beta-pill` (base.css): a small uppercase "BETA" pill in saddle outline, after the wordmark (links to /beta) and inside the Feedback button. Remove at launch. |
| **Invite friends** | Full-width section at the end of `/me`, under a rule: the invite link (Copy, and Share where the device has a share sheet), "Email an invite" (a sheet with addresses, an optional note and a reply-to checkbox), then the poster builder for published lists. |
| **Graph stage** | The one light surface, inside the main text column (its left edge lines up with the heading) with sheet corners: `paper-50` background (the title-text colour, `sage-200`, lightness 0.88), `paper-ink` labels with a paper halo, palette edges darkened to lightness ≤ 0.5. A footer strip for the taste and related-artists checkboxes. "Shared Media" / "Shared Taste" tabs (display face, saddle underline) sit at the top of the sidebar; what to rank (artists, songs, albums, styles) is a dropdown in the sentence; no pill buttons. |
| **Home chart bars** | One thin bar (6px) per top-10 row under the name, scaled to #1's points, saddle on a `loden-800` track, square at the start and rounded at the data end; no numbers shown. The row's hover text (and a visually hidden copy) reads "On N lists, #1 on M". Bars animate between tabs (not with reduced motion). |
| **Graph sidebar** | Display-face underline tabs "Shared Media" / "Shared Taste". Choices live inside the sentence as underlined saddle dropdowns, never pills. Shared Taste rows: rank, 32px avatar, @handle, "N shared picks · Style match", a 4px bar scaled to the closest person; ranks 1–3 get a saddle left rule at 90/60/35% opacity, matching their graph lines. |
| **Styles** | Home Styles tab and the graph's Shared Media: rows like the music charts, with a generated dither tile (seeded by the style name) where a cover would be, "A top-three style for N people", and a bar scaled to #1. Person pages: "Your top styles" / "Top styles", three numbered rows with bars scaled to the first, and a Discogs credit. On the poster: a column ("Top styles" or "Friends' top styles"), with a seeded dither tile per style. |
| **Why lines** | One `step-14` `sage-400` line under a person in Shared Taste and Closest taste: "MUNA and Remember Sports (both on Saddle Creek); both into Indie Pop". |
| **Who picked it** | Under each home chart row's bar, one `step-14` `sage-400` line: "@a #1, @b #4" (handles linked in `saddle`, best rank first; the underline fades in on hover or focus). Styles list who has the style in their top three; Closest pairs show the pair's why line instead. |
| **Home people charts** | Tastemakers: a display-face sentence with one saddle dropdown ("similar to" / "unique from"), then rows of rank, 56px avatar, @handle, "Closest to @x", and a bar of overlap with everyone (1 − average distance) scaled to the most connected member; the dropdown only flips the order. Closest pairs: two overlapping 40px avatars, "@a & @b", shared picks, a bar scaled to the closest pair. |
| **Avatar** | `Avatar.svelte` / `avatar.ts`: a 6×6 grid of square blocks, mirrored left to right, seeded by the handle (stable forever). About a third of cells are ground (`loden-800`); the rest use three of the active palette's colours, muted (`mute(hex, 0.6)`: 60% chroma, lightness eased toward the middle), so avatars recolour with the palette. Shown beside the handle on person pages, your list page, closest-taste rows and the invite page. Decorative (`aria-hidden`); the handle is always written next to it. |
| **Favicon** | `public/favicon.svg`: a pixel W (2-pixel strokes on a 16×16 grid, crisp edges) in mint `#aee7c5` on the olive ground `#202413`, square corners. `apple-touch-icon.png` is the same at 180px. |
| **Feedback button** | Floating pill, bottom right, on every page (respecting safe-area insets; `body` has 76px bottom padding so content can scroll clear of it). Opens a small panel (textarea, optional contact when signed out, Send) that writes to `feedback` via `submit_feedback` with the page path. Escape closes it and returns focus. On phones (≤ 640px) it shows its label for a moment after load (2.5s, or 6.5s on a first visit so the nudge can finish), then shrinks to a 44px round icon; its accessible name stays "Feedback (beta)". Until a visitor first opens it (`wt.feedback.seen` in localStorage), the button rises in 1.2s after load and sends out two slow saddle rings; none of this with reduced motion. The panel links to the design-directions board. The footer's "send feedback" link opens the same panel. |
| **Invite sheet** | Signed in, the masthead ends with a small saddle-outlined **Invite** pill (filled on hover). It opens a native modal sheet (`loden-900` under the member's #1 dithered in their own muted ink at 22%, static while the content scrolls; sheet corners, dimmed backdrop; Esc, the backdrop or a round close button dismiss it; under 700px it fills the screen with square corners, and its title and close button stay pinned at the top while the rest scrolls; there the invite link takes its own line with Copy and Share splitting the one below) with the invite link (Copy, Share, Email an invite) and the poster builder. It also opens by itself the first time a member publishes a list, titled "You're in the chart. Bring someone in."; after that, "Invite friends" sits in the Published note on `/me`. |
| **Poster builder** | Opens with an example callout (`PosterExample`, `loden-800` box): a small made-up 4:5 poster drawn by the real renderer with generated covers, saddle letter pins on its right edge (A the #1 picture, B the columns, C the QR code; letters so they don't echo the numbered column menus) and a matching lettered caption. "What's on it", with a note on what My, My styles and Friends' columns mean (friends: your inviter, people you invited, and connections): three numbered column dropdowns ("My albums" … "Friends' styles", "Nothing" for columns 2 and 3), a steps stepper when a Friends' column is chosen, "#1 picture" / "Your people" chips, and a crop box (drag, zoom slider, arrows and +/−, Reset) for the picture, under a visible "Across the top" label; Feed 4:5 and Story 9:16 chips under "Size", a live canvas preview, Share (where supported) and Download. |
| **Footer** | Credit line ("made by @tyfi. it's on github…"), how-it-works and beta links, feedback form, palette swatches, ground switch, and credits. |

States: loading (pixel refine-in), empty (copy in the product voice), error (what happened and what to do), signed-out.

## 7. Poster

Feed (1080×1350):

```
┌───────────────────────────────┐
│ #1 as a dithered field        │  top 520px, member's ink, cropped
│ (hot quadrant, zoom 1.15)     │  to the cover's most saturated quarter
├───────────────────────────────┤
│ 1   Title of the #1           │  Redaction numeral in saddle
│     Artist                    │
│                               │
│ 2 ▣ Title     7 ▣ Title       │  two columns on the plain ground,
│ 3 ▣ …         8 ▣ …           │  reading down the left column first;
│ …             10 ▣ …          │  photo covers (dither for custom albums)
├───────────────────────────────┤
│ [QR]  @handle                 │  footer on the raised ground:
│       My 2026, wrapped …      │  "Scan to make your own list: this
│       Scan to make your own…  │   opens my invite to Wrapped Together."
└───────────────────────────────┘
```

The top of the poster is either the first column's #1 as a dithered field (the member can drag and zoom its crop; the default is the cover's most saturated quarter at zoom 1.15), or "Your people": the member's ties within two steps on the raised ground. Their own avatar tile is framed in saddle, invite lines are thick sage-200, connection lines thin sage-400, and only the member and their direct ties are labelled. Tiles shrink when people sit close. Columns are headed "Top albums" (the member's) or "Friends' top albums" (their community's); styles draw as seeded dither tiles. With one column, its title sits as a saddle tag at the top left of the header. The old "Top styles" tag strip is gone; styles are a column now.

No gradient on the poster. The diagram above is the one-column poster. Story (1080×1920) uses the same stack, with the footer ending above the bottom 250px the story UI covers. A 1200×630 card (the #1 field plus handle and ranks 1–4) is rendered and uploaded for link previews. Lists of 5–9 albums lay out the same, with shorter lists. With two or three columns chosen in the poster builder, the list panel becomes one column per choice, in the order picked (default: your artists, songs, albums), each headed "Top albums", "Friends' top styles" and so on in the display face; artists and styles have no second line.

## 8. Voice

Short and dry, the way a friend talks. "Pick #7." "Published. It's in the chart now." "@sam invited you." "Name your top 5 albums of 2026 (up to 10)." No exclamation marks, no hype, no emoji. The footer is lowercase.
