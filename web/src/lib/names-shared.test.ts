import { describe, expect, it } from 'vitest';
import { MATCH_THRESHOLD, nameSimilarity, norm } from '../../../supabase/functions/_shared/names';

describe('artist name matching', () => {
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
});
