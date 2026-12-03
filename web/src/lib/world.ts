// Loads everything public for a year in a few paged requests: members, list items,
// and the albums they reference. Cached for the session; call refreshWorld() after saves.
import { supabase, LIST_YEAR } from './supabase';
import type { Lch } from './colors';
import type { Item, WxycArtist } from './ranking';

export type Member = { id: string; handle: string; referred_by: string | null; created_at: string; links: Record<string, string> };
export type Album = { id: number; title: string; artist: string; artwork_base: string | null; release_date: string | null; colors: Lch[] | null; apple_url: string | null; source: 'apple' | 'custom' };

export type World = {
  members: Member[];
  byId: Map<string, Member>;
  byHandle: Map<string, Member>;
  items: Item[];
  albums: Map<number, Album>;
  listsByUser: Map<string, number[]>; // album ids in rank order
  /** WXYC semantic-index data by artist key (lower-cased artist name). */
  wxyc: Map<string, WxycArtist>;
};

const PAGE = 1000; // Supabase's default max rows per request

async function paged<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

let cached: Promise<World> | null = null;

export function loadWorld(): Promise<World> {
  cached ??= (async () => {
    const [members, rows, wxycRows] = await Promise.all([
      paged<Member>((f, t) => supabase.from('profiles').select('id, handle, referred_by, created_at, links').order('created_at').range(f, t)),
      paged<Item & { albums: Album }>((f, t) =>
        supabase
          .from('list_items')
          .select('user_id, rank, album_id, albums(id, title, artist, artwork_base, release_date, colors, apple_url, source)')
          .eq('year', LIST_YEAR)
          .order('user_id')
          .order('rank')
          .range(f, t),
      ),
      paged<WxycArtist & { artist_key: string }>((f, t) =>
        supabase.from('artist_wxyc').select('artist_key, wxyc_id, community, neighbors').range(f, t),
      ).catch(() => []), // similarity is a bonus; the page works without it
    ]);
    const albums = new Map<number, Album>();
    const listsByUser = new Map<string, number[]>();
    const items: Item[] = [];
    for (const r of rows) {
      albums.set(r.album_id, r.albums);
      items.push({ user_id: r.user_id, rank: r.rank, album_id: r.album_id });
      const l = listsByUser.get(r.user_id) ?? [];
      l[r.rank - 1] = r.album_id;
      listsByUser.set(r.user_id, l);
    }
    return {
      members,
      byId: new Map(members.map((m) => [m.id, m])),
      byHandle: new Map(members.map((m) => [m.handle.toLowerCase(), m])),
      items,
      albums,
      listsByUser,
      wxyc: new Map(wxycRows.map((r) => [r.artist_key, r])),
    };
  })();
  cached.catch(() => (cached = null));
  return cached;
}

export function refreshWorld() {
  cached = null;
}
