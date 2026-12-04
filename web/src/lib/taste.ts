// Member-to-member taste: one similarity per pair (0..1), shared by the graph and the home page,
// so "closest" means the same everywhere. Distance = 1 − similarity.
import { affinities, artistAffinities, pairKey, type Why } from './ranking';
import { allItems, artistKeyOf, type World } from './world';
import { memberArtists, type MemberStyles } from './styles';
import { LIST_KINDS } from '../../../supabase/functions/_shared/itunes';

export type TastePair = { a: string; b: string; weight: number; shared: number };

/**
 * Shared picks, blended 50/50 with related artists from the artist map when that's on and has
 * data. Both parts are 0..1 per pair. Pairs with no overlap are absent.
 *
 * Shared picks are a cosine over every pick (all kinds), weighted (11 − rank)/10:
 * Σ wU·wV over shared entries / √(Σ wU² · Σ wV²). Each pair is measured against its own two
 * lists, not against the group's closest pair, so one shared #1 doesn't make a pair "100%".
 */
export function tastePairs(w: World, useRelated = true): TastePair[] {
  const everything = allItems(w);
  const overlap = affinities(everything, 1); // .score = Σ(11 − ra)(11 − rb)/100 = Σ wU·wV
  const norm = new Map<string, number>();
  for (const it of everything) norm.set(it.user_id, (norm.get(it.user_id) ?? 0) + ((11 - it.rank) / 10) ** 2);
  const pickScore = (a: string, b: string, dot: number) => Math.min(1, dot / (Math.sqrt(norm.get(a)! * norm.get(b)!) || 1));
  const related = useRelated ? artistAffinities(everything, (code) => artistKeyOf(w, code), w.similar) : [];
  const m = new Map<string, { a: string; b: string; pick: number; artist: number; shared: number }>();
  for (const p of overlap) m.set(`${p.a}|${p.b}`, { a: p.a, b: p.b, pick: pickScore(p.a, p.b, p.score), artist: 0, shared: p.shared });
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

// ---------------------------------------------------------------------------
// Why two members are close: their strongest related-artist link, and styles they share.
// ---------------------------------------------------------------------------

const names = new WeakMap<World, Map<string, string>>();
/** Display name for an artist key (the first spelling anyone listed). */
export function artistName(w: World, key: string): string {
  let m = names.get(w);
  if (!m) {
    m = new Map();
    for (const kind of LIST_KINDS) {
      for (const e of w.byKind[kind].entries.values()) {
        const name = (kind === 'artists' ? e.title : e.artist).trim();
        const k = name.toLowerCase();
        if (k && !m.has(k)) m.set(k, name);
      }
    }
    names.set(w, m);
  }
  return m.get(key) ?? key;
}

/** One short phrase for why two artists are related. */
export function whyPhrase(why: Why | null | undefined): string {
  if (!why) return '';
  if (why.person) return `both with ${why.person.name}${why.person.role ? `, ${why.person.role.toLowerCase()}` : ''}`;
  if (why.label) return `both on ${why.label}`;
  if (why.listeners) return 'listened to together';
  if (why.styles?.length) return `both ${why.styles.slice(0, 2).join(' and ')}`;
  return '';
}

export type PairWhy = { related?: { x: string; y: string; phrase: string }; styles: string[] };

/**
 * The strongest link between two members' different artists (rank-weighted map score),
 * and the styles in both their top threes.
 */
export function pairWhy(w: World, a: string, b: string, artists = memberArtists(w), mix?: Map<string, MemberStyles>): PairWhy {
  const A = artists.get(a), B = artists.get(b);
  let best: PairWhy['related'] & { s: number } | undefined;
  if (A && B) {
    for (const [x, wx] of A) {
      if (B.has(x)) continue; // the same artist is a shared pick, not a relation
      for (const [y, wy] of B) {
        if (A.has(y)) continue;
        const sim = w.similar.get(pairKey(x, y));
        if (!sim) continue;
        const s = wx * wy * sim.score;
        if (!best || s > best.s) best = { x: artistName(w, x), y: artistName(w, y), phrase: whyPhrase(sim.why), s };
      }
    }
  }
  const top = (id: string) => new Set(mix?.get(id)?.styles.slice(0, 3).map((s) => s.style) ?? []);
  const tb = top(b);
  const styles = [...top(a)].filter((s) => tb.has(s));
  return { related: best && { x: best.x, y: best.y, phrase: best.phrase }, styles };
}

const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** pairWhy as one line, or '' when there's nothing to say. */
export function whyLine(why: PairWhy): string {
  const parts: string[] = [];
  if (why.related) parts.push(`${why.related.x} and ${why.related.y}${why.related.phrase ? ` (${why.related.phrase})` : ''}`);
  if (why.styles.length) parts.push(`both into ${andList(why.styles)}`);
  return parts.join('; ');
}
