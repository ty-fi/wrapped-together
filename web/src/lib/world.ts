// Loads everything public for a year in a few paged requests: members, list items,
// and the albums they reference. Cached for the session; call refreshWorld() after saves.
import { supabase, LIST_YEAR } from './supabase';
import type { Lch } from './colors';
import type { Item, WxycArtist } from './ranking';
import { LIST_KINDS, TAB_ORDER, type ListKind } from '../../../supabase/functions/_shared/itunes';

export type Member = { id: string; handle: string; referred_by: string | null; created_at: string; links: Record<string, string> };
export type Album = { id: number; title: string; artist: string; artwork_base: string | null; release_date: string | null; colors: Lch[] | null; apple_url: string | null; source: 'apple' | 'custom' };

/** Any list entry, in one shape. For artists, `title` is the name and `artist` is ''. */
export type Entry = { id: number; title: string; artist: string; artwork_base: string | null; colors?: Lch[] | null; source?: string };

/** One kind's lists: ranking input, entries by id, and each member's ids in rank order. */
export type KindData = { items: Item[]; entries: Map<number, Entry>; listsByUser: Map<string, number[]> };

export type World = {
  /** Albums, songs and artists. (`items`, `albums` and `listsByUser` below are the albums kind.) */
  byKind: Record<ListKind, KindData>;
  members: Member[];
  byId: Map<string, Member>;
  byHandle: Map<string, Member>;
  items: Item[];
  albums: Map<number, Album>;
  listsByUser: Map<string, number[]>; // album ids in rank order
  /** WXYC semantic-index data by artist key (lower-cased artist name). */
  wxyc: Map<string, WxycArtist>;
};

const PAGE = 1000;

type Row = {
  user_id: string; kind: ListKind | null; rank: number;
  album_id: number | null; track_id: number | null; artist_id: number | null;
  albums: Album | null;
  tracks: Entry | null;
  artists: Omit<Entry, 'artist'> | null;
}; // Supabase's default max rows per request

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
      paged<Row>((f, t) =>
        supabase
          .from('list_items')
          .select(
            'user_id, kind, rank, album_id, track_id, artist_id, ' +
              'albums(id, title, artist, artwork_base, release_date, colors, apple_url, source), ' +
              'tracks(id, title, artist, artwork_base, source), artists(id, title:name, artwork_base, source)',
          )
          .eq('year', LIST_YEAR)
          .order('user_id')
          .order('kind')
          .order('rank')
          .range(f, t),
      ),
      paged<WxycArtist & { artist_key: string }>((f, t) =>
        supabase.from('artist_wxyc').select('artist_key, wxyc_id, community, neighbors').range(f, t),
      ).catch(() => []), // similarity is a bonus; the page works without it
    ]);
    const byKind = Object.fromEntries(
      LIST_KINDS.map((k) => [k, { items: [], entries: new Map(), listsByUser: new Map() } as KindData]),
    ) as Record<ListKind, KindData>;
    const albums = new Map<number, Album>();
    for (const r of rows) {
      const kind = (r.kind ?? 'albums') as ListKind;
      const id = r.album_id ?? r.track_id ?? r.artist_id;
      const entry = r.albums ?? r.tracks ?? (r.artists ? { ...r.artists, artist: '' } : null);
      if (id == null || !entry) continue;
      const k = byKind[kind];
      k.entries.set(id, entry);
      if (kind === 'albums' && r.albums) albums.set(id, r.albums);
      // `album_id` is the entry id within its kind (the ranking maths is kind-agnostic).
      k.items.push({ user_id: r.user_id, rank: r.rank, album_id: id });
      const l = k.listsByUser.get(r.user_id) ?? [];
      l[r.rank - 1] = id;
      k.listsByUser.set(r.user_id, l);
    }
    const items = byKind.albums.items;
    const listsByUser = byKind.albums.listsByUser;
    return {
      byKind,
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

// ---------------------------------------------------------------------------
// Combining kinds (taste, graph): one id space for albums, songs and artists.
// ---------------------------------------------------------------------------

const KIND_INDEX: Record<ListKind, number> = { albums: 0, songs: 1, artists: 2 };

/** Encodes (kind, id) as one integer: 3·id + kind. Works for negative ids too. */
export const encodeEntry = (kind: ListKind, id: number) => id * 3 + KIND_INDEX[kind];
export function decodeEntry(code: number): { kind: ListKind; id: number } {
  const k = ((code % 3) + 3) % 3;
  return { kind: LIST_KINDS[k]!, id: (code - k) / 3 };
}

/** Every list item of every kind, in the combined id space. */
export function allItems(w: World): Item[] {
  return LIST_KINDS.flatMap((kind) => w.byKind[kind].items.map((it) => ({ ...it, album_id: encodeEntry(kind, it.album_id) })));
}

/** The entry for a combined id. */
export function entryOf(w: World, code: number): (Entry & { kind: ListKind }) | undefined {
  const { kind, id } = decodeEntry(code);
  const e = w.byKind[kind].entries.get(id);
  return e ? { ...e, kind } : undefined;
}

/** The artist behind a combined id (an artist's own name for artist entries), as a WXYC artist key. */
export function artistKeyOf(w: World, code: number): string | undefined {
  const e = entryOf(w, code);
  if (!e) return undefined;
  return (e.kind === 'artists' ? e.title : e.artist).trim().toLowerCase() || undefined;
}

/** A member's #1 from their first published list (albums, then songs, then artists). */
/** A member's #1 from their first posted list, in display order (artists, songs, albums). */
export function firstPick(w: World, uid: string): (Entry & { kind: ListKind }) | undefined {
  for (const kind of TAB_ORDER) {
    const id = w.byKind[kind].listsByUser.get(uid)?.[0];
    const e = id !== undefined ? w.byKind[kind].entries.get(id) : undefined;
    if (e) return { ...e, kind };
  }
  return undefined;
}

/** Members who've posted at least one list. */
export const postedMembers = (w: World) => new Set(LIST_KINDS.flatMap((k) => [...w.byKind[k].listsByUser.keys()]));
