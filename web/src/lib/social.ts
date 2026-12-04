// Who knows whom: invites (profiles.referred_by, permanent and the strongest tie) and
// connections (either person can add or remove one; table `connections`). Shared by the
// graph page, the People tab on /me and the poster.
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import { distances } from './ranking';
import type { World } from './world';

export type SocialKind = 'invite' | 'connection';
export type SocialEdge = { a: string; b: string; kind: SocialKind };

/** How hard each tie pulls on the graph (taste pulls are 0..0.6 on top). */
export const SOCIAL_WEIGHT: Record<SocialKind, number> = { invite: 1, connection: 0.6 };

type SocialSource = Pick<World, 'members' | 'connections'>;

/** Every tie, invites first. A pair that's both keeps only the invite. */
export function socialEdges(w: SocialSource): SocialEdge[] {
  const out: SocialEdge[] = [];
  const seen = new Set<string>();
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const m of w.members) {
    if (!m.referred_by) continue;
    seen.add(key(m.id, m.referred_by));
    out.push({ a: m.referred_by, b: m.id, kind: 'invite' });
  }
  for (const [a, b] of w.connections) {
    if (seen.has(key(a, b))) continue;
    seen.add(key(a, b));
    out.push({ a, b, kind: 'connection' });
  }
  return out;
}

/** Hop distances from `center` over invites and connections. */
export function socialDistances(w: SocialSource, center: string): Map<string, number> {
  return distances(center, socialEdges(w).map((e) => [e.a, e.b] as [string, string]));
}

/** `uid`'s community: everyone within `steps` invites or connections, not counting `uid`. */
export function community(w: SocialSource, uid: string, steps = 1): Set<string> {
  const d = socialDistances(w, uid);
  return new Set([...d].filter(([id, n]) => id !== uid && n <= steps).map(([id]) => id));
}

/** The people `uid` is invited to or by: always connected, can't be removed. */
export function inviteTies(w: SocialSource, uid: string): Set<string> {
  const me = w.members.find((m) => m.id === uid);
  const out = new Set(w.members.filter((m) => m.referred_by === uid).map((m) => m.id));
  if (me?.referred_by) out.add(me.referred_by);
  return out;
}

/** The pair key used for the connections table and the UI. */
export const connectionKey = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

/**
 * Replays set-connection operations, in order, onto a set of pairs. Each op says what the
 * pair should be (on or off), so the last op for a pair wins and repeats are harmless:
 * this is the same rule set_connection follows in the database.
 */
export function applyOps(pairs: [string, string][], ops: { a: string; b: string; on: boolean }[]): [string, string][] {
  const m = new Map(pairs.map((p) => [`${p[0]}|${p[1]}`, p] as const));
  for (const op of ops) {
    const p = connectionKey(op.a, op.b);
    if (op.on) m.set(`${p[0]}|${p[1]}`, p);
    else m.delete(`${p[0]}|${p[1]}`);
  }
  return [...m.values()];
}

export type EgoNode = SimulationNodeDatum & { id: string; dist: number };
export type EgoLink = { source: string; target: string; kind: SocialKind };

/**
 * A still picture of `center`'s neighbourhood within `steps`, for the poster: the layout
 * runs to rest up front (no animation), seeded so the same data gives the same picture.
 * Positions are in a unit square around (0, 0); scale them to the frame.
 */
export function egoLayout(w: SocialSource, center: string, steps = 2): { nodes: EgoNode[]; links: EgoLink[] } {
  const d = socialDistances(w, center);
  const inside = new Set([...d].filter(([, n]) => n <= steps).map(([id]) => id));
  const order = w.members.filter((m) => inside.has(m.id));
  const nodes: EgoNode[] = order.map((m, i) => {
    // Deterministic start: a sunflower spiral, centre first.
    const r = m.id === center ? 0 : Math.sqrt(i + 1) * 30;
    const a = i * 2.39996;
    return { id: m.id, dist: d.get(m.id)!, x: r * Math.cos(a), y: r * Math.sin(a), ...(m.id === center ? { fx: 0, fy: 0 } : {}) };
  });
  const links: EgoLink[] = socialEdges(w)
    .filter((e) => inside.has(e.a) && inside.has(e.b))
    .map((e) => ({ source: e.a, target: e.b, kind: e.kind }));
  const sim = forceSimulation<EgoNode>(nodes)
    .force('charge', forceManyBody<EgoNode>().strength(-220))
    .force('collide', forceCollide<EgoNode>(34))
    .force('x', forceX<EgoNode>(0).strength(0.06))
    .force('y', forceY<EgoNode>(0).strength(0.06))
    .force(
      'link',
      forceLink<EgoNode, { source: string | EgoNode; target: string | EgoNode; kind: SocialKind }>(links.map((l) => ({ ...l })))
        .id((n) => n.id)
        .distance((l) => (l.kind === 'invite' ? 70 : 95))
        .strength((l) => 0.6 * SOCIAL_WEIGHT[l.kind]),
    )
    .stop();
  sim.tick(300);
  // Normalise into [-0.5, 0.5] on the longer side, centre stays at 0.
  const ext = Math.max(1, ...nodes.map((n) => Math.max(Math.abs(n.x!), Math.abs(n.y!))));
  for (const n of nodes) {
    n.x = n.x! / (2 * ext);
    n.y = n.y! / (2 * ext);
  }
  return { nodes, links };
}
