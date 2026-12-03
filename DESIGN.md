# Design spec

Built with the impeccable workflow (`pbakaus/impeccable`). PRODUCT.md holds the product context and modes; this file holds the visual decisions that stay fixed. Values here are the starting direction. The first build settles them, and `/impeccable document` then rewrites this file from the real tokens.

## 1. Scene

People open this on their phones, mostly in the evening during late November and December, after tapping a link in a group chat or a friend's story. They're relaxed and curious about what their friends picked. That points to a **dark olive ground**: deep loden, not black. The posters themselves are lit by the colors of the album art.

## 2. Direction: "Loden and Dye"

The brief pins two things, and they guide every choice below:

1. **A muted olive palette.** Olive owns the surfaces. It's the main color of the page, not an accent.
2. **A Hermès-like visual language, as briefed:** extreme close crops of photos, pixelation, and soft gradients. The Hermès qualities to borrow are confidence and play: oversized cropping, large fields of flat or graded color, a sense of craft and humor, and no corporate chrome. Nothing is copied from Hermès itself: no logo, no orange box, no carriage, no lettering. The photographic material here is the album covers.

Colour strategy: **Committed.** Olive fields carry 40–60% of every screen. Album-derived "dye" gradients are the only other large color, and they appear only where a list is being shown off (posters, the person page, the hero mosaic).

### What it must not become (impeccable calibration)

- Not cream paper with a serif and a terracotta accent.
- Not near-black with a neon accent and glowing edges.
- Not editorial hairlines with small tracked mono labels.
- No gradient text, no glass, no eyebrow labels above headings, no rows of identical cards, no emoji icons, no hard offset shadows.

## 3. Color tokens (OKLCH)

```css
:root {
  /* Loden: surfaces */
  --loden-950: oklch(0.25 0.030 118);  /* page ground (lifted from 0.20 after first render read as black) */
  --loden-900: oklch(0.29 0.034 117);  /* raised ground, sheets */
  --loden-800: oklch(0.34 0.038 116);  /* inputs, wells */
  --loden-600: oklch(0.47 0.052 114);  /* field: large color blocks */
  --loden-400: oklch(0.64 0.056 112);  /* borders on dark, inactive marks */
  /* Sage and lichen: text on loden */
  --sage-200:  oklch(0.88 0.030 112);  /* primary text  (≥ 11:1 on 950) */
  --sage-400:  oklch(0.74 0.040 114);  /* secondary text (≥ 7:1 on 950), olive-tinted, never gray */
  /* Accents: from a tack room, not a screen */
  --saddle:    oklch(0.70 0.110 62);   /* primary action, focus ring, rank #1 */
  --saddle-ink:oklch(0.22 0.040 62);   /* text on saddle */
  --brick:     oklch(0.62 0.140 33);   /* errors only */
  /* Chart/graph series */
  --edge-invite: var(--sage-400);
  --edge-taste:  var(--saddle);
}
```

- Text contrast targets: body ≥ 4.5:1 and large text ≥ 3:1. These are checked by `impeccable detect` against the rendered page in CI.
- Browser-default surfaces get themed too: `::selection` (saddle at 35%), `caret-color: var(--saddle)`, scrollbars (loden-600 thumb on loden-900), and `:focus-visible` as a 2px saddle outline with 3px offset.
- The site is dark only. Light mode is a non-goal for v1, because the scene decides the theme.

### 3.1 NatParksPalettes accents (2026-12-03)

Accents come from [NatParksPalettes](https://github.com/kevinsblake/NatParksPalettes), switchable from the footer: **Chamonix** (default), **Acadia**, **Olympic**, **Arches**. The choice is remembered per browser; `?palette=<id>` overrides it, so a link can show someone a palette. Registry: `web/src/lib/palette.ts`; active palette: `web/src/lib/theme.svelte.ts`.

- **Roles** are hand-picked per palette: the background ink for each page (home, chart, invite, me, graph, about, beta…) and the graph's invite and taste link colours.
- **Inks** (dither pins, covers, posters) are picked automatically: the palette's colours with OKLab lightness ≥ 0.58, so nothing too dark to read on the loden ground (Chamonix teal, Acadia navy, Olympic forest, Arches deep blue are left out).
- The olive base, sage text and saddle accent don't change with the palette.

### 3.2 Dither field (2026-12-03)

After the triangle-shows.net poster ripple: each page's featured cover (or, without one, a record's grooves) becomes tone, is contrast-stretched (gain 2.2), and is ordered-dithered against an 8×8 Bayer matrix into 2px pins on a 4px grid, in that page's Chamonix ink at 32% opacity. Fixed behind everything (`DitherField.svelte`, `lib/dither.ts`).

## 4. Signature motifs

### 4.1 Dither (replaced the pixel mosaic, 2026-12-03)

Covers are shown as two-tone ordered dithers instead of pixel mosaics: the cover's luminance is auto-levelled (2nd–98th percentile stretched to full range), passed through a gentle S-curve, and thresholded against an 8×8 Bayer matrix into square pins in a Chamonix ink on the loden ground. Coverage is clamped to 4–80% of cells so bright or flat covers keep their structure instead of filling in as a solid grid of pins. Ink is chosen per album from its artist and title (sand, yellow, blue, red, olive; teal is too dark to read as pins).

- **Home patchwork:** everyone's #1, dithered, edge to edge.
- **Chart rows and taste matches:** dithered at rest; the photo fades in on hover or focus.
- **Person page #1, invite page, newly added albums:** start dithered, then the photo fades in over 600ms, like a print developing (instant with reduced motion).
- **Graph nodes, posters:** dithered tiles; the poster's #1 is a large dithered field in the member's ink.
- **Custom albums:** a seeded soft picture, dithered the same way, so they sit naturally beside real covers.

The pixel-font title animation (Redaction 100 → 20 → regular) and those font cuts were removed with it.

**Pixel load (kept from the mosaic):** photo covers (your list, person pages, the chart preview) arrive by the original refine-in: 6 → 12 → 24 → 48-cell full-colour pixel mosaics (110ms each), then the photo. Dither covers step 6 → 12 → 24, then settle into the dither. Once per cover, not on hover; skipped with reduced motion.

**Background field:** inks are muted for the field only (chroma × 0.5, lightness eased toward the middle, 30% opacity). A new picture builds in over 1.6s by raising the dither threshold, so pins arrive in Bayer order (ease-out); data pages wait for their data first, so the field builds once instead of grooves-then-picture. Resizes and palette changes repaint in place.

### 4.2 Dye: gradients from the covers

From each cover's three dominant colors, extracted with k-means on a 64px sample in OKLab, build a gradient:

- The colors are lowered in chroma by 15% and the extreme lightness values are pulled in, so the result feels dyed, not neon.
- The stops are interpolated in OKLCH.
- On a person page the gradient flows top to bottom through the colors of ranks 1–3. On the poster it fills the area behind ranks 2–10.
- It is never applied to text and never placed behind body copy that would fall below contrast. Over a dye field, text sits on a solid loden band.

### 4.3 Oversize crop

One element per screen is allowed to bleed off the edge: the rank-1 numeral on a person page, the hero mosaic on the home page, or the #1 cover on the poster. Everything else stays on a firm grid.

## 5. Typography

- **Display: Redaction** (OFL, by Forgotten Shapes for Titus Kaphar and Reginald Dwayne Betts' *Redaction* project). It's a sharp, high-contrast face that comes in progressively pixelated cuts (Redaction 10 → 100), so the type itself can "develop" the same way the covers do. It's used for handles, album titles in hero positions, and rank numerals. The license and webfont source are verified during the scaffold phase; if it fails either check, the fallback is chosen with `/impeccable typeset`.
- **Text and UI:** a sturdy grotesk with true tabular figures. Candidate: **Schibsted Grotesk** (OFL), confirmed during scaffold.
- Scale: 14 / 16 / 20 / 28 / 44 / 72 / 120px (the largest only for oversize rank numerals; the impeccable floor caps display at 6rem, and the 120 numeral is a deliberate bleed object, not running text). Tracking −0.02em on display, 0 on text. Rank numerals use `font-variant-numeric: tabular-nums`. Body measure is ≤ 68ch.
- Fonts are self-hosted in `web/public/fonts/` with `font-display: swap`. The poster waits on `document.fonts.load` before drawing.

## 6. Layout and shape

- 4px base unit. Spacing steps are 4, 8, 12, 16, 24, 32, 48, 72, 120.
- Gutters are 16px on phones and 32px on desktop, with a maximum content width of 1200px. The graph and hero go full bleed.
- Corner radius:
  - 0 for every cover and mosaic, because art is never rounded.
  - 10px for sheets and inputs.
  - Full pill only for small toggle chips.
- Elevation uses tone only: a raised surface steps one loden level lighter. No shadows on the dark ground, except a single soft, offset shadow under the poster preview.

## 7. Components

| Component | Notes |
|---|---|
| **Album search** | ARIA combobox. Each result row shows a 48px cover, title, artist, and release year. Grouped editions sit behind an "other editions" option. |
| **Rank list (editor)** | Ten slots. Filled slots show the cover, title, and artist, with a large Redaction rank numeral. Reordering works by dragging (pointer events) and by keyboard: with an item focused, Alt+↑/↓ moves it, and visible "move up/down" buttons appear on focus. Empty slots read "Pick #7" and focus the search box. Save is disabled until all ten slots are filled, and shows saving, saved, and error states. |
| **Person page header** | Dye gradient field, the handle in Redaction, "invited by @x", and the oversize #1. |
| **Chart row** | Rank, cover (develops on hover), title and artist, points, and how many lists it's on. Expands to show who listed it and at what rank. It's a table, not cards. |
| **Taste match** | "You and @x share 4": the four shared covers as small mosaics with your rank and theirs. |
| **Circle control** | Shown on the graph. It reads "Top albums within [−] 2 [+] of @sam": the handle opens a person picker, and the radius is a stepper with an "everyone" end-stop. Below it, the edge toggle (Invites / + shared taste) is a pair of pill chips. Changing the radius animates the hop rings outward or inward, and nodes leaving the circle fade to 25%. The ranked list in the side sheet re-sorts with a 200ms FLIP animation, and covers that newly enter the top 10 play the "develop" effect. |
| **Poster builder** | Format toggle (Portrait / Story), a live preview canvas, and Share/Download. |
| **Invite link** | The URL, a copy button with copied state, and the QR code. |

States to cover for each: loading (a mosaic shimmer at 6×6 that develops into the real cover), empty, error, and signed-out.

## 8. Poster layout (Portrait 1080×1350)

```
┌──────────────────────────────┐
│                              │
│   #1 cover as 16×16 mosaic,  │  ← top 55%, bleeds off top/left
│   cropped hot quadrant       │
│                  1 ──────────│  ← Redaction numeral, saddle
│  TITLE OF THE #1 ALBUM       │
│  Artist                      │
├──────── dye gradient ────────┤
│ 2 ▣ Title — Artist           │
│ 3 ▣ …                        │  ← 72px covers, crisp (not mosaic)
│ …                            │
│ 10 ▣ …                       │
│ @handle · 2026         [QR]  │  ← QR on a sage-200 tile, 160px
└──────────────────────────────┘
```

The Story format (1080×1920) uses the same stack with more space around the #1 and a larger QR (220px) placed above the bottom 250px safe zone, so the story UI doesn't cover it.

## 9. Voice

Short and dry, written the way a friend talks. "Pick #7." "Saved." "Sam invited you." "You and Lee both put this at #1." No exclamation marks, no "Unleash your…", no emoji.
