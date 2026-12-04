// What goes on the poster: up to three columns, each "my" or "friends'" top albums, songs,
// artists or styles, and the people picture for the header. Pure, so it's tested.
import { rankAlbums } from './ranking';
import { community, egoLayout } from './social';
import { allMemberStyles, rankStyles } from './styles';
import type { PosterAlbum, PosterPeople, PosterSection } from './poster';
import type { World } from './world';
import type { ListKind } from '../../../supabase/functions/_shared/itunes';

export type Whose = 'mine' | 'friends';
export type What = ListKind | 'styles';
export type ColumnChoice = { whose: Whose; what: What };

/** A column needs this many entries to be drawn (the same rule as posting a list). */
export const COLUMN_MIN = 5;

const NOUN: Record<What, string> = { albums: 'albums', songs: 'songs', artists: 'artists', styles: 'styles' };

export const columnTitle = (c: ColumnChoice) => (c.whose === 'mine' ? `Top ${NOUN[c.what]}` : `Friends' top ${NOUN[c.what]}`);

export type ColumnSource = {
  world: World | null;
  me: string;
  /** The member's own posted lists (fresh from the editor, so they beat a cached world). */
  mine: PosterSection[];
  /** The member's own top styles, best first. */
  myStyles: string[];
  /** Friends: the member's community (social.ts), not counting the member. */
  friends: Set<string>;
};

/** A style as a poster entry: no cover, so it draws as a dither tile seeded by its name. */
const styleEntry = (style: string): PosterAlbum => ({ title: style, artist: '', artwork_base: null });

/** The entries for one column, in rank order (at most 10). */
export function columnEntries(c: ColumnChoice, src: ColumnSource): PosterAlbum[] {
  if (c.whose === 'mine') {
    if (c.what === 'styles') return src.myStyles.slice(0, 10).map(styleEntry);
    return (src.mine.find((s) => s.kind === c.what)?.entries ?? []).slice(0, 10);
  }
  const w = src.world;
  if (!w || !src.friends.size) return [];
  if (c.what === 'styles') return rankStyles(allMemberStyles(w), (u) => src.friends.has(u)).slice(0, 10).map((r) => styleEntry(r.style));
  const k = w.byKind[c.what];
  return rankAlbums(k.items, (u) => src.friends.has(u))
    .slice(0, 10)
    .map((r) => k.entries.get(r.album_id))
    .filter((e): e is NonNullable<typeof e> => !!e)
    .map((e) => ({ title: e.title, artist: e.artist, artwork_base: e.artwork_base, colors: e.colors }));
}

/** The member's friends within `steps` (Infinity = everyone they're tied to at all). */
export const friendsOf = (w: World | null, me: string, steps: number) => (w ? community(w, me, steps) : new Set<string>());

/** The default columns: the member's own posted lists, in the order given (artists, songs, albums), up to three. */
export function defaultColumns(mine: PosterSection[]): (ColumnChoice | null)[] {
  const out: (ColumnChoice | null)[] = mine.filter((s) => s.entries.length >= COLUMN_MIN).slice(0, 3).map((s) => ({ whose: 'mine', what: s.kind }));
  while (out.length < 3) out.push(null);
  return out;
}

/** The people header: the member's neighbourhood within two steps, labels on the member and direct ties. */
export function posterPeople(w: World, me: string): PosterPeople | null {
  if (!w.byId.has(me)) return null;
  const { nodes, links } = egoLayout(w, me, 2);
  if (nodes.length < 2) return null;
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  return {
    nodes: nodes.map((n) => ({
      x: n.x!, y: n.y!, handle: w.byId.get(n.id)!.handle,
      center: n.id === me, near: n.dist === 1, label: n.dist <= 1,
    })),
    links: links.map((l) => ({ a: index.get(l.source)!, b: index.get(l.target)!, kind: l.kind })),
  };
}
