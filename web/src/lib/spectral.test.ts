import { describe, expect, it } from 'vitest';
import { spectralLayout, type Tie } from './spectral';

// Two groups of four, everyone in a group tied to each other, plus a hub tied to all
// eight (like the root, who invited the first members) and one bridge between groups.
const A = ['a1', 'a2', 'a3', 'a4'], B = ['b1', 'b2', 'b3', 'b4'];
const clique = (g: string[]): Tie[] => g.flatMap((x, i) => g.slice(i + 1).map((y) => ({ a: x, b: y, w: 1 })));
const ties: Tie[] = [...clique(A), ...clique(B), ...[...A, ...B].map((x) => ({ a: 'hub', b: x, w: 1 })), { a: 'a1', b: 'b1', w: 1 }];
const ids = ['hub', ...A, ...B];

describe('spectralLayout', () => {
  const pos = spectralLayout(ids, ties, 100);
  const d = (x: string, y: string) => Math.hypot(pos.get(x)!.x - pos.get(y)!.x, pos.get(x)!.y - pos.get(y)!.y);
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

  it('places every member within the scale', () => {
    expect(pos.size).toBe(ids.length);
    for (const p of pos.values()) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(100 + 1e-9);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(100 + 1e-9);
    }
  });

  it('starts the two groups apart despite the hub', () => {
    const within = mean([...A.flatMap((x) => A.map((y) => d(x, y))), ...B.flatMap((x) => B.map((y) => d(x, y)))]);
    const between = mean(A.flatMap((x) => B.map((y) => d(x, y))));
    expect(between).toBeGreaterThan(2 * within);
  });

  it('is deterministic', () => {
    expect(spectralLayout(ids, ties, 100)).toEqual(pos);
  });

  it('handles tiny and tie-less groups', () => {
    expect(spectralLayout([], [], 100).size).toBe(0);
    expect(spectralLayout(['x'], [], 100).get('x')).toEqual({ x: 0, y: 0 });
    const lonely = spectralLayout(['x', 'y', 'z'], [], 100);
    for (const p of lonely.values()) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  });
});
