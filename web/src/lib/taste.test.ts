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
