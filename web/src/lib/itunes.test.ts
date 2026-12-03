import { describe, expect, it } from 'vitest';
import { groupEditions, normalizeTitle, type SearchAlbum } from './itunes';

const a = (id: number, title: string, year = 2026, explicit = false, artist = 'Artist'): SearchAlbum => ({
  id, title, artist, year, explicit, artwork_base: 'x/{w}x{h}bb.jpg', editions: [], source: 'apple',
});

describe('normalizeTitle', () => {
  it('strips edition suffixes', () => {
    expect(normalizeTitle('Big Record (Deluxe Edition)')).toBe('big record');
    expect(normalizeTitle('Big Record [2026 Remaster]')).toBe('big record');
    expect(normalizeTitle('Big Record - EP')).toBe('big record');
    expect(normalizeTitle('Live at the Hall')).toBe('live at the hall');
  });
});

describe('groupEditions', () => {
  it('groups editions under the plain title, explicit first', () => {
    const out = groupEditions([a(1, 'Big Record (Deluxe)'), a(2, 'Big Record', 2026, false), a(3, 'Big Record', 2026, true)], 2026);
    expect(out).toHaveLength(1);
    expect(out[0]!.id).toBe(3);
    expect(out[0]!.editions.map((e) => e.id).sort()).toEqual([1, 2]);
  });
  it('keeps different artists apart and sorts the list year first', () => {
    const out = groupEditions([a(1, 'Same', 2019, false, 'A'), a(2, 'Same', 2026, false, 'B')], 2026);
    expect(out.map((x) => x.id)).toEqual([2, 1]);
  });
});

import { mergeResults } from './itunes';
describe('mergeResults', () => {
  it('keeps Apple first and adds only MusicBrainz albums Apple lacks', () => {
    const apple = [a(1, 'Big Record', 2026, false, 'Artist')];
    const mb = [
      { ...a(-1, 'Big Record (Deluxe)', 2026, false, 'Artist'), source: 'musicbrainz' as const, mbid: 'x' },
      { ...a(-2, 'Tape Only', 2026, false, 'Artist'), source: 'musicbrainz' as const, mbid: 'y' },
    ];
    expect(mergeResults(apple, mb).map((r) => r.id)).toEqual([1, -2]);
  });
  it('puts member entries after Apple and drops MusicBrainz results they already cover', () => {
    const apple = [a(1, 'Big Record', 2026, false, 'Artist')];
    const shared = [
      { ...a(-5, 'Big Record', 2026, false, 'Artist'), source: 'member' as const }, // Apple has it
      { ...a(-6, 'Tape Only', 2026, false, 'Artist'), source: 'member' as const },
      { ...a(-7, 'Basement Demos', 2026, false, 'Other'), source: 'member' as const, mbid: 'z' },
    ];
    const mb = [
      { ...a(-1e12 - 1, 'Tape Only', 2026, false, 'Artist'), source: 'musicbrainz' as const, mbid: 'y' }, // same title + artist
      { ...a(-1e12 - 2, 'Basement Demos (Tape)', 2026, false, 'Other Band'), source: 'musicbrainz' as const, mbid: 'z' }, // same MBID
      { ...a(-1e12 - 3, 'Fresh', 2026, false, 'Artist'), source: 'musicbrainz' as const, mbid: 'w' },
    ];
    expect(mergeResults(apple, mb, shared).map((r) => r.id)).toEqual([1, -6, -7, -1e12 - 3]);
  });
});

import { filterWords, sharedFilters } from './itunes';
describe('shared search filters', () => {
  it('strips characters that would break a PostgREST or= filter', () => {
    expect(filterWords('  Sgt. Pepper\'s (Remix), *live* 100% ')).toEqual(['sgt.', 'pepper', 's', 'remix']);
    expect(filterWords('a\\b:c"d')).toEqual(['a', 'b', 'c', 'd']);
    expect(filterWords('(),*')).toEqual([]);
  });
  it('matches title or artist per word, or name for artists', () => {
    expect(sharedFilters('big thief', 'albums')).toEqual([
      'title.ilike.*big*,artist.ilike.*big*',
      'title.ilike.*thief*,artist.ilike.*thief*',
    ]);
    expect(sharedFilters('Mt. Eerie', 'artists')).toEqual(['name.ilike.*mt.*', 'name.ilike.*eerie*']);
  });
});

import { rankSongs } from './itunes';
describe('rankSongs', () => {
  const song = (id: number, title: string, artist: string): SearchAlbum => ({ ...a(id, title, 2026, false, artist), kind: 'songs' });
  it('puts the named artist first and pushes covers and karaoke down', () => {
    const results = [
      song(1, 'Vampire Empire', 'Rat Co.'),
      song(2, 'Vampire Empire (Karaoke Version)', 'Sing King'),
      song(3, 'Vampire Empire', 'Big Thief'),
    ];
    expect(rankSongs(results, 'vampire empire big thief').map((r) => r.id)).toEqual([3, 1, 2]);
    expect(rankSongs(results, 'vampire empire').map((r) => r.id)).toEqual([1, 3, 2]); // no artist named: Apple's order, noise last
  });
});
