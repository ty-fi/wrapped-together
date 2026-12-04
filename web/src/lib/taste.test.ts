import { describe, expect, it } from 'vitest';
import { averageDistances, styleMatches, type TastePair } from './taste';

const pairs: TastePair[] = [
  { a: 'u', b: 'v', weight: 0.9, shared: 4 },
  { a: 'u', b: 'w', weight: 0.5, shared: 2 },
  { a: 'v', b: 'w', weight: 0.1, shared: 1 },
];

describe('averageDistances', () => {
  it('averages 1 − similarity over everyone else, counting no overlap as 1', () => {
    const d = averageDistances(pairs, ['u', 'v', 'w', 'x']);
    expect(d.get('u')).toBeCloseTo((0.1 + 0.5 + 1) / 3, 6);
    expect(d.get('x')).toBe(1); // overlaps with nobody
  });
  it('is empty with fewer than two members', () => {
    expect(averageDistances(pairs, ['u']).size).toBe(0);
  });
});

describe('styleMatches', () => {
  it('keeps the closest 10% of all possible pairs (rounded up), only pairs with overlap', () => {
    expect([...styleMatches(pairs, 4)]).toEqual(['u|v']); // 6 possible pairs → 1
    expect(styleMatches(pairs, 10).size).toBe(3); // 45 possible → 5, but only 3 overlap
  });
});

import { tastePairs } from './taste';
import type { KindData, World } from './world';
describe('tastePairs', () => {
  it('measures shared picks against each pair\'s own lists, in 0..1', () => {
    const albums: KindData = { items: [], entries: new Map(), listsByUser: new Map() };
    const add = (u: string, ids: number[]) => ids.forEach((id, i) => albums.items.push({ user_id: u, rank: i + 1, album_id: id }));
    add('u', [1, 2, 3, 4, 5]);
    add('v', [1, 2, 3, 4, 5]); // identical to u
    add('w', [1, 6, 7, 8, 9]); // shares only u's #1
    const empty = (): KindData => ({ items: [], entries: new Map(), listsByUser: new Map() });
    const w = { byKind: { albums, songs: empty(), artists: empty() }, similar: new Map(), styles: new Map() } as unknown as World;
    const get = (a: string, b: string) => tastePairs(w, false).find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))!.weight;
    expect(get('u', 'v')).toBeCloseTo(1, 9);
    expect(get('u', 'w')).toBeGreaterThan(0.3);
    expect(get('u', 'w')).toBeLessThan(0.5); // one shared #1 out of five picks each, not "100%"
  });
});
