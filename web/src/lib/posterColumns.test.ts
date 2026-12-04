import { describe, expect, it } from 'vitest';
import { columnEntries, columnTitle, defaultColumns, friendsOf, posterPeople } from './posterColumns';
import type { Entry, KindData, Member, World } from './world';

const m = (id: string, referred_by: string | null = null): Member => ({ id, handle: id, referred_by, created_at: '', links: {} });
const empty = (): KindData => ({ items: [], entries: new Map(), listsByUser: new Map() });

// root invited me and pal; me is connected to far (two steps from root's other branch)
function world(): World {
  const members = [m('root'), m('me', 'root'), m('pal', 'root'), m('far', 'pal')];
  const albums = empty();
  const add = (uid: string, ids: number[]) => {
    ids.forEach((id, i) => {
      albums.entries.set(id, { id, title: `A${id}`, artist: `R${id}`, artwork_base: null } as Entry);
      albums.items.push({ user_id: uid, rank: i + 1, album_id: id });
    });
    albums.listsByUser.set(uid, ids);
  };
  add('root', [1, 2, 3, 4, 5]);
  add('pal', [9, 8, 7, 6, 5]);
  add('far', [20, 21, 22, 23, 24]);
  add('me', [1, 9, 30, 31, 32]);
  return {
    byKind: { albums, songs: empty(), artists: empty() },
    members, byId: new Map(members.map((x) => [x.id, x])), byHandle: new Map(),
    items: albums.items, albums: new Map(), listsByUser: albums.listsByUser,
    similar: new Map(), styles: new Map(), connections: [],
  } as World;
}

const mine = [{ kind: 'albums' as const, entries: [1, 9, 30, 31, 32].map((id) => ({ title: `A${id}`, artist: `R${id}`, artwork_base: null })) }];

describe('poster columns', () => {
  it('titles say whose list it is', () => {
    expect(columnTitle({ whose: 'mine', what: 'albums' })).toBe('Top albums');
    expect(columnTitle({ whose: 'friends', what: 'styles' })).toBe("Friends' top styles");
  });

  it('defaults to the member’s own posted lists, padded with empty columns', () => {
    expect(defaultColumns(mine)).toEqual([{ whose: 'mine', what: 'albums' }, null, null]);
  });

  it('ranks friends’ picks without the member’s own list', () => {
    const w = world();
    const friends = friendsOf(w, 'me', 1);
    expect([...friends]).toEqual(['root']);
    const one = columnEntries({ whose: 'friends', what: 'albums' }, { world: w, me: 'me', mine, myStyles: [], friends });
    expect(one.map((e) => e.title)).toEqual(['A1', 'A2', 'A3', 'A4', 'A5']);
    // Two steps reach pal (via root); album 5 is on both lists and climbs to the top.
    const two = columnEntries({ whose: 'friends', what: 'albums' }, { world: w, me: 'me', mine, myStyles: [], friends: friendsOf(w, 'me', 2) });
    expect(two[0]!.title).toBe('A5');
    expect(two.map((e) => e.title)).not.toContain('A30');
  });

  it('the people picture centres the member and labels only direct ties', () => {
    const p = posterPeople(world(), 'me')!;
    const byHandle = new Map(p.nodes.map((n) => [n.handle, n]));
    expect(byHandle.get('me')!.center).toBe(true);
    expect(byHandle.get('root')!.label).toBe(true);
    expect(byHandle.get('pal')!.label).toBe(false); // two steps away: drawn, not labelled
    expect(byHandle.has('far')).toBe(false); // three steps away
    expect(p.links.every((l) => p.nodes[l.a] && p.nodes[l.b])).toBe(true);
  });
});
