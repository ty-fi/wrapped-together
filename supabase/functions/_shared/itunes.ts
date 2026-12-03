// Shared iTunes helpers. Pure functions; no Deno or network APIs here so the
// web app's tests can import the same code (web/src/lib/itunes.test.ts).

export type ItunesCollection = {
  wrapperType?: string;
  collectionType?: string;
  collectionId: number;
  collectionName: string;
  artistName: string;
  releaseDate?: string;
  artworkUrl100?: string;
  collectionViewUrl?: string;
};

export type AlbumRow = {
  id: number;
  title: string;
  artist: string;
  release_date: string | null;
  artwork_base: string;
  apple_url: string | null;
};

/** `…/100x100bb.jpg` → `…/{w}x{h}bb.jpg` so any size can be requested later. */
export function artworkBase(url: string): string {
  return url.replace(/\/\d+x\d+(bb)?(\.[a-z]+)$/i, '/{w}x{h}bb$2');
}

export function artworkAt(base: string, size: number): string {
  // Cover Art Archive only has 250, 500 and 1200: take the smallest that's big enough.
  if (base.includes('coverartarchive.org')) {
    const snapped = [250, 500, 1200].find((s) => s >= size) ?? 1200;
    return base.replace('{w}', String(snapped));
  }
  return base.replace('{w}', String(size)).replace('{h}', String(size));
}

export function isAlbum(r: Partial<ItunesCollection>): r is ItunesCollection {
  return r.wrapperType === 'collection' && typeof r.collectionId === 'number' && !!r.artworkUrl100;
}

export function toAlbumRow(r: ItunesCollection): AlbumRow {
  return {
    id: r.collectionId,
    title: r.collectionName,
    artist: r.artistName,
    release_date: r.releaseDate ? r.releaseDate.slice(0, 10) : null,
    artwork_base: artworkBase(r.artworkUrl100!),
    apple_url: r.collectionViewUrl ? r.collectionViewUrl.replace(/\?.*$/, '') : null,
  };
}

export const MIN_ALBUMS = 5;
export const MAX_ALBUMS = 10;

export type ListItem = { id: number } | { mbid: string } | { custom: { artist: string; title: string } };

/** Same normalisation as public.album_match_key in SQL. */
export function matchKey(artist: string, title: string): string {
  const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return `${norm(artist)}|${norm(title)}`;
}

/** Validates the save-list payload. Returns an error string, or null when valid. */
export function validateItems(items: unknown): string | null {
  if (!Array.isArray(items) || items.length < MIN_ALBUMS || items.length > MAX_ALBUMS) {
    return `Pick between ${MIN_ALBUMS} and ${MAX_ALBUMS} albums.`;
  }
  const seen = new Set<string>();
  for (const it of items as Record<string, unknown>[]) {
    let key: string;
    if (it && typeof it === 'object' && 'mbid' in it) {
      if (typeof it.mbid !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(it.mbid)) return 'That MusicBrainz id looks wrong.';
      key = `mb:${it.mbid}`;
    } else if (it && typeof it === 'object' && 'id' in it) {
      // > 0: an Apple Music album; < 0: one already saved here (custom or MusicBrainz).
      if (!Number.isSafeInteger(it.id) || it.id === 0) return 'Album ids must be whole numbers.';
      key = `id:${it.id}`;
    } else if (it && typeof it === 'object' && it.custom && typeof it.custom === 'object') {
      const c = it.custom as Record<string, unknown>;
      if (typeof c.artist !== 'string' || typeof c.title !== 'string') return 'Custom albums need an artist and a title.';
      const a = c.artist.trim(), t = c.title.trim();
      if (!a || !t || a.length > 200 || t.length > 200) return 'Custom albums need an artist and a title (up to 200 characters).';
      key = `custom:${matchKey(a, t)}`;
    } else {
      return 'Each item must be an album id, a MusicBrainz id, or a custom album.';
    }
    if (seen.has(key)) return 'The same album is on the list twice.';
    seen.add(key);
  }
  return null;
}

/** Legacy payload: exactly-10 album ids. Kept so an old cached page can still save. */
export function validateAlbumIds(ids: unknown): string | null {
  if (!Array.isArray(ids)) return 'album_ids must be an array';
  return validateItems(ids.map((id) => ({ id })));
}
