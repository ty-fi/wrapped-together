// Member-to-member taste: one similarity per pair (0..1), shared by the graph and the home page,
// so "closest" means the same everywhere. Distance = 1 − similarity.
import { affinities, artistAffinities } from './ranking';
import { allItems, artistKeyOf, type World } from './world';

export type TastePair = { a: string; b: string; weight: number; shared: number };

/**
 * Shared picks (rank-weighted, scaled to the closest pair), blended 50/50 with related
 * artists from the artist map when that's on and has data. Pairs with no overlap are absent.
 */
export function tastePairs(w: World, useRelated = true): TastePair[] {
  const everything = allItems(w);
  const overlap = affinities(everything, 1);
  const maxScore = Math.max(0.01, ...overlap.map((p) => p.score));
  const related = useRelated ? artistAffinities(everything, (code) => artistKeyOf(w, code), w.similar) : [];
  const m = new Map<string, { a: string; b: string; pick: number; artist: number; shared: number }>();
  for (const p of overlap) m.set(`${p.a}|${p.b}`, { a: p.a, b: p.b, pick: p.score / maxScore, artist: 0, shared: p.shared });
  for (const p of related) {
    const k = `${p.a}|${p.b}`;
    const e = m.get(k) ?? { a: p.a, b: p.b, pick: 0, artist: 0, shared: 0 };
    e.artist = p.score;
    m.set(k, e);
  }
  const blend = related.length ? 0.5 : 0;
  return [...m.values()].map((e) => ({ a: e.a, b: e.b, shared: e.shared, weight: (1 - blend) * e.pick + blend * e.artist }));
}

export const pairId = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Style matches: the closest `share` of all possible pairs among `members`, among pairs with any overlap. */
export function styleMatches(pairs: TastePair[], members: number, share = 0.1): Set<string> {
  const count = Math.ceil((share * members * (members - 1)) / 2);
  return new Set([...pairs].filter((p) => p.weight > 0).sort((x, y) => y.weight - x.weight).slice(0, count).map((p) => pairId(p.a, p.b)));
}

/** Each member's average distance to every other member (a pair with no overlap is distance 1). */
export function averageDistances(pairs: TastePair[], members: string[]): Map<string, number> {
  const sim = new Map(pairs.map((p) => [pairId(p.a, p.b), p.weight]));
  const out = new Map<string, number>();
  if (members.length < 2) return out;
  for (const a of members) {
    let total = 0;
    for (const b of members) if (b !== a) total += 1 - (sim.get(pairId(a, b)) ?? 0);
    out.set(a, total / (members.length - 1));
  }
  return out;
}
