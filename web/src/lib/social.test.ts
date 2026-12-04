import { describe, expect, it } from 'vitest';
import { applyOps, community, egoLayout, inviteTies, socialDistances, socialEdges } from './social';

const m = (id: string, referred_by: string | null = null) => ({ id, handle: id, referred_by, created_at: '', links: {} });
// root ── a ── b      a also invited c; d is joined to b by a connection, and e to nobody
const w = {
  members: [m('root'), m('a', 'root'), m('b', 'a'), m('c', 'a'), m('d', 'root'), m('e', 'root')],
  connections: [['b', 'd'], ['a', 'b']] as [string, string][], // a|b is also an invite: kept once, as the invite
};

describe('social', () => {
  it('lists invites and connections once per pair, invites winning', () => {
    const edges = socialEdges(w);
    expect(edges.filter((e) => e.kind === 'invite')).toHaveLength(5);
    expect(edges.filter((e) => e.kind === 'connection')).toEqual([{ a: 'b', b: 'd', kind: 'connection' }]);
  });

  it('measures steps over both kinds of tie', () => {
    const d = socialDistances(w, 'c');
    expect(d.get('a')).toBe(1);
    expect(d.get('b')).toBe(2);
    expect(d.get('d')).toBe(3); // c → a → root → d, or c → a → b → d
  });

  it('a community leaves the person out and grows with steps', () => {
    expect([...community(w, 'b', 1)].sort()).toEqual(['a', 'd']);
    expect([...community(w, 'b', 2)].sort()).toEqual(['a', 'c', 'd', 'root']);
  });

  it('invite ties are your inviter and the people you invited', () => {
    expect([...inviteTies(w, 'a')].sort()).toEqual(['b', 'c', 'root']);
  });

  it('replaying ops in order lands on the last op for each pair', () => {
    const out = applyOps([['a', 'b']], [
      { a: 'c', b: 'd', on: true },
      { a: 'b', b: 'a', on: false },
      { a: 'd', b: 'c', on: false },
      { a: 'd', b: 'c', on: true },
      { a: 'd', b: 'c', on: true },
    ]);
    expect(out).toEqual([['c', 'd']]);
  });

  it('lays out the neighbourhood the same way every time, centre in the middle', () => {
    const one = egoLayout(w, 'b', 2);
    const two = egoLayout(w, 'b', 2);
    expect(one.nodes.map((n) => n.id).sort()).toEqual(['a', 'b', 'c', 'd', 'root']);
    expect(one.nodes.map((n) => [n.x, n.y])).toEqual(two.nodes.map((n) => [n.x, n.y]));
    const c = one.nodes.find((n) => n.id === 'b')!;
    expect([c.x, c.y]).toEqual([0, 0]);
    for (const n of one.nodes) expect(Math.abs(n.x!)).toBeLessThanOrEqual(0.5);
  });
});
