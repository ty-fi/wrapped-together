import { describe, expect, it } from 'vitest';
import { MATCH_THRESHOLD, nameSimilarity, norm, pickMatch, searchVariants, type Candidate } from '../../../supabase/functions/_shared/wxyc';

describe('WXYC name matching', () => {
  it('folds case, accents, punctuation, and a leading "the"', () => {
    expect(norm('ROSALÍA')).toBe(norm('Rosalia'));
    expect(norm('The Weeknd')).toBe(norm('weeknd'));
    expect(norm('Tyler, The Creator')).toBe('tyler the creator');
    expect(norm('Fontaines D.C.')).toBe(norm('Fontaines DC'));
    expect(norm('Mount Eerie')).toBe(norm('Mt. Eerie'));
    expect(norm('Saint Vincent')).toBe(norm('St. Vincent'));
    expect(norm('Mountain Goats')).toBe('mountain goats'); // whole words only
  });

  it('scores near-misses high and different artists low', () => {
    expect(nameSimilarity('Simon & Garfunkel', 'Simon and Garfunkel')).toBe(1);
    expect(nameSimilarity('Garfunkel and Simon', 'Simon & Garfunkel')).toBe(1);
    expect(nameSimilarity('Japanese Breakfest', 'Japanese Breakfast')).toBeGreaterThanOrEqual(MATCH_THRESHOLD);
    expect(nameSimilarity('Mike', 'Mika')).toBeLessThan(MATCH_THRESHOLD); // short names must match exactly
    expect(nameSimilarity('Big Thief', 'Big Black')).toBeLessThan(MATCH_THRESHOLD);
  });

  it('searches for featured and collaborating artists separately', () => {
    expect(searchVariants('Kendrick Lamar feat. SZA')).toContain('Kendrick Lamar');
    expect(searchVariants('Fontaines D.C. & ROSALÍA')).toEqual(expect.arrayContaining(['Fontaines D.C.']));
    expect(searchVariants('Beyoncé')).toEqual(['Beyoncé', 'Beyonce']);
    expect(searchVariants('Mount Eerie')).toContain('Mt. Eerie');
  });

  it('picks the closest candidate, breaking ties by plays, and refuses weak ones', () => {
    const c = (id: number, canonical_name: string, total_plays = 1): Candidate => ({ id, canonical_name, community_id: null, total_plays });
    expect(pickMatch('Big Thief', [c(1, 'Big Thief Live'), c(2, 'Big Thief', 882)])?.hit.id).toBe(2);
    expect(pickMatch('Rosalia', [c(1, 'Rosalia', 125), c(2, 'Rosalia', 3)])?.hit.id).toBe(1);
    expect(pickMatch('Big Thief', [c(1, 'Big Black'), c(2, 'Thief')])).toBeNull();
  });
});
