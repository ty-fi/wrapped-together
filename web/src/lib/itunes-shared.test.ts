import { describe, expect, it } from 'vitest';
import { artworkAt, artworkBase, toAlbumRow, validateAlbumIds, validateItems } from '../../../supabase/functions/_shared/itunes';

describe('shared itunes helpers', () => {
  it('turns a sized artwork URL into a template', () => {
    const base = artworkBase('https://is1-ssl.mzstatic.com/image/thumb/a/b/634904078164.png/100x100bb.jpg');
    expect(base).toBe('https://is1-ssl.mzstatic.com/image/thumb/a/b/634904078164.png/{w}x{h}bb.jpg');
    expect(artworkAt(base, 1200)).toMatch(/\/1200x1200bb\.jpg$/);
  });
  it('maps a lookup result to an album row', () => {
    const row = toAlbumRow({
      wrapperType: 'collection', collectionId: 1, collectionName: 'T', artistName: 'A',
      releaseDate: '2026-03-01T08:00:00Z', artworkUrl100: 'https://x/y/100x100bb.jpg',
      collectionViewUrl: 'https://music.apple.com/us/album/t/1?uo=4',
    });
    expect(row).toEqual({
      id: 1, title: 'T', artist: 'A', release_date: '2026-03-01',
      artwork_base: 'https://x/y/{w}x{h}bb.jpg', apple_url: 'https://music.apple.com/us/album/t/1',
    });
  });
  it('accepts 5 to 10 distinct items, Apple or custom', () => {
    const five = [1, 2, 3, 4, 5].map((id) => ({ id }));
    expect(validateItems(five)).toBeNull();
    expect(validateItems([...five, { custom: { artist: 'Local Band', title: 'Basement Tapes' } }])).toBeNull();
    expect(validateItems(five.slice(0, 4))).toMatch(/between 5 and 10/);
    expect(validateItems([...five, ...five.map((x) => ({ id: x.id + 10 })), { id: 99 }])).toMatch(/between 5 and 10/);
    expect(validateItems([...five, { id: 1 }])).toMatch(/twice/);
    expect(validateItems([...five, { custom: { artist: 'A', title: 'B!' } }, { custom: { artist: ' a ', title: 'b' } }])).toMatch(/twice/);
    expect(validateItems([...five, { custom: { artist: '', title: 'B' } }])).toMatch(/artist and a title/);
    expect(validateItems([1, 2, 3, 4, 5.5].map((id) => ({ id })))).toMatch(/whole numbers/);
    expect(validateItems([1, 2, 3, 4, -7].map((id) => ({ id })))).toBeNull(); // a saved custom or MusicBrainz album
    expect(validateItems([1, 2, 3, 4, { mbid: '15408c1f-f9ab-3d90-a9c3-0068465d1d76' }].map((x) => (typeof x === 'number' ? { id: x } : x)))).toBeNull();
    expect(validateItems([1, 2, 3, 4, { mbid: 'nope' }].map((x) => (typeof x === 'number' ? { id: x } : x)))).toMatch(/MusicBrainz/);
    expect(validateAlbumIds([1, 2, 3, 4, 5])).toBeNull();
  });

});
