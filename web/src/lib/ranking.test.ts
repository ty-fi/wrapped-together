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

import { artistAffinities, artistKernel, type WxycArtist } from './ranking';

describe('artist similarity (WXYC)', () => {
  const wx = new Map<string, WxycArtist>([
    ['big thief', { wxyc_id: 1, community: 2, neighbors: [{ id: 2, w: 0.66 }] }],
    ['soccer mommy', { wxyc_id: 2, community: 2, neighbors: [] }],
    ['waxahatchee', { wxyc_id: 3, community: 2, neighbors: [] }],
    ['autechre', { wxyc_id: 4, community: 9, neighbors: [] }],
  ]);
  it('scores the same artist 1, linked artists by edge weight, same community a little', () => {
    expect(artistKernel('big thief', 'big thief', wx)).toBe(1);
    expect(artistKernel('soccer mommy', 'big thief', wx)).toBeCloseTo(0.528, 3); // 0.66 × 0.8, either direction
    expect(artistKernel('soccer mommy', 'waxahatchee', wx)).toBe(0.1);
    expect(artistKernel('big thief', 'autechre', wx)).toBe(0);
    expect(artistKernel('big thief', 'unknown band', wx)).toBe(0);
  });
  it('finds people close without a shared album, and is 1 for identical lists', () => {
    const artist = new Map([[1, 'big thief'], [2, 'soccer mommy'], [3, 'autechre']]);
    const items = [
      { user_id: 'u', rank: 1, album_id: 1 },
      { user_id: 'v', rank: 1, album_id: 2 },
      { user_id: 'w', rank: 1, album_id: 3 },
      { user_id: 'x', rank: 1, album_id: 1 },
    ];
    const pairs = artistAffinities(items, (id) => artist.get(id), wx);
    const score = (a: string, b: string) => pairs.find((p) => p.a === a && p.b === b)?.score ?? 0;
    expect(score('u', 'x')).toBe(1);
    expect(score('u', 'v')).toBeCloseTo(0.528, 3);
    expect(score('u', 'w')).toBe(0); // unrelated: dropped below minScore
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
