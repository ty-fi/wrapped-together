import { describe, expect, it } from 'vitest';
import { affinities, distances, rankAlbums, type Item } from './ranking';

// Same fixture as supabase/tests/core.test.sql so the two implementations agree.
const owner = 'u1', bee = 'u2';
const items: Item[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((album_id, i) => ({ user_id: owner, rank: i + 1, album_id })),
  ...[2, 1, 11, 12, 13, 14, 15, 16, 17, 3].map((album_id, i) => ({ user_id: bee, rank: i + 1, album_id })),
];

describe('rankAlbums', () => {
  it('matches the SQL fixture', () => {
    const r = rankAlbums(items);
    const byId = new Map(r.map((x) => [x.album_id, x]));
    expect(byId.get(1)!.points).toBe(19);
    expect(byId.get(2)!.points).toBe(19);
    expect(byId.get(3)!.mentions).toBe(2);
  });
  it('breaks ties by mentions, then #1s, then id', () => {
    const r = rankAlbums(items);
    expect(r.slice(0, 2).map((x) => x.album_id)).toEqual([1, 2]); // both 19 pts, 2 mentions, 1 first → id
  });
  it('filters by member', () => {
    expect(rankAlbums(items, (u) => u === bee)[0]!.album_id).toBe(2);
  });
});

describe('affinities', () => {
  it('matches the SQL fixture score', () => {
    const [p] = affinities(items);
    expect(p).toMatchObject({ a: owner, b: bee, shared: 3, score: 1.88 });
    expect(p!.albums.sort()).toEqual([1, 2, 3]);
  });
});

describe('distances', () => {
  it('walks an undirected graph', () => {
    const d = distances('a', [['b', 'a'], ['b', 'c'], ['d', 'e']]);
    expect(Object.fromEntries(d)).toEqual({ a: 0, b: 1, c: 2 });
  });
});

import { artistAffinities, artistKernel, pairKey, type ArtistSimilarity } from './ranking';

describe('artist similarity (artist map)', () => {
  const sim: ArtistSimilarity = new Map([[pairKey('big thief', 'soccer mommy'), { score: 0.6, why: { label: 'Saddle Creek' }, hops: 1 }]]);
  it('scores the same artist 1, related artists by their map score in either order, others 0', () => {
    expect(artistKernel('big thief', 'big thief', sim)).toBe(1);
    expect(artistKernel('soccer mommy', 'big thief', sim)).toBe(0.6);
    expect(artistKernel('big thief', 'soccer mommy', sim)).toBe(0.6);
    expect(artistKernel('big thief', 'autechre', sim)).toBe(0);
  });
  it('finds people close without a shared pick, and is 1 for identical lists', () => {
    const artist = new Map([[1, 'big thief'], [2, 'soccer mommy'], [3, 'autechre']]);
    const items = [
      { user_id: 'u', rank: 1, album_id: 1 },
      { user_id: 'v', rank: 1, album_id: 2 },
      { user_id: 'w', rank: 1, album_id: 3 },
      { user_id: 'x', rank: 1, album_id: 1 },
    ];
    const pairs = artistAffinities(items, (id) => artist.get(id), sim);
    const score = (a: string, b: string) => pairs.find((p) => p.a === a && p.b === b)?.score ?? 0;
    expect(score('u', 'x')).toBe(1);
    expect(score('u', 'v')).toBeCloseTo(0.6, 3);
    expect(score('u', 'w')).toBe(0); // unrelated: dropped below minScore
  });
  it('stays within 0..1 when a list is full of related artists', () => {
    const dense: ArtistSimilarity = new Map([
      [pairKey('a', 'b'), { score: 0.8, why: null, hops: 1 }],
      [pairKey('a', 'c'), { score: 0.8, why: null, hops: 1 }],
      [pairKey('b', 'c'), { score: 0.8, why: null, hops: 1 }],
    ]);
    const artist = new Map([[1, 'a'], [2, 'b'], [3, 'c']]);
    const items = [
      { user_id: 'u', rank: 1, album_id: 1 }, { user_id: 'u', rank: 2, album_id: 2 },
      { user_id: 'v', rank: 1, album_id: 2 }, { user_id: 'v', rank: 2, album_id: 3 },
    ];
    const [p] = artistAffinities(items, (id) => artist.get(id), dense);
    expect(p!.score).toBeGreaterThan(0.8);
    expect(p!.score).toBeLessThanOrEqual(1);
  });
});

import { decodeEntry, encodeEntry } from './world';
describe('combined entry ids', () => {
  it('round-trips every kind, including negative ids, without collisions', () => {
    const seen = new Set<number>();
    for (const kind of ['albums', 'songs', 'artists'] as const) {
      for (const id of [1, 2, 1097861387, -1, -2, -1000000000000]) {
        const code = encodeEntry(kind, id);
        expect(decodeEntry(code)).toEqual({ kind, id });
        expect(seen.has(code)).toBe(false);
        seen.add(code);
      }
    }
  });
});
