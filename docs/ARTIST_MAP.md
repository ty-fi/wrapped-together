# Design: an artist map from ListenBrainz and Discogs

Status: built and live (2026-12-04). Sections 1–6 are the original proposal and its measurements; where the build differs, §6 says so in **As built** notes. Sections 7 and 8 describe what runs now. For how the site uses the scores, see [RELATEDNESS.md](RELATEDNESS.md).

## 1. Summary

Wrapped Together links people by taste: shared entries, plus artists that are related even when nobody listed the same one. Before this, "related" came from the WXYC semantic index (retired 2026-12-04). We measured it and it didn't hold up: it knows about half of the artists our members list, rarely links any two of them, and its neighbour lists include station catalogue entries rather than artists.

This proposes an artist map built from two openly licensed sources:

- **ListenBrainz** (MetaBrainz): which artists real listeners play in the same sessions. Dense, measures *listening*.
- **Discogs** (monthly data dumps): styles, labels and credits for nearly every release. Broad coverage of small and physical releases, and it measures *scene and sound*.

They fail in different places, so together they should cover far more artists than either alone. The output is one similarity score per pair of listed artists, plus a link distance ("how many steps apart") from a graph of real connections such as shared members, producers and labels.

## 2. Goals and non-goals

**Goals**

1. **Coverage:** at least 90% of artists on members' lists have usable similarity data (today WXYC: 56%).
2. **Signal, not noise:** links must beat chance on an independent check, and win a blind taste test against WXYC.
3. **Density:** enough links among *listed* artists to move the graph. Today WXYC gives 0.3 links per artist among the owner's artists.
4. **Clean licensing:** data we may store and build on; no no-database clauses. Discogs is CC0; ListenBrainz may be non-commercial (§4.1), which this personal project can accept.
5. **Explainable:** "you're close because both of you list artists on Dead Oceans", not just a number.
6. **Cheap to run:** free tiers only; heavy work offline, the site reads small precomputed tables.

**Non-goals**

- A general-purpose music recommender. We only need relationships among artists people actually list.
- Real-time freshness. Monthly is fine for Discogs; weekly for ListenBrainz.
- Song-level or album-level similarity. Artists only; songs and albums map to their artists.

## 3. What we measured (2026-12-03)

87 artists: 59 from the owner's lists, the local test data, and 30 demo artists in three genre groups (indie, pop, rap). Ranges are 95% bootstrap intervals over artists. Scripts and raw responses were kept outside the repo (session scratch); the method is reproducible from this description.

| Measure | WXYC | ListenBrainz | Deezer (reference only) |
|---|---|---|---|
| Knows the owner's artists | 56% (44–68) | 76% (64–88) | 92% |
| Has 10+ neighbours | 38% (29–49) | 79% (71–89) | 93% (capped at 20) |
| Links among the owner's artists, per artist | 0.3 (0.1–0.5) | 3.7 (2.5–5.0) | 0.8 |
| Same-genre-group share of links (chance 31%) | 65% of 17 links (33–100) | 48% of 132 links (38–61) | 67% of 21 links |

- **ListenBrainz and Deezer agree with each other** (1.8 of top-10 neighbours shared) four times as often as either agrees with WXYC (0.4). Independent sources agreeing points to WXYC as the noisy one.
- **ListenBrainz drifts toward popular artists** (Kendrick Lamar → Rihanna, Drake, U2). §6.2 handles this.
- **Deezer is reference only.** Its terms (§III.4, last updated 27 Oct 2026) forbid extracting content into a separate database or keeping local copies, which a stored map would do.
- **Last.fm** needs a paid licence for this use. **Spotify** closed related-artists to new apps.

**Phase 1, step 1 (2026-12-03): ListenBrainz + Discogs style fingerprints** (30% listening, 70% style; the masters file only):

| | WXYC | ListenBrainz | Discogs style | Combined |
|---|---|---|---|---|
| Owner's artists covered | 33/59 | 45/59 | 54/59 | 55/59 (93%) |
| Genre accuracy, top 132 links (chance 31%) | 17 links only | 48% | 67% | 67% |
| Strong links per artist (owner's) | 0.3 | 2.5 | 7.3 | 5.5 |

- **Discogs IDs:** 61 of 87 came from MusicBrainz's direct link, 9 from an album title and 10 from the common-sense checks; 7 had none. The demo "Wednesday" resolved to the right band.
- **The genre check flatters Discogs styles,** whose tags partly define the genre groups.
- **The blind test is the referee:** in a three-way test (WXYC, ListenBrainz alone, combined) on 15 of the owner's artists, the combined map was the strong favourite.

**Phase 1, step 2 (2026-12-03): labels and credits from the releases file** (19.7M releases; one pass took 5 minutes with ~80 MB of memory):

| | Step 1 (listening + style) | Step 2 (+ labels, credits) |
|---|---|---|
| Owner's artists with usable data | 55/59 (93%) | **59/59 (100%)** |
| Pairs of the owner's artists the map connects | 903 of 1,711 (53%) | **1,540 (90%)** |
| Pairs linked directly | 84 | 171 |
| Genre accuracy, top 132 links | 67% | 68% |
| Strong links per artist | 6.2 | 6.3 |

- **Alone, labels and credits are weak** on genre accuracy (42–48%, chance 31%).
- **As a bonus on top of listening and style, they're neutral.** Averaging them in instead diluted strong links from 6.2 to 2.8, so §6.3 uses: score = 0.3·listening + 0.7·style, plus 0.2·labels + 0.2·credits, capped at 1.
- **Their value is coverage, connectedness (the step-count map), and explanations.** Examples: MUNA ↔ Phoebe Bridgers share Dead Oceans and Saddest Factory plus a co-producer; MUNA ↔ HAIM share National Anthem.
- **Technical and admin credits** (lacquer cutting, mastering, design, photography, A&R, legal) are filtered out.

**Decision: include the releases file in production.**

**Phase 0, Discogs coverage (2026-12-03), from the December 2026 artists and masters dumps** (the releases file not yet used):

| The owner's 59 artists | Result |
|---|---|
| Discogs match confirmed by an album title on our lists | 33 (56%) |
| Name-only match (mostly artist-only entries, no title to check) | 20 (34%) |
| On Discogs but no masters (releases only) | 6 (10%) |
| Missing from Discogs | 0 |
| **Discogs with style data** | **52 (88%)**, vs ListenBrainz 45 (76%) |
| **Either source usable** | **54 (92%)**, gate of 90% met |
| Present in at least one source | 59 (100%) |

Name-only matches can be wrong: the demo artist "Wednesday", with no album to check, matched a 1970s band of the same name. §6.1's safeguards (MusicBrainz→Discogs links, cross-checking against ListenBrainz neighbours, down-weighting unconfirmed matches) are required, not optional. The six "releases only" artists need the releases file for style data.

## 4. Sources

### 4.1 ListenBrainz similar artists

- **What:** for an artist (by MusicBrainz ID), up to 100 artists ranked by how often listeners play them in the same listening session, with a raw score.
- **Access:** `labs.api.listenbrainz.org/similar-artists/json?artist_mbids=…&algorithm=session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30`. No key.
- **Licence: not yet confirmed.** The endpoint carries no licence text, and ListenBrainz's terms pages render only in a browser. MetaBrainz's datasets don't share one licence: canonical MusicBrainz data is CC0, but at least one listening-based dataset is "non-commercial use only" (metabrainz.org/datasets/derived-dumps, read 2026-12-03). Similar-artists is derived from listening, so assume non-commercial until confirmed. That's fine for this personal, non-commercial project (WXYC is on the same footing); confirm before any commercial use.
- **Caveats:** it's a "labs" API. It may change without notice and has no published rate limit, so we cache aggressively and fetch slowly. It is keyed by MusicBrainz ID, so artists must be matched to MusicBrainz first (§6.1).

### 4.2 Discogs data dumps

- **What:** monthly XML dumps of artists, labels, masters and releases (the December 2026 set is published). Each release carries its genres, fine-grained styles (about 600), labels, year, country, and artist and extra-artist credits (members, producers, engineers, featured artists).
- **Access:** download from `data.discogs.com`. December 2026 sizes (compressed): artists 480 MB, labels 88 MB, masters 609 MB, releases 10.6 GB (confirmed 2026-12-03). Only releases needs a streaming parse.
- **Licence:** CC0 "No Rights Reserved" (stated on data.discogs.com, checked 2026-12-03).
- **Optional API:** a free personal token (60 requests/minute) helps incremental matching between monthly dumps. *Terms to confirm* before relying on it in production. The dumps alone are enough.

### 4.3 MusicBrainz (identity only)

Used to turn our artists into MusicBrainz IDs for ListenBrainz. The search already runs through our proxy; core MusicBrainz data is CC0.

## 5. Approach in one picture

```
 members' lists ──► listed artists (a few hundred to a few thousand)
                         │
            ┌────────────┴─────────────┐
            ▼                          ▼
   match to MusicBrainz ID     match to Discogs artist ID
   (name + album titles)       (name + album titles)
            │                          │
            ▼                          ▼
   ListenBrainz neighbours     style fingerprint · labels · credits graph
   (listening)                 (scene and sound)
            └────────────┬─────────────┘
                         ▼
        pairwise similarity among listed artists  +  link distance
                         │
                         ▼
     artist_similarity table ──► graph pull, closest taste, explanations
```

## 6. Design

### 6.1 Matching our artists (entity resolution)

Names alone are ambiguous: Apple has at least six different artists called "Wednesday". The fix comes in layers, strongest first.

**1. The member picks, and we keep the ID.** Artist search shows one album per result, so a member chooses knowingly: "Wednesday · Alternative · Bleeds (2025)" vs "Wednesday · Pop · Last Kiss (1974)". Shipped 2026-12-03 (`attachExamples` in `web/src/lib/itunes.ts`, one batched Apple lookup per search). The pick stores a unique ID: Apple's artist ID, or the MusicBrainz ID for MusicBrainz results.

**2. Follow IDs, don't guess.** MusicBrainz records each artist's links to other services. From the stored Apple ID we can reach the MusicBrainz ID (for ListenBrainz), and from that the Discogs ID, with no name matching at all. Checked: Big Thief's MusicBrainz entry links to Apple Music 1083255351 and Discogs 5009441. Not every artist has these links, so the checks below remain.

**3. Common-sense checks** for entries without a usable ID (hand-added artists, older entries, missing links), in order of strength:

1. **Catalogue match:** the candidate's releases include an album or song from our lists. Decisive.
2. **Listener volume:** ListenBrainz's popularity endpoint (`POST api.listenbrainz.org/1/popularity/artist` with MBIDs) returns total listens and listeners; Big Thief has 601,772 listens from 10,781 listeners. A candidate with at least 10 times the listeners of the next wins; closer than that is treated as ambiguous.
3. **Recent activity:** a year-end list favours artists with releases in the last few years.
4. **The member's other picks:** a candidate whose ListenBrainz neighbours or Discogs styles overlap with the member's other artists is likelier.
5. **Apple's ranking:** its search order already favours popular, current artists.

A guess is accepted only when these agree clearly. Otherwise the artist is stored as unconfirmed and weighted down, rather than guessed.

**4. Store the result** with its method (`picked`, `id-link`, `catalogue`, `heuristic`, `manual`) and confidence. A small "Not this artist?" control on a member's list lets them re-pick, which then overrides everything.

### 6.2 Signals

Each signal yields a score in 0..1 for a pair of artists (a, b).

1. **Listening (ListenBrainz).**
   - Normalise each neighbour list's raw scores to 0..1 by rank.
   - **Reciprocity:** a link counts fully when it runs both ways (a lists b and b lists a), and half when one-way. This curbs drift toward big names.
   - **Popularity damping:** divide by a factor that grows with how many listed artists name b as a neighbour, so a few universal artists don't connect everyone. **As built:** not implemented; reciprocity is the only damping (see RELATEDNESS.md).
2. **Style fingerprint (Discogs).**
   - Per artist: counts of styles and genres across their releases (masters deduplicated, so 12 pressings of one album count once).
   - Weight rare styles up (TF-IDF over all Discogs artists).
   - Score: cosine similarity of the two fingerprints.
3. **Shared labels (Discogs).**
   - Score: overlap of label sets, each label weighted by rarity, so a small label counts for much more than a major. Imprints and distributors are filtered out where Discogs marks them. **As built:** only "Not On Label", "No Label", "none" and "unknown" are dropped; the score is the cosine of rarity-weighted label vectors.
4. **Credits graph (Discogs).**
   - Nodes are artists and people. Edges connect people to the artists they're credited on: members, producers, engineers, featured artists.
   - **Busy-person damping:** a producer credited on 500 artists contributes little to any one link.
   - Score: based on the shortest damped path between a and b (§6.3). **As built:** the cosine of the two artists' person vectors, each person weighted by `share / ln(2 + their credits anywhere)`; credits only feed `hops` (below), not a path score.

### 6.3 Combining, and distance

- **Similarity:** `s(a,b) = min(1, 0.3·listening + 0.7·style + 0.2·labels + 0.2·credits)`, from Phase 1 (§3). Labels and credits are a bonus, not averaged in, which kept strong links from being diluted. When a source knows neither artist, its weight is spread over the others, so missing data isn't counted as "unrelated". **As built:** only listening and style stand in for each other (either one alone carries the base); missing labels or credits count as 0.
- **Distance ("how many steps apart"):** build one weighted graph with an edge wherever any signal is strong (ListenBrainz neighbour, a shared person, a shared rare label). Edge cost is `−log(strength)`.
  - **Weighted distance:** the cheapest path.
  - **Hop count:** shown alongside, because people understand "3 steps".
  - **Paths are kept,** so explanations can show the chain (Big Thief → Adrianne Lenker → producer → …).
- **As built:** only the hop count exists. One step is a pair scoring ≥ 0.3, a shared label or a shared person; a breadth-first search goes up to 4 steps. No weighted distance or paths are stored.
- **Why not hop count alone:** in music graphs nearly everything is 2–4 hops apart, and hubs shorten everything. Weighting and damping keep distance meaningful.
- **Considered alternative:** personalised PageRank (random-walk closeness). It's more robust than shortest paths but harder to explain. Revisit if distances look flat.

### 6.4 Scope and scale

We only need pairs of *listed* artists. With N listed artists that's N(N−1)/2 pairs: 3,000 artists gives about 4.5 million candidate pairs.

- **Store only pairs above a threshold:** the top 50 per artist plus anything above a minimum score. **As built:** a pair is kept if it scores ≥ 0.1 *and* is in either artist's top 50. That's at most around 150,000 rows, fine for Postgres.
- **The Discogs credits graph is built for the neighbourhood of listed artists only,** not all of Discogs.

## 7. Data model (as built)

Migration `20261206000000_artist_map.sql`, with styles made public in `20261207000000_styles_invite_artists_drop_wxyc.sql`. Only the service role writes. `artist_key` is the listed name, trimmed and lower-cased (`web/src/lib/world.ts#artistKeyOf`).

| Table | Columns | Who reads it |
|---|---|---|
| `artist_ids` | `artist_key`, `name`, `apple_id`, `mbid`, `discogs_ids integer[]`, `match_method` (`picked`, `id-link`, `catalogue`, `heuristic`, `manual`, `none`), `match_confidence`, `checked_at` | Pipeline only |
| `artist_signals` | `artist_key`, `lb_neighbours` jsonb, `lb_fetched_at`, `styles` jsonb (`s:`/`g:` tag → weight), `labels` jsonb, `people` jsonb, `names` jsonb (display names for `why`), `discogs_fetched_at` | The site reads `artist_key` and `styles` only (column grants) |
| `artist_similarity` | `a`, `b` (a < b), `score`, `listening`, `style`, `labels`, `credits`, `hops`, `why` jsonb (`label`, `person {name, role}`, `styles`, `listeners`), `run_id` | Public |
| `artist_map_runs` | `id`, `kind` (`daily`/`monthly`), `at`, `artists`, `pairs`, `ok`, `note` | Public; a failed run has `ok = false` and the error in `note` |

`artist_wxyc` was dropped in `20261207000000`.

## 8. Pipelines (as built)

All in `scripts/artist-map/` (`run.ts daily|monthly`).

1. **Daily** (GitHub Actions, `.github/workflows/artist-map.yml`, 06:17 UTC; start by hand with `gh workflow run artist-map.yml -f mode=daily`):
   - resolve new listed artists to Apple, MusicBrainz and Discogs ids (`resolve.ts`);
   - fetch ListenBrainz neighbours for artists never fetched or older than 30 days, 0.4 s apart (`listenbrainz.ts`);
   - rescore **every** pair (`score.ts`), upsert, then delete rows from older runs;
   - write an `artist_map_runs` row.

   Choosing `monthly` in the workflow's manual dispatch only logs "discogs skipped": GitHub's runners can't reach data.discogs.com.
2. **Monthly Discogs** (by hand, from the owner's Mac, after the 1st): `python3 scripts/artist-map/monthly-from-mac.py`. It reads the service key from the Supabase CLI login without printing it, streams the masters and releases dumps (~20 minutes), writes styles, labels and people to `artist_signals`, and rescores.
3. **Environment:** `SUPABASE_SERVICE_ROLE_KEY` is required. `SUPABASE_URL` is optional and **falls back to production** (`VITE_SUPABASE_URL` in `web/.env.production`); set it to `http://127.0.0.1:54321` to run against the local stack (`docs/LOCAL_DEV.md`). `DISCOGS_DIR` points at already-downloaded dumps (`masters.xml.gz`, `releases.xml.gz`).
4. **New artists between Discogs runs** get ListenBrainz the next day and Discogs at the next monthly run.

## 9. Site changes

- **`world.ts`:** load `artist_similarity` for listed artists instead of `artist_wxyc`.
- **Graph:** the taste pull blends shared entries with the new score. The checkbox becomes "Count related artists, from ListenBrainz and Discogs".
- **Closest taste:** add one line of explanation from `why`, for example "you both list artists on Dead Oceans" or "linked through producer X".
- **Credits:** replace the WXYC credits (footer, How it works, graph) with ListenBrainz and Discogs credits; CC0 doesn't require them, but it's good practice.

## 10. Plan

| Phase | What | Effort | Decision gate |
|---|---|---|---|
| 0. Discogs coverage ✓ | Match the 59 owner artists (plus the panel) to Discogs, confirmed by album titles | Done 2026-12-03 | Passed: 92% together (§3) |
| 1. Offline prototype ✓ | ListenBrainz + Discogs style fingerprints for the 87-artist panel | Done 2026-12-03 | 100% coverage of the owner's artists; 90% of pairs connected; won the blind test |
| 2. Blind test ✓ | Three unlabelled lists (WXYC, ListenBrainz-only, combined) for 15 artists the owner knows | Done 2026-12-03 | Combined was the strong favourite |
| 3. Production data (live) | Migration `20261206000000_artist_map`, pipeline `scripts/artist-map/`, workflow `.github/workflows/artist-map.yml`. Verified end to end on the local stack | Live 2026-12-04: daily in GitHub Actions; the monthly Discogs step is run by hand from the owner's Mac (`scripts/artist-map/monthly-from-mac.py`) because data.discogs.com blocks GitHub's runners | Tables filled; spot checks pass |
| 4. Site switch ✓ | The graph reads `artist_similarity`; checkbox, footer and How it works credit ListenBrainz and Discogs; why lines on person pages and in Shared Taste; members' top styles (`artist_signals.styles` made public) | Live 2026-12-04 | Graph looks right on real data |
| 5. Clean up ✓ | `artist_wxyc` dropped (migration `20261207000000`); WXYC removed from `save-list`; name matching moved to `_shared/names.ts` | Done 2026-12-04 | — |

Production steps follow AGENTS.md: migrations first, then functions (owner approval), then the push.

## 11. Risks

| Risk | Mitigation |
|---|---|
| ListenBrainz labs endpoint changes or disappears | Cache everything; Discogs still stands alone; MetaBrainz also publishes data dumps we could compute from. |
| Wrong artist matches invent links | Confirm by album titles; store confidence; manual overrides; unconfirmed matches weighted down. |
| Discogs styles are crowd-entered and uneven | Fingerprints average across all of an artist's releases; TF-IDF mutes common tags. |
| Hubs (busy producers, universal artists) flatten distances | Damping in §6.2; check the distance distribution in Phase 1. |
| Digital-only newcomers missing from both | Accept "no data" honestly; shared entries still work; revisit hand-added links if it bites. |
| The job silently stops | Every run writes an `artist_map_runs` row (`ok`, `note`). Nothing on the site flags stale data yet; check the table (AGENTS.md). |

## 12. Open questions

1. **Discogs personal token:** worth creating for faster matching and between-dump top-ups? It's free; the API terms need a read first.
2. **ListenBrainz licence** for the similar-artists data: CC0, or non-commercial like some other listening-derived datasets? Check listenbrainz.org's data and terms pages in a browser, or ask on the MetaBrainz forum. Non-commercial is acceptable for now.
3. ~~**Where the monthly job runs**~~: the owner's Mac, because data.discogs.com blocks GitHub's runners.
4. **How explanations read:** which "why" lines feel right on a person page.
5. **Weights:** fit from data in Phase 1, or set by taste after the blind test.
