// Browser-side search: albums, songs and artists from the iTunes Search API (CORS: *),
// plus MusicBrainz through our proxy (see searchMusicBrainz).
import { artworkBase, isAlbum, isArtist, isSong, type ItunesArtist, type ItunesCollection, type ItunesTrack, type ListKind } from '../../../supabase/functions/_shared/itunes';
import { caaBase } from '../../../supabase/functions/_shared/musicbrainz';
import { hash } from './palette';

/** A search result of any kind. For artists, `title` is the name and `artist` a note (genre, place). */
export type SearchAlbum = {
  id: number;
  kind?: ListKind; // undefined = albums (older call sites)
  title: string;
  artist: string;
  year: number | null;
  artwork_base: string | null;
  explicit: boolean;
  /** 'member': already saved here by a member (hand-added or from MusicBrainz), with its real negative id. */
  source: 'apple' | 'musicbrainz' | 'member';
  /** MusicBrainz id (MusicBrainz results, and member entries that came from MusicBrainz). */
  mbid?: string;
  editions: SearchAlbum[]; // other versions (deluxe, clean, remaster) grouped under this one
  /** Artists only: one of their albums, so same-named artists can be told apart. */
  example?: { title: string; year: number | null };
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

export async function searchMusicBrainz(term: string, signal?: AbortSignal, kind: ListKind = 'albums'): Promise<SearchAlbum[]> {
  const q = term.trim().toLowerCase();
  if (q.length < 2) return [];
  const cacheKey = `${kind}|${q}`;
  const hit = mbCache.get(cacheKey);
  if (hit) return hit;
  const type = kind === 'songs' ? 'recording' : kind === 'artists' ? 'artist' : 'release-group';
  // Through the site's own proxy (web/functions/api/musicbrainz.ts): MusicBrainz
  // throttles anonymous browser requests. In dev, Vite forwards /api to the live site.
  const res = await fetch(`/api/musicbrainz?type=${type}&q=${encodeURIComponent(q)}`, { signal });
  if (!res.ok) throw new Error(`musicbrainz search ${res.status}`);
  type Row = { mbid: string; title?: string; name?: string; artist?: string; note?: string | null; date?: string | null; rg?: string | null };
  const rows = (await res.json()) as Row[];
  const out = rows.map<SearchAlbum>((r) => ({
    id: tempId(r.mbid),
    kind,
    title: kind === 'artists' ? r.name ?? '' : r.title ?? '',
    artist: kind === 'artists' ? r.note ?? '' : r.artist ?? '',
    year: r.date ? Number(r.date.slice(0, 4)) : null,
    // Albums: their own cover; songs: their album's; artists: none (a generated dither).
    artwork_base: kind === 'albums' ? caaBase(r.mbid) : kind === 'songs' && r.rg ? caaBase(r.rg) : null,
    explicit: false,
    source: 'musicbrainz',
    mbid: r.mbid,
    editions: [],
  }));
  mbCache.set(cacheKey, out);
  return out;
}

const resultKey = (a: SearchAlbum) =>
  a.kind === 'artists' ? normalizeTitle(a.title) : `${a.artist.toLowerCase()}\u0000${normalizeTitle(a.title)}`;

/**
 * Apple first; then entries members already added (see shared-search.ts), then MusicBrainz.
 * A later source's result is dropped when an earlier one has it: same artist + title,
 * same name (artists), or same MusicBrainz id.
 */
export function mergeResults(apple: SearchAlbum[], mb: SearchAlbum[], shared: SearchAlbum[] = [], max = 20): SearchAlbum[] {
  const seen = new Set(apple.flatMap((a) => [a, ...a.editions]).map(resultKey));
  const take = (list: SearchAlbum[], limit: number) => {
    const out: SearchAlbum[] = [];
    for (const a of list) {
      const keys = [resultKey(a), ...(a.mbid ? [`mbid:${a.mbid}`] : [])];
      if (keys.some((k) => seen.has(k))) continue;
      for (const k of keys) seen.add(k);
      out.push(a);
    }
    return out.slice(0, limit);
  };
  const members = take(shared, 5);
  return [...apple, ...members, ...take(mb, 8)].slice(0, max);
}

/**
 * Words for PostgREST `ilike` filters. Characters that are syntax inside `or=(...)`
 * (commas, parentheses, quotes, backslashes, colons) and the wildcards `*` and `%`
 * become spaces. At most four words.
 */
export function filterWords(term: string): string[] {
  return term
    .toLowerCase()
    .replace(/[,()*%"'\\:]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .slice(0, 4);
}

/** One `or` filter per word, so every word must appear in one of the entry's columns. */
export function sharedFilters(term: string, kind: ListKind): string[] {
  const cols = kind === 'artists' ? ['name'] : ['title', 'artist'];
  return filterWords(term).map((w) => cols.map((c) => `${c}.ilike.*${w}*`).join(','));
}

// ---------------------------------------------------------------------------
// Songs and artists (Apple)
// ---------------------------------------------------------------------------

const songCache = new Map<string, SearchAlbum[]>();
const artistCache = new Map<string, SearchAlbum[]>();

async function itunes(params: Record<string, string>, signal?: AbortSignal, endpoint: 'search' | 'lookup' = 'search') {
  const url = new URL(`https://itunes.apple.com/${endpoint}`);
  url.search = new URLSearchParams({ ...params, country: 'US' }).toString();
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`search failed: ${res.status}`);
  return ((await res.json()) as { results?: Record<string, unknown>[] }).results ?? [];
}

const COVER_NOISE = /\b(karaoke|tribute|originally performed|in the style of|cover|instrumental|piano version|string (quartet|orchestra)|lullaby|8-bit)\b/i;
const words = (x: string) => normalizeTitle(x).split(' ').filter((w) => w.length > 1);

/**
 * Apple's song search often ranks covers and karaoke versions above the original.
 * Re-rank: results whose artist is named in the query first, cover-noise last;
 * otherwise keep Apple's order.
 */
export function rankSongs(results: SearchAlbum[], query: string): SearchAlbum[] {
  const q = new Set(words(query));
  const score = (r: SearchAlbum) => {
    const artist = words(r.artist);
    const named = artist.length > 0 && artist.every((w) => q.has(w)) ? 2 : artist.some((w) => q.has(w)) ? 1 : 0;
    const noise = COVER_NOISE.test(`${r.title} ${r.artist}`) ? -3 : 0;
    return named + noise;
  };
  return results
    .map((r, i) => ({ r, i, s: score(r) }))
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .map(({ r }) => r);
}

/** Songs, with the same track on a single and on its album grouped as editions (album version first). */
export async function searchSongs(term: string, listYear: number, signal?: AbortSignal): Promise<SearchAlbum[]> {
  const q = term.trim().toLowerCase();
  if (q.length < 2) return [];
  const hit = songCache.get(q);
  if (hit) return hit;
  const raw = (await itunes({ term: q, entity: 'song', media: 'music', limit: '40' }, signal)).filter(isSong) as (ItunesTrack & { trackExplicitness?: string })[];
  const songs = raw.map<SearchAlbum>((r) => ({
    id: r.trackId,
    kind: 'songs',
    title: r.trackName,
    artist: r.artistName,
    year: r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : null,
    artwork_base: r.artworkUrl100 ? artworkBase(r.artworkUrl100) : null,
    explicit: r.trackExplicitness === 'explicit',
    source: 'apple',
    editions: [],
  }));
  const out = rankSongs(groupEditions(songs, listYear), q).slice(0, 15);
  songCache.set(q, out);
  return out;
}

export async function searchArtists(term: string, signal?: AbortSignal): Promise<SearchAlbum[]> {
  const q = term.trim().toLowerCase();
  if (q.length < 2) return [];
  const hit = artistCache.get(q);
  if (hit) return hit;
  const raw = (await itunes({ term: q, entity: 'musicArtist', limit: '15' }, signal)).filter(isArtist) as ItunesArtist[];
  // One album per artist, in one request, so same-named artists can be told apart
  // ("Wednesday · Bleeds (2025)" vs "Wednesday · Last Kiss (1974)"). Best effort.
  let albums: Record<string, unknown>[] = [];
  if (raw.length) {
    try {
      albums = await itunes({ id: raw.map((r) => r.artistId).join(','), entity: 'album', limit: '1' }, signal, 'lookup');
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
    }
  }
  const out = attachExamples(raw.map<SearchAlbum>((r) => ({
    id: r.artistId,
    kind: 'artists',
    title: r.artistName,
    artist: r.primaryGenreName ?? '',
    year: null,
    artwork_base: null, // Apple has no artist photos; the saved artist gets their top album's cover
    explicit: false,
    source: 'apple',
    editions: [],
  })), albums);
  artistCache.set(q, out);
  return out;
}

/** Give each artist result its first album from an Apple lookup: a title, year and cover. */
export function attachExamples(artists: SearchAlbum[], lookup: Record<string, unknown>[]): SearchAlbum[] {
  const byArtist = new Map<number, Record<string, unknown>>();
  for (const r of lookup) {
    if (r.wrapperType !== 'collection' || typeof r.artistId !== 'number' || byArtist.has(r.artistId)) continue;
    byArtist.set(r.artistId, r);
  }
  return artists.map((a) => {
    const al = byArtist.get(a.id);
    if (!al || typeof al.collectionName !== 'string') return a;
    const year = typeof al.releaseDate === 'string' ? Number(al.releaseDate.slice(0, 4)) || null : null;
    return {
      ...a,
      example: { title: al.collectionName, year },
      artwork_base: a.artwork_base ?? (typeof al.artworkUrl100 === 'string' ? artworkBase(al.artworkUrl100) : null),
    };
  });
}

/** Apple search for any kind. */
export function searchApple(kind: ListKind, term: string, listYear: number, signal?: AbortSignal) {
  return kind === 'songs' ? searchSongs(term, listYear, signal) : kind === 'artists' ? searchArtists(term, signal) : searchAlbums(term, listYear, signal);
}
