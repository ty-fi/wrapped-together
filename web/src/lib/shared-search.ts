// Entries members already added by hand or from MusicBrainz, offered in search so
// others can pick the same one instead of typing it again. Read straight from the
// public tables; a pick keeps the entry's real negative id, so save-list takes it as { id }.
import type { ListKind } from '../../../supabase/functions/_shared/itunes';
import { sharedFilters, type SearchAlbum } from './itunes';
import { supabase } from './supabase';

const TABLE = { albums: 'albums', songs: 'tracks', artists: 'artists' } as const;
const cache = new Map<string, SearchAlbum[]>();

type Row = {
  id: number;
  title: string;
  artist?: string;
  release_date?: string | null;
  artwork_base: string | null;
  source: string;
  external_id: string | null;
};

export async function searchShared(term: string, kind: ListKind = 'albums', signal?: AbortSignal): Promise<SearchAlbum[]> {
  const q = term.trim().toLowerCase();
  const filters = sharedFilters(q, kind);
  if (q.length < 2 || !filters.length) return [];
  const cacheKey = `${kind}|${q}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;
  const cols =
    kind === 'artists'
      ? 'id, title:name, artwork_base, source, external_id'
      : 'id, title, artist, release_date, artwork_base, source, external_id';
  // The inner join keeps only entries on at least one list.
  let query = supabase
    .from(TABLE[kind])
    .select(`${cols}, list_items!inner(rank)`)
    .in('source', ['custom', 'musicbrainz']);
  for (const f of filters) query = query.or(f);
  query = query
    .order(kind === 'artists' ? 'name' : 'title')
    .limit(1, { referencedTable: 'list_items' })
    .limit(5);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const out = ((data ?? []) as unknown as Row[]).map<SearchAlbum>((r) => ({
    id: r.id,
    kind,
    title: r.title,
    artist: kind === 'artists' ? '' : r.artist ?? '',
    year: r.release_date ? Number(r.release_date.slice(0, 4)) : null,
    artwork_base: r.artwork_base,
    explicit: false,
    source: 'member',
    mbid: r.source === 'musicbrainz' ? r.external_id ?? undefined : undefined,
    editions: [],
  }));
  cache.set(cacheKey, out);
  return out;
}
