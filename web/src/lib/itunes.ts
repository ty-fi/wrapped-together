// Browser-side album search against the iTunes Search API (CORS: *).
import { artworkBase, isAlbum, type ItunesCollection } from '../../../supabase/functions/_shared/itunes';

export type SearchAlbum = {
  id: number;
  title: string;
  artist: string;
  year: number | null;
  artwork_base: string;
  explicit: boolean;
  editions: SearchAlbum[]; // other versions (deluxe, clean, remaster) grouped under this one
};

/** Strips edition noise so "X (Deluxe Edition)" groups with "X". */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s*[([][^)\]]*(deluxe|edition|version|remaster|expanded|anniversary|bonus|explicit|clean|live|mono|stereo)[^)\]]*[)\]]/g, '')
    .replace(/\s+-\s+(single|ep)$/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function toSearchAlbum(r: ItunesCollection & { collectionExplicitness?: string }): SearchAlbum {
  return {
    id: r.collectionId,
    title: r.collectionName,
    artist: r.artistName,
    year: r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : null,
    artwork_base: artworkBase(r.artworkUrl100!),
    explicit: r.collectionExplicitness === 'explicit',
    editions: [],
  };
}

/** Groups editions; the primary is the plain title (shortest), preferring explicit over clean. */
export function groupEditions(albums: SearchAlbum[], listYear: number): SearchAlbum[] {
  const groups = new Map<string, SearchAlbum[]>();
  for (const a of albums) {
    const key = `${a.artist.toLowerCase()}\u0000${normalizeTitle(a.title)}`;
    const g = groups.get(key);
    if (g) g.push(a);
    else groups.set(key, [a]);
  }
  const out: SearchAlbum[] = [];
  for (const g of groups.values()) {
    const sorted = [...g].sort(
      (x, y) => x.title.length - y.title.length || Number(y.explicit) - Number(x.explicit),
    );
    const [primary, ...rest] = sorted;
    out.push({ ...primary!, editions: rest });
  }
  // Albums from the list year first, keeping Apple's relevance order otherwise.
  return out
    .map((a, i) => ({ a, i }))
    .sort((x, y) => Number(y.a.year === listYear) - Number(x.a.year === listYear) || x.i - y.i)
    .map(({ a }) => a);
}

const cache = new Map<string, SearchAlbum[]>();

export async function searchAlbums(term: string, listYear: number, signal?: AbortSignal): Promise<SearchAlbum[]> {
  const q = term.trim().toLowerCase();
  if (q.length < 2) return [];
  const hit = cache.get(q);
  if (hit) return hit;
  const url = new URL('https://itunes.apple.com/search');
  url.search = new URLSearchParams({ term: q, entity: 'album', media: 'music', limit: '40', country: 'US' }).toString();
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`search failed: ${res.status}`);
  const json = (await res.json()) as { results?: Partial<ItunesCollection>[] };
  const albums = (json.results ?? [])
    .filter(isAlbum)
    .filter((r) => !/ - Single$/i.test(r.collectionName)) // singles aren't albums; EPs stay
    .map(toSearchAlbum);
  const grouped = groupEditions(albums, listYear).slice(0, 15);
  cache.set(q, grouped);
  return grouped;
}
