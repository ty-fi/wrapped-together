import { describe, expect, it } from 'vitest';
import { buildQuery, isListable, mbDate } from '../../../supabase/functions/_shared/musicbrainz';
import { artworkAt } from '../../../supabase/functions/_shared/itunes';

describe('MusicBrainz helpers', () => {
  it('boosts artist and title matches and strips search syntax from input', () => {
    expect(buildQuery('big thief')).toBe('(artist:"big thief"^4 OR releasegroup:"big thief"^2 OR (big thief)) AND primarytype:(album OR ep)');
    // Quotes, brackets, colons and wildcards from the user can't change the query's structure.
    expect(buildQuery('a"b) OR (c:d*')).toBe('(artist:"a b OR c d"^4 OR releasegroup:"a b OR c d"^2 OR (a b OR c d)) AND primarytype:(album OR ep)');
  });
  it('keeps albums and EPs, drops compilations and live albums', () => {
    expect(isListable({ id: 'x', title: 't', 'primary-type': 'Album' })).toBe(true);
    expect(isListable({ id: 'x', title: 't', 'primary-type': 'EP', 'secondary-types': ['Mixtape/Street'] })).toBe(true);
    expect(isListable({ id: 'x', title: 't', 'primary-type': 'Album', 'secondary-types': ['Live'] })).toBe(false);
    expect(isListable({ id: 'x', title: 't', 'primary-type': 'Single' })).toBe(false);
  });
  it('normalises partial dates and snaps Cover Art Archive sizes', () => {
    expect(mbDate('2026')).toBe('2026-01-01');
    expect(mbDate('2026-03')).toBe('2026-03-01');
    expect(artworkAt('https://coverartarchive.org/release-group/abc/front-{w}', 600)).toMatch(/front-1200$/);
    expect(artworkAt('https://coverartarchive.org/release-group/abc/front-{w}', 100)).toMatch(/front-250$/);
  });
});
