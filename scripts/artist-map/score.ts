// Step 4: score every pair of listed artists and replace artist_similarity.
//   score = min(1, 0.3·listening + 0.7·style + 0.2·labels + 0.2·credits)   (docs/ARTIST_MAP.md §6.3)
// Missing listening or style: the other carries the base. Kept: pairs scoring ≥ MIN, top 50 per artist.
import { norm } from '../../supabase/functions/_shared/names.ts';
import { log, primary, remove, selectAll, upsert } from './common.ts';
import type { Listed } from './listed.ts';

const MIN = 0.1, PER_ARTIST = 50;
type Vec = Map<string, number>;
type Sig = { artist_key: string; lb_neighbours: { name: string; score: number }[]; styles: Record<string, number>; labels: Record<string, number>; people: Record<string, number>; names: Record<string, string> };

const vec = (o: Record<string, number> | undefined): Vec | null => (o && Object.keys(o).length ? new Map(Object.entries(o)) : null);
function cos(a: Vec | null, b: Vec | null): number | null {
  if (!a || !b) return null;
  let d = 0, na = 0, nb = 0;
  for (const [t, x] of a) { na += x * x; const y = b.get(t); if (y) d += x * y; }
  for (const y of b.values()) nb += y * y;
  return na && nb ? d / Math.sqrt(na * nb) : null;
}

export async function score(listed: Map<string, Listed>, runId: number): Promise<number> {
  const sigs = new Map((await selectAll<Sig>('artist_signals?select=artist_key,lb_neighbours,styles,labels,people,names')).map((s) => [s.artist_key, s]));
  const keys = [...listed.keys()].filter((k) => sigs.has(k)).sort();
  const byName = new Map(keys.map((k) => [norm(primary(listed.get(k)!.name)), k]));
  // Listening: rank of b in a's ListenBrainz list (and vice versa); one-way links count half.
  const rank = new Map<string, Map<string, number>>();
  for (const k of keys) {
    const m = new Map<string, number>();
    sigs.get(k)!.lb_neighbours.forEach((n, i) => { const other = byName.get(norm(n.name)); if (other && other !== k && !m.has(other)) m.set(other, 1 - i / 100); });
    rank.set(k, m);
  }
  const hasLb = (k: string) => sigs.get(k)!.lb_neighbours.length > 0;
  const listening = (a: string, b: string) => {
    if (!hasLb(a) && !hasLb(b)) return null;
    const x = rank.get(a)!.get(b) ?? 0, y = rank.get(b)!.get(a) ?? 0;
    return x && y ? (x + y) / 2 : Math.max(x, y) / 2;
  };
  const S = new Map(keys.map((k) => [k, vec(sigs.get(k)!.styles)]));
  const L = new Map(keys.map((k) => [k, vec(sigs.get(k)!.labels)]));
  const P = new Map(keys.map((k) => [k, vec(sigs.get(k)!.people)]));

  type Pair = { a: string; b: string; score: number; listening: number | null; style: number | null; labels: number | null; credits: number | null; why: object | null; hops: number | null; run_id: number };
  const all: Pair[] = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = keys[i]!, b = keys[j]!;
    const l = listening(a, b), s = cos(S.get(a)!, S.get(b)!), lab = cos(L.get(a)!, L.get(b)!), cr = cos(P.get(a)!, P.get(b)!);
    const base = l != null && s != null ? 0.3 * l + 0.7 * s : l ?? s ?? 0;
    const sc = Math.min(1, base + 0.2 * (lab ?? 0) + 0.2 * (cr ?? 0));
    if (sc < MIN) continue;
    const r3 = (x: number | null) => (x == null ? null : Math.round(x * 1000) / 1000);
    all.push({ a, b, score: r3(sc)!, listening: r3(l), style: r3(s), labels: r3(lab), credits: r3(cr), why: why(a, b), hops: null, run_id: runId });
  }
  // Top PER_ARTIST per artist.
  const keep = new Set<Pair>();
  const byArtist = new Map<string, Pair[]>();
  for (const p of all) for (const k of [p.a, p.b]) (byArtist.get(k) ?? byArtist.set(k, []).get(k)!).push(p);
  for (const ps of byArtist.values()) ps.sort((x, y) => y.score - x.score).slice(0, PER_ARTIST).forEach((p) => keep.add(p));

  // Steps apart: one step = a strong pair, a shared label or a shared person. Every step is two graph
  // edges (artist → link node → artist), so the step count is half the graph distance.
  const G = new Map<string, Set<string>>();
  const link = (x: string, y: string) => { (G.get(x) ?? G.set(x, new Set()).get(x)!).add(y); (G.get(y) ?? G.set(y, new Set()).get(y)!).add(x); };
  for (const p of keep) if (p.score >= 0.3) { link('a:' + p.a, `x:${p.a}|${p.b}`); link(`x:${p.a}|${p.b}`, 'a:' + p.b); }
  for (const k of keys) { for (const l of Object.keys(sigs.get(k)!.labels)) link('a:' + k, 'l:' + l); for (const q of Object.keys(sigs.get(k)!.people)) link('a:' + k, 'p:' + q); }
  for (const k of keys) {
    const d = new Map([['a:' + k, 0]]); const q = ['a:' + k];
    // Breadth-first, up to 8 graph edges (4 steps).
    while (q.length) { const u = q.shift()!; const du = d.get(u)!; if (du >= 8) continue; for (const v of G.get(u) ?? []) if (!d.has(v)) { d.set(v, du + 1); q.push(v); } }
    for (const p of byArtist.get(k) ?? []) if (p.a === k && keep.has(p)) { const h = d.get('a:' + p.b); p.hops = h == null ? null : h / 2; }
  }

  function why(a: string, b: string): object | null {
    const A = sigs.get(a)!, B = sigs.get(b)!;
    const sharedL = Object.keys(A.labels).filter((l) => B.labels[l]).sort((x, y) => Math.min(B.labels[y]!, A.labels[y]!) - Math.min(B.labels[x]!, A.labels[x]!));
    const sharedP = Object.keys(A.people).filter((p) => B.people[p]).sort((x, y) => Math.min(B.people[y]!, A.people[y]!) - Math.min(B.people[x]!, A.people[x]!));
    const out: Record<string, unknown> = {};
    if (sharedL[0]) out.label = A.names['L' + sharedL[0]];
    if (sharedP[0]) { const [name, role] = (A.names['P' + sharedP[0]] ?? '|').split('|'); out.person = { name, role }; }
    const st = Object.keys(A.styles).filter((t) => B.styles[t] && t.startsWith('s:')).sort((x, y) => B.styles[y]! * A.styles[y]! - B.styles[x]! * A.styles[x]!).slice(0, 2).map((t) => t.slice(2));
    if (st.length) out.styles = st;
    if ((rank.get(a)!.get(b) ?? 0) || (rank.get(b)!.get(a) ?? 0)) out.listeners = true;
    return Object.keys(out).length ? out : null;
  }

  const rows = [...keep];
  await upsert('artist_similarity', rows, 'a,b', 1000);
  await remove('artist_similarity', `run_id=lt.${runId}`);
  log(`score: ${keys.length} artists, ${all.length} pairs ≥ ${MIN}, kept ${rows.length}`);
  return rows.length;
}
