# How relatedness works

How Wrapped Together decides that two artists are related, that two members have close taste, and what styles a member is into. This describes what's built and running. For the original proposal, the measurements that chose these sources, and the blind tests, see [ARTIST_MAP.md](ARTIST_MAP.md).

Numbers in this document are from production on 2026-12-04, unless marked otherwise.

## 1. The three questions

The site answers three questions, each built on the one before:

1. **Are two artists related?** One score from 0 to 1 for each pair of artists anyone has listed, with a short reason. Worked out offline by a pipeline and stored in the database.
2. **Are two members close?** One score from 0 to 1 for each pair of members. It's worked out in the browser from what they listed, and it uses the artist scores.
3. **What styles is a member into?** Each member gets a mix of Discogs styles, such as Indie Rock, Folk or Bedroom Pop. It's also worked out in the browser, from the stored styles of the artists they listed.

Songs and albums count through their artist: listing *Bleeds* counts as listing Wednesday. Artists are keyed by their name, trimmed and lower-cased, so "Big Thief" and "big thief" are the same key everywhere. The function is `siteKey` in the pipeline and `artistKeyOf` on the site.

```
 members' lists (artists, songs, albums)
        │  every listed artist name, with any IDs from how it was picked
        ▼
 ┌──────────────── pipeline: scripts/artist-map/ ────────────────┐
 │ 1. which artist?  Apple/MusicBrainz IDs, album titles, names   │  → artist_ids
 │ 2. signals        ListenBrainz: who's played together         │  → artist_signals
 │                   Discogs: styles, labels, credited people     │
 │ 3. pair scores    one score + reason per pair of listed artists│  → artist_similarity
 └────────────────────────────────────────────────────────────────┘
        │  the site reads artist_similarity and artist_signals.styles
        ▼
 ┌──────────────── browser: web/src/lib/ ───────────────────────┐
 │ taste.ts   member ↔ member closeness, why lines, style matches │
 │ styles.ts  each member's style mix, style charts               │
 └────────────────────────────────────────────────────────────────┘
        ▼
 graph (pull, style matches, nearest 3, Shared Taste), home (Styles,
 Tastemakers, Closest pairs), person pages (top styles, Closest taste), poster
```

## 2. Step 1: which artist is this? (`listed.ts`, `resolve.ts`)

Names are ambiguous: Apple has at least six artists called "Wednesday". A wrong match is worse than no match, because it would invent links that aren't there. So each listed name is matched to a real artist using the strongest evidence available, in this order:

| Method | Evidence | Confidence | Today |
|---|---|---|---|
| `picked` | The member chose a MusicBrainz artist in search, so we already have its MusicBrainz ID (MBID) | 1.0 | 0 |
| `id-link` | The member picked an Apple artist. MusicBrainz records a link from that Apple ID to an MBID | 1.0 | 22 |
| `catalogue` | An album or song's album from our lists is in MusicBrainz, credited to an artist with a close name (release-group search, score ≥ 90, name similarity ≥ 0.88; up to three titles tried) | 0.9 | 22 |
| `heuristic` | A name search gives exactly one strong hit (0.7). Or, among several hits, one has at least 10× the ListenBrainz listeners of the next (0.6). Anything closer is treated as ambiguous and left unmatched | 0.6–0.7 | 15 |
| `none` | Nothing clear | — | 1 |

Supporting details:

- **Discogs IDs** come from the MBID: MusicBrainz lists each artist's links to other sites.
- **Artists with no Discogs link:**
  - the monthly Discogs step matches them by name inside the Discogs data;
  - an album title from our lists confirms the match (`catalogue`, 0.9);
  - failing that, the match is accepted only for a single candidate active in the last 15 years, or one with at least 3× the albums of the next (`heuristic`, 0.5).
- **Collaborations:** for "Simon & Garfunkel" or "X feat. Y", matching uses the first-billed name (`primary`).
- **Name comparison** (`supabase/functions/_shared/names.ts`) ignores:
  - accents, punctuation, a leading "The", and word order ("Garfunkel and Simon" matches "Simon & Garfunkel");
  - common abbreviations ("Mt." vs "Mount").

  It allows small typos in longer names, scored 0..1. Short names must match exactly.
- **Rechecking:** each artist is checked again after 90 days, or sooner if the picked Apple ID or MBID changes. Artists no longer on any list are dropped, along with their signals.

Results go to `artist_ids`: name, Apple ID, MBID, Discogs IDs, method, confidence and check time. Only the pipeline can read this table.

## 3. Step 2: signals for each artist

### 3.1 Listening (`listenbrainz.ts`)

ListenBrainz's similar-artists endpoint takes an MBID and returns up to 100 artists that listeners play in the same listening sessions, in order. It's a "labs" API with no key and no published rate limit. We fetch about one request every 0.4 seconds and refresh each artist after 30 days.

The pipeline stores the neighbour list as `[{name, score}]` in `artist_signals.lb_neighbours`; 44 of 59 artists have one today. Artists without an MBID get none.

### 3.2 Discogs (`discogs.ts`, monthly)

Discogs publishes its whole catalogue as monthly XML data dumps under CC0. The pipeline streams two of them without saving them to disk:

- **masters** (albums, 609 MB compressed);
- **releases** (about 19.7M pressings, 10.6 GB).

It runs once a month, by hand from the owner's Mac, because Discogs blocks GitHub's servers (see AGENTS.md).

For each matched artist it builds three fingerprints. Each keeps its top 40 entries so rows stay small.

**Styles** (`artist_signals.styles`; 55 artists today):
- Counted over the artist's **masters** (albums), so 12 pressings of one album count once. Artists with no masters fall back to their releases.
- Each tag is either a style (`s:Indie Rock`, about 600 of them) or a genre (`g:Rock`, about 15).
- Weight per tag (TF-IDF, which rewards tags that are frequent for the artist but rare across Discogs):

  `weight(tag) = (albums with tag / artist's albums) × ln(all masters / masters with tag)`

  Rare styles weigh more: "Bedroom Pop" says more than "Rock".

**Labels** (`artist_signals.labels`; 55 artists):
- Counted over the artist's releases.
- Weight per label:

  `weight(label) = (artist's releases on it / artist's releases) × ln(all releases / releases on that label)`

  A small label counts for much more than a major.
- "Not On Label" (self-released) and similar placeholders are ignored: they aren't something two artists actually share.

**People** (`artist_signals.people`; 54 artists):
- Credited people on the artist's releases: producers, players, featured vocalists, co-writers.
- Weight per person:

  `weight(person) = (artist's releases crediting them / artist's releases) / ln(2 + releases they're credited on anywhere)`

  A producer on 5,000 records counts for little; a collaborator on 3 counts for a lot.
- Ignored:
  - the artist's own members;
  - technical and admin roles (mastering, lacquer cutting, design, photography, liner notes, A&R, management, legal, manufacturing and the like). Mixing and recording engineers are kept.
- Roles are shortened: "Engineer [Assistant (Sonic Ranch)]" becomes "Engineer".

**Display names** for labels and people go in `artist_signals.names`, for the reasons shown on the site.

## 4. Step 3: a score for each pair of artists (`score.ts`)

The pipeline scores every pair of listed artists that have any signals. With N artists that's N(N−1)/2 pairs: 59 artists give 1,711.

### 4.1 The four parts

**Listening, 0..1:**
- If b is at position i in a's neighbour list (0 = first), a's vote for b is `1 − i/100`, and the same the other way round.
- If both vote, the score is the average of the two votes.
- If only one votes, it's half that vote. One-way links are weaker; this stops everyone linking to a few famous names.
- If neither artist has a neighbour list, listening is *unknown*, not zero.
- Neighbours are matched to our artists by normalised first-billed name.

**Style, label and credits, each 0..1:** the cosine similarity of the two artists' fingerprints (§3.2). It's unknown when either artist has no fingerprint.

### 4.2 Combining them

```
base  = 0.3·listening + 0.7·style       when both are known
      = whichever one is known          when only one is
      = 0                               when neither is
score = min(1, base + 0.2·labels + 0.2·credits)        (unknown labels/credits count as 0)
```

- **Why these weights:** they're from the Phase 1 prototype, and the combined map won the blind test.
- **Labels and credits are a bonus** on top of the base, not averaged in, so a strong sound-and-listening link isn't diluted when two artists happen not to share a label.
- **Missing data:** when a source knows nothing about an artist, its weight passes to the other source, so missing data never reads as "unrelated".

*Worked example:* listening 0.6, style 0.5, a shared small label with labels cosine 0.4, no shared people. Base = 0.3·0.6 + 0.7·0.5 = 0.53. Score = 0.53 + 0.2·0.4 + 0 = 0.61.

### 4.3 What's kept

- **Threshold:** pairs scoring at least **0.1**.
- **Per-artist limit:** each artist keeps its **top 50**. A pair stays if it's in the top 50 of either artist.
- **Today:**
  - 484 pairs kept, average score 0.28;
  - 170 pairs score ≥ 0.3.

### 4.4 Steps apart (`hops`)

The pipeline also counts how many steps apart two artists are. It builds a graph:

- every pair scoring ≥ 0.3 is a step;
- so is every label or person in two artists' fingerprints.

It then searches up to 4 steps from each artist. 481 of the 484 kept pairs have a step count.

The site loads `hops` but doesn't show it yet.

### 4.5 The reason (`why`)

Each pair stores what it shares, used for the "why" lines on the site:

- **`label`:** the shared label with the highest weight for both artists (the smaller of the two weights);
- **`person`:** the same for credited people, with their role;
- **`styles`:** up to two shared styles (not genres), the strongest for both;
- **`listeners`:** true if either artist is in the other's ListenBrainz neighbours.

The pipeline writes all this to `artist_similarity` (a < b, one row per pair): the score, its four parts, `hops`, `why` and the run ID. A run replaces the whole table. Anyone can read it.

## 5. In the browser: how close are two members? (`lib/taste.ts`)

### 5.1 Shared picks

For each pair of members, every entry they both listed adds `(11 − rank_a)(11 − rank_b)/100`. Both having it at #1 adds 1.0; both at #10 adds 0.01.

- **Kinds are pooled:** artists, songs and albums are compared together, each kind with its own IDs, so they never collide.
- **Scaling (since 2026-12-04):** that sum is divided by the size of the two people's own lists, √(Σ w_U² · Σ w_V²) with w = (11 − rank)/10 over every pick they made. This is a cosine: 1 means identical lists at identical ranks. Each pair is measured against itself, not against the group's closest pair. Before this, scores were divided by the highest pair's, so in a small group a single shared pick could count as 100%.

The sum is `affinities()` in `lib/ranking.ts`, the same maths as the `affinity_edges` SQL view; the scaling is in `tastePairs()`.

### 5.2 Related artists

- **Each member's artists:** every artist they listed, directly or through a song or album, weighted `(11 − best rank)/10` across all their lists.
- **Comparing two members:**

  ```
  K(U, V)       = Σ_x Σ_y  w_U(x) · w_V(y) · k(x, y)
  related(U, V) = K(U, V) / √(K(U, U) · K(V, V))          (capped at 1)
  k(x, y) = 1 if x and y are the same artist, else the pair's score from artist_similarity (0 if absent)
  ```

  That's a kernel cosine. 1 means the same artists at the same ranks; 0 means nothing related. Pairs under 0.05 are dropped.

  Dividing by each list's similarity to *itself* matters. Until 2026-12-04 it divided by √(Σ w_U² · Σ w_V²) instead, which ignores how related a person's own artists are to each other. Lists full of mutually related artists (a tight indie cluster, say) then scored above 1 with each other and with everyone, because every cross-pair counted again and again.
- **Code:** `artistAffinities()` in `lib/ranking.ts`.

### 5.3 The blend

```
closeness(U, V) = 0.5 · shared picks  +  0.5 · related artists      (each 0..1)
distance(U, V)  = 1 − closeness
```

- **Related artists turned off** (the graph's "Count related artists" checkbox, `related=off`, shown only when "Pull by taste too" is on) or no artist map: closeness is shared picks alone.
- **The graph's taste springs** divide every closeness by the group's highest, so the strongest taste spring is always 1. Closeness itself is absolute, so it isn't affected.
- **Same measure everywhere:** person pages, the graph, Shared Taste, Tastemakers and Closest pairs all use this `tastePairs()`, so "closest" means the same thing on every page.
- **Pairs with no overlap at all** are absent, and count as distance 1.

### 5.4 What's built on it

- **Graph layout** (`relayout()` in `lib/graph.ts`): people who know each other always pull; taste is an optional extra.
  - Invites pull hardest: strength 0.5 × `SOCIAL_WEIGHT` (`lib/social.ts`: invite 1, connection 0.6), rest length 0.14 × the canvas span for invites and 0.2 × for connections.
  - Taste springs (strength 0.02 + 0.6 × scaled closeness, rest length 0.1–0.55 × span) are added only when "Pull by taste too" is on (the default; `taste=off` turns it off).
  - The "within n steps" scope counts invites and connections; its "those and shared taste" option also counts pairs with 2 or more shared picks as a step.

- **Style matches:**
  - the closest **10% of all possible member pairs**, counting only pairs with any overlap (`styleMatches()`);
  - with 20 members that's 19 pairs;
  - drawn as thin solid lines on the graph, and tagged "Style match" in Shared Taste.
- **Nearest three:** the centre person's three closest, drawn as bold dotted lines fading from the first to the third.
- **Tastemakers:**
  - each member's average distance to everyone else, a missing pair counting as 1 (`averageDistances()`);
  - "similar to everyone" sorts ascending, "unique from everyone" descending;
  - the bar is `1 − average distance`, scaled to the most connected member.
- **Closest pairs:** the ten highest-closeness pairs.

### 5.5 Why lines (`pairWhy`, `whyLine`)

For two members, the why line combines two things:

1. **Their strongest related pair of *different* artists.** Score each pair as `w_U(x) · w_V(y) · score(x, y)` and take the highest. The same artist on both lists is a shared pick, so it's skipped here. The pair's stored `why` becomes a phrase:
   - a credited person: "both with Jack Antonoff, producer";
   - else a label: "both on Saddle Creek";
   - else listeners: "listened to together";
   - else up to two styles: "both Indie Pop".
2. **Styles in both members' top three.**

Example: "MUNA and Phoebe Bridgers (both with Ethan Gruska, co-producer); both into Indie Rock and Folk". It appears under each pair in Closest pairs, under the top 10 in Shared Taste, and under each person in Closest taste on person pages.

## 6. In the browser: styles (`lib/styles.ts`)

### 6.1 One artist

- **Which tags:** the artist's Discogs styles (`s:` tags) from `artist_signals.styles`, the only readable columns of that table. An artist with no styles falls back to its genres (`g:`).
- **As shares:** turned into shares summing to 1, so Indie Pop 3, Synth-pop 1 becomes 75% / 25%.
- **Rarity is kept:** the TF-IDF weights from §3.2 carry over, so rarer styles keep their extra weight.

### 6.2 One member

- **The mix:** a rank-weighted average over their artists that have styles (weight `(11 − best rank)/10`, as in §5.2). The shares sum to 1.
- **Coverage:** artists without Discogs data are skipped, and the page says how many artists the mix is based on.
- **Top styles:** the top three.
- **All over the map:** if the top style covers less than 15% of the mix (`ECLECTIC_BELOW`), the page says so.

### 6.3 Styles across a group (`rankStyles`)

- **Score:** sum every member's shares, so each member contributes exactly 1 in total. Ten indie-pop artists on one list can't outweigh everyone else.
- **For each style it also records:**
  - how many members have it in their top three;
  - how many have it at all.
- **Ranking:** by score, then top-three count, then name.
- **Where it's used:**
  - the home page's Styles tab, everyone;
  - the graph's Shared Media "Top styles within n of @x", the people in that circle, with +/− against everyone;
  - "Your top styles" on person pages;
  - the poster's "Top styles" (yours) and "Friends' top styles" (your community, ranked as above) columns.

## 7. Running it

- **Daily**, in GitHub Actions (`.github/workflows/artist-map.yml`, 06:17 UTC):
  - match new artists;
  - fetch ListenBrainz for new artists or any older than 30 days;
  - rescore every pair from the stored signals.

  A few minutes.
- **Monthly**, by hand after the 1st: `python3 scripts/artist-map/monthly-from-mac.py`.
  - Does the daily work plus the Discogs dumps (about 20 minutes, mostly download).
  - If Discogs fails, the run still scores with what's stored, and notes "discogs skipped".
- **Each run** is logged in `artist_map_runs`: kind, time, artist and pair counts, `ok`, and a note.
- **A new member's artists** have no related-artist data until the next daily run. They get Discogs data only after the next monthly run, unless MusicBrainz links them to Discogs and the data is already stored. Shared picks work immediately.

Commands, secrets and troubleshooting are in AGENTS.md.

## 8. The knobs

| Knob | Value | Where |
|---|---|---|
| Name match threshold | 0.88 | `_shared/names.ts` `MATCH_THRESHOLD` |
| Heuristic: listener lead | 10× the next candidate | `resolve.ts` `mbidFromName` |
| Recheck matches | 90 days | `resolve.ts` `RECHECK_DAYS` |
| ListenBrainz refresh | 30 days | `listenbrainz.ts` `REFRESH_DAYS` |
| Fingerprint size | top 40 per kind | `discogs.ts` `top` |
| Ignored credit roles | the `NOISE` pattern | `discogs.ts` |
| Pair weights | 0.3 listening, 0.7 style, +0.2 labels, +0.2 credits | `score.ts` |
| Keep pairs | score ≥ 0.1, top 50 per artist | `score.ts` `MIN`, `PER_ARTIST` |
| A step | pair ≥ 0.3, or a shared label or person | `score.ts` |
| Member blend | 50% shared picks, 50% related artists | `taste.ts` `tastePairs` |
| Related-artist floor (members) | 0.05 | `ranking.ts` `artistAffinities` |
| Style matches | closest 10% of possible pairs | `taste.ts` `styleMatches`, `Graph.svelte` `STYLE_SHARE` |
| "All over the map" | top style < 15% | `styles.ts` `ECLECTIC_BELOW` |

Changing a pipeline knob takes effect on the next run (start a daily run by hand to rescore). Changing a browser knob takes effect on the next push.

## 9. Where it differs from the design

The proposal in ARTIST_MAP.md §6 had a few things the build simplified or left out:

- **Popularity damping on listening isn't implemented.** One-way links count half instead, which handled the "everyone links to Taylor Swift" problem in testing.
- **Distance is a hop count**, not a weighted shortest path, and it isn't shown on the site yet.
- **No "Not this artist?" control.** A wrong match is fixed by the member re-picking the artist in search (an Apple or MusicBrainz pick overrides guesses), or by editing `artist_ids` by hand (`match_method = 'manual'`).
- **Unconfirmed matches aren't weighted down** by their confidence. The confidence is stored but not used in scoring.

## 10. Limits

- **Coverage follows the sources.**
  - Brand-new and digital-only artists may be in neither ListenBrainz nor Discogs. They still count through shared picks.
  - Hand-added artists with unusual names often can't be matched at all.
- **Discogs styles are crowd-entered.** They lean toward physical-release culture: well tagged for indie, rock and electronic, thinner for some pop and rap. They're averaged over every album an artist has, so a long career blurs toward its overall sound.
- **ListenBrainz's users aren't everyone.** Its listeners skew toward people who track their listening, and the API is a "labs" endpoint that could change.
- **Small numbers.**
  - With a few dozen members, a single list can move a style chart or a closest pair.
  - The home page's Tastemakers needs at least three people.
  - Style matches round up, so even small groups get at least one.
- **Licensing:**
  - Discogs and core MusicBrainz data are CC0.
  - The ListenBrainz similar-artists licence is unconfirmed and assumed non-commercial, which is fine for this personal project; see ARTIST_MAP.md §4.1.
  - Credit both on the site: graph, footer, How it works.
