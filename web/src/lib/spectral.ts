// Spectral start for the graph layout (ARCHITECTURE §9): places people by the shape
// of who-knows-whom before the force simulation runs, so groups start apart and the
// simulation only tidies up instead of getting stuck in a ring around a busy member.
//
// Positions are the 2nd and 3rd eigenvectors of the normalized adjacency matrix
// (the smoothest ways to spread people out so that tied people stay close),
// found by orthogonal iteration. Deterministic: the same ties give the same start.

export type Tie = { a: string; b: string; w: number };

/** Starting positions in -scale..scale on each axis, keyed by id. */
export function spectralLayout(ids: string[], ties: Tie[], scale: number): Map<string, { x: number; y: number }> {
  const n = ids.length;
  const out = new Map<string, { x: number; y: number }>();
  if (n === 0) return out;
  if (n < 3) {
    ids.forEach((id, i) => out.set(id, { x: (i - (n - 1) / 2) * scale, y: 0 }));
    return out;
  }
  const ix = new Map(ids.map((id, i) => [id, i]));
  const nbrs: { j: number; w: number }[][] = ids.map(() => []);
  const deg = new Float64Array(n).fill(1e-3); // members with no ties still get a (tiny) degree
  for (const { a, b, w } of ties) {
    const i = ix.get(a), j = ix.get(b);
    if (i == null || j == null || i === j || !(w > 0)) continue;
    nbrs[i]!.push({ j, w });
    nbrs[j]!.push({ j: i, w });
    deg[i]! += w;
    deg[j]! += w;
  }
  const dh = Array.from(deg, (d) => 1 / Math.sqrt(d));
  // M = (I + D^-½ W D^-½) / 2 has eigenvalues in [0, 1]; its top eigenvector is √deg.
  const mul = (v: Float64Array) => {
    const o = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = v[i]!;
      for (const { j, w } of nbrs[i]!) s += dh[i]! * w * dh[j]! * v[j]!;
      o[i]! = s / 2;
    }
    return o;
  };
  const dot = (a: Float64Array, b: Float64Array) => a.reduce((s, x, i) => s + x * b[i]!, 0);
  const normalize = (v: Float64Array) => {
    const len = Math.sqrt(dot(v, v)) || 1;
    for (let i = 0; i < n; i++) v[i]! /= len;
  };
  const top = Float64Array.from(deg, Math.sqrt);
  normalize(top);
  let seed = 7; // fixed seed: the same ties always give the same start
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5;
  let V = [Float64Array.from({ length: n }, rnd), Float64Array.from({ length: n }, rnd)];
  for (let it = 0; it < 300; it++) {
    V = V.map(mul);
    for (let k = 0; k < V.length; k++) {
      for (const u of [top, ...V.slice(0, k)]) {
        const c = dot(V[k]!, u);
        for (let i = 0; i < n; i++) V[k]![i]! -= c * u[i]!;
      }
      normalize(V[k]!);
    }
  }
  const P = V.map((v) => {
    const p = v.map((x, i) => x * dh[i]!);
    const max = Math.max(...p.map(Math.abs)) || 1;
    return p.map((x) => (x / max) * scale);
  });
  const px = P[0]!, py = P[1]!;
  ids.forEach((id, i) => out.set(id, { x: px[i]!, y: py[i]! }));
  return out;
}
