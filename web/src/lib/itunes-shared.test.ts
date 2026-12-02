import { describe, expect, it } from 'vitest';
import { artworkAt, artworkBase, toAlbumRow, validateAlbumIds } from '../../../supabase/functions/_shared/itunes';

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
  it('validates ten distinct ids', () => {
    expect(validateAlbumIds([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBeNull();
    expect(validateAlbumIds([1, 1, 3, 4, 5, 6, 7, 8, 9, 10])).toMatch(/distinct/);
    expect(validateAlbumIds([1, 2])).toMatch(/10/);
    expect(validateAlbumIds('x')).toMatch(/10/);
    expect(validateAlbumIds([1, 2, 3, 4, 5, 6, 7, 8, 9, 1.5])).toMatch(/integers/);
  });
});
