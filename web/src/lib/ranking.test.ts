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
