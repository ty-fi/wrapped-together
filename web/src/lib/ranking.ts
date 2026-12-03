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
// Artist-level similarity from the WXYC semantic index
// (https://github.com/WXYC/semantic-index): two people can be close without
// sharing an album, when WXYC DJs keep playing their artists back to back.
// ---------------------------------------------------------------------------

export type WxycArtist = { wxyc_id: number | null; community: number | null; neighbors: { id: number; w: number }[] };

const NEIGHBOUR_DISCOUNT = 0.8; // a related artist counts for less than the same artist
const COMMUNITY_CREDIT = 0.1; // same WXYC community, no direct link

/** Kernel between two artists (by artist key): 1 same, ≤ 0.8 related, 0.1 same community. */
export function artistKernel(a: string, b: string, wx: Map<string, WxycArtist>): number {
  if (a === b) return 1;
  const A = wx.get(a), B = wx.get(b);
  if (!A?.wxyc_id || !B?.wxyc_id) return 0;
  if (A.wxyc_id === B.wxyc_id) return 1;
  const ab = A.neighbors.find((n) => n.id === B.wxyc_id)?.w ?? 0;
  const ba = B.neighbors.find((n) => n.id === A.wxyc_id)?.w ?? 0;
  const link = Math.max(ab, ba) * NEIGHBOUR_DISCOUNT;
  if (link > 0) return link;
  return A.community != null && A.community === B.community ? COMMUNITY_CREDIT : 0;
}

export type ArtistAffinity = { a: string; b: string; score: number };

/**
 * Rank-weighted similarity between members' artists, normalised like a cosine:
 * score(U,V) = Σ wU(x)·wV(y)·k(x,y) / √(Σ wU² · Σ wV²), where w = (11 − best rank)/10.
 * 1 means identical artists at identical ranks; 0 means nothing related.
 */
export function artistAffinities(
  items: Iterable<Item>,
  artistOf: (albumId: number) => string | undefined,
  wx: Map<string, WxycArtist>,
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
  const norm = new Map(users.map((u) => [u, Math.sqrt([...weights.get(u)!.values()].reduce((s, w) => s + w * w, 0))]));
  const out: ArtistAffinity[] = [];
  for (let i = 0; i < users.length; i++) {
    for (let j = i + 1; j < users.length; j++) {
      const U = weights.get(users[i]!)!, V = weights.get(users[j]!)!;
      let s = 0;
      for (const [x, wu] of U) for (const [y, wv] of V) s += wu * wv * artistKernel(x, y, wx);
      const score = s / (norm.get(users[i]!)! * norm.get(users[j]!)! || 1);
      if (score >= minScore) out.push({ a: users[i]!, b: users[j]!, score: Math.round(score * 1000) / 1000 });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
