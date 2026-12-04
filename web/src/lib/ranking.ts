// Ranking maths shared by the chart, person pages, and circle charts.
// Must match the SQL views (album_ranking, affinity_edges): see ranking.test.ts.

export type Item = { user_id: string; rank: number; album_id: number };

export type AlbumScore = {
  album_id: number;
  points: number;
  mentions: number;
  firsts: number;
  avg_rank: number;
};

/** Borda count: #1 = 10 points … #10 = 1. Ties: mentions, then #1s, then id. */
export function rankAlbums(items: Iterable<Item>, include?: (userId: string) => boolean): AlbumScore[] {
  const acc = new Map<number, { points: number; mentions: number; firsts: number; rankSum: number }>();
  for (const it of items) {
    if (include && !include(it.user_id)) continue;
    const a = acc.get(it.album_id) ?? { points: 0, mentions: 0, firsts: 0, rankSum: 0 };
    a.points += 11 - it.rank;
    a.mentions += 1;
    a.firsts += it.rank === 1 ? 1 : 0;
    a.rankSum += it.rank;
    acc.set(it.album_id, a);
  }
  return [...acc]
    .map(([album_id, a]) => ({
      album_id,
      points: a.points,
      mentions: a.mentions,
      firsts: a.firsts,
      avg_rank: Math.round((a.rankSum / a.mentions) * 100) / 100,
    }))
    .sort((x, y) => y.points - x.points || y.mentions - x.mentions || y.firsts - x.firsts || x.album_id - y.album_id);
}

export type Affinity = { a: string; b: string; shared: number; score: number; albums: number[] };

/** Pairs of members sharing ≥ minShared albums; score = Σ (11−ra)(11−rb) / 100. */
export function affinities(items: Iterable<Item>, minShared = 2): Affinity[] {
  const byAlbum = new Map<number, Item[]>();
  for (const it of items) {
    const list = byAlbum.get(it.album_id);
    if (list) list.push(it);
    else byAlbum.set(it.album_id, [it]);
  }
  const pairs = new Map<string, Affinity & { raw: number }>();
  for (const [album, list] of byAlbum) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        let x = list[i]!, y = list[j]!;
        if (x.user_id === y.user_id) continue;
        if (x.user_id > y.user_id) [x, y] = [y, x];
        const key = `${x.user_id}|${y.user_id}`;
        const p = pairs.get(key) ?? { a: x.user_id, b: y.user_id, shared: 0, score: 0, raw: 0, albums: [] };
        p.shared += 1;
        p.raw += (11 - x.rank) * (11 - y.rank);
        p.albums.push(album);
        pairs.set(key, p);
      }
    }
  }
  return [...pairs.values()]
    .filter((p) => p.shared >= minShared)
    .map(({ raw, ...p }) => ({ ...p, score: Math.round(raw) / 100 }))
    .sort((x, y) => y.score - x.score);
}

/** Breadth-first hop distances from `center` over an undirected edge list. */
export function distances(center: string, edges: Iterable<[string, string]>): Map<string, number> {
  const adj = new Map<string, string[]>();
  const link = (u: string, v: string) => {
    const l = adj.get(u);
    if (l) l.push(v);
    else adj.set(u, [v]);
  };
  for (const [u, v] of edges) {
    link(u, v);
    link(v, u);
  }
  const dist = new Map<string, number>([[center, 0]]);
  const queue = [center];
  for (let qi = 0; qi < queue.length; qi++) {
    const u = queue[qi]!;
    for (const v of adj.get(u) ?? []) {
      if (!dist.has(v)) {
        dist.set(v, dist.get(u)! + 1);
        queue.push(v);
      }
    }
  }
  return dist;
}

// ---------------------------------------------------------------------------
// Artist-level similarity: two people can be close without sharing a single pick,
// when their artists are related. Related-artist scores come from the artist map
// (ListenBrainz listening + Discogs styles, labels and credits; docs/ARTIST_MAP.md),
// precomputed per pair in artist_similarity.
// ---------------------------------------------------------------------------

/** Related-artist scores, keyed by pairKey(a, b). */
export type ArtistSimilarity = Map<string, { score: number; why: Why | null; hops: number | null }>;
export type Why = { label?: string; person?: { name: string; role: string }; styles?: string[]; listeners?: boolean };
export const pairKey = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);

/** Kernel between two artists (by artist key): 1 for the same artist, else their map score (0..1). */
export function artistKernel(a: string, b: string, sim: ArtistSimilarity): number {
  if (a === b) return 1;
  return sim.get(pairKey(a, b))?.score ?? 0;
}

export type ArtistAffinity = { a: string; b: string; score: number };

/**
 * Rank-weighted similarity between members' artists, as a kernel cosine:
 * score(U,V) = K(U,V) / √(K(U,U) · K(V,V)), with K(U,V) = Σ wU(x)·wV(y)·k(x,y) and w = (11 − best rank)/10.
 * Dividing by each list's similarity to itself keeps it in 0..1 and stops lists of mutually
 * related artists scoring high with everyone just for being clustered.
 * 1 means identical artists at identical ranks; 0 means nothing related.
 */
export function artistAffinities(
  items: Iterable<Item>,
  artistOf: (albumId: number) => string | undefined,
  sim: ArtistSimilarity,
  minScore = 0.05,
): ArtistAffinity[] {
  const weights = new Map<string, Map<string, number>>(); // user → artist key → weight
  for (const it of items) {
    const key = artistOf(it.album_id);
    if (!key) continue;
    const m = weights.get(it.user_id) ?? new Map<string, number>();
    m.set(key, Math.max(m.get(key) ?? 0, (11 - it.rank) / 10));
    weights.set(it.user_id, m);
  }
  const users = [...weights.keys()].sort();
  const K = (U: Map<string, number>, V: Map<string, number>) => {
    let s = 0;
    for (const [x, wu] of U) for (const [y, wv] of V) s += wu * wv * artistKernel(x, y, sim);
    return s;
  };
  const self = new Map(users.map((u) => [u, Math.sqrt(K(weights.get(u)!, weights.get(u)!))]));
  const out: ArtistAffinity[] = [];
  for (let i = 0; i < users.length; i++) {
    for (let j = i + 1; j < users.length; j++) {
      const U = weights.get(users[i]!)!, V = weights.get(users[j]!)!;
      const score = Math.min(1, K(U, V) / (self.get(users[i]!)! * self.get(users[j]!)! || 1));
      if (score >= minScore) out.push({ a: users[i]!, b: users[j]!, score: Math.round(score * 1000) / 1000 });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
