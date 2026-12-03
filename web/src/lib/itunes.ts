// Browser-side album search against the iTunes Search API (CORS: *).
import { artworkBase, isAlbum, type ItunesCollection } from '../../../supabase/functions/_shared/itunes';
import { caaBase } from '../../../supabase/functions/_shared/musicbrainz';
import { hash } from './palette';

export type SearchAlbum = {
  id: number;
  title: string;
  artist: string;
  year: number | null;
  artwork_base: string | null;
  explicit: boolean;
  source: 'apple' | 'musicbrainz';
  /** MusicBrainz release-group id (MusicBrainz results only). */
  mbid?: string;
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
    source: 'apple',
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

// ---------------------------------------------------------------------------
// MusicBrainz (https://musicbrainz.org): a second catalogue, for what Apple lacks.
// ---------------------------------------------------------------------------

const mbCache = new Map<string, SearchAlbum[]>();

/** A stable negative id for an unsaved MusicBrainz result (keys, selection). */
const tempId = (mbid: string) => -(1e12 + (hash(mbid) % 1e9));

export async function searchMusicBrainz(term: string, signal?: AbortSignal): Promise<SearchAlbum[]> {
  const q = term.trim().toLowerCase();
  if (q.length < 2) return [];
  const hit = mbCache.get(q);
  if (hit) return hit;
  // Through our proxy: MusicBrainz throttles anonymous browser requests.
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/search-musicbrainz?q=${encodeURIComponent(q)}`, {
    signal,
    headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
  });
  if (!res.ok) throw new Error(`musicbrainz search ${res.status}`);
  const rows = (await res.json()) as { mbid: string; title: string; artist: string; date: string | null }[];
  const out = rows.map<SearchAlbum>((r) => ({
    id: tempId(r.mbid),
    title: r.title,
    artist: r.artist,
    year: r.date ? Number(r.date.slice(0, 4)) : null,
    artwork_base: caaBase(r.mbid), // may 404: covers fall back to a generated dither
    explicit: false,
    source: 'musicbrainz',
    mbid: r.mbid,
    editions: [],
  }));
  mbCache.set(q, out);
  return out;
}

/** Apple first; then MusicBrainz albums Apple doesn't already have (same artist + title). */
export function mergeResults(apple: SearchAlbum[], mb: SearchAlbum[], max = 20): SearchAlbum[] {
  const key = (a: SearchAlbum) => `${a.artist.toLowerCase()}\u0000${normalizeTitle(a.title)}`;
  const seen = new Set(apple.flatMap((a) => [a, ...a.editions]).map(key));
  const extra: SearchAlbum[] = [];
  for (const a of mb) {
    const k = key(a);
    if (seen.has(k)) continue;
    seen.add(k);
    extra.push(a);
  }
  return [...apple, ...extra.slice(0, 8)].slice(0, max);
}
