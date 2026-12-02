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

/** Validates the save-list payload. Returns an error string, or null when valid. */
export function validateAlbumIds(ids: unknown): string | null {
  if (!Array.isArray(ids) || ids.length !== 10) return 'album_ids must be an array of 10 ids';
  if (!ids.every((x) => Number.isSafeInteger(x) && (x as number) > 0)) return 'album_ids must be positive integers';
  if (new Set(ids).size !== 10) return 'album_ids must be distinct';
  return null;
}
