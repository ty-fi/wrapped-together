import { describe, expect, it } from 'vitest';
import { norm } from '../../../supabase/functions/_shared/wxyc';

describe('WXYC name matching', () => {
  it('folds case, accents, punctuation, and a leading "the"', () => {
    expect(norm('ROSALÍA')).toBe(norm('Rosalia'));
    expect(norm('The Weeknd')).toBe(norm('weeknd'));
    expect(norm('Tyler, The Creator')).toBe('tyler the creator');
    expect(norm('Fontaines D.C.')).toBe(norm('Fontaines DC'));
  });
});
