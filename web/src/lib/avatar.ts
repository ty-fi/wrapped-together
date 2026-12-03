// A member's avatar: a 6×6 grid of blocks, seeded by their handle so it never
// changes, mirrored left to right so it reads as an emblem rather than noise.
// Cells hold an index: 0 is the ground, 1–3 are the member's three palette colours.
import { hash } from './palette';

export const AVATAR_SIZE = 6;

export type AvatarPattern = { cells: number[]; colors: [number, number, number] };

/** Deterministic pattern for a handle. `paletteSize` is how many colours the active palette has. */
export function avatarPattern(handle: string, paletteSize: number): AvatarPattern {
  let h = hash(`avatar:${handle.toLowerCase()}`) || 1;
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0), h / 0x100000000);
  // Three distinct palette colours (or repeats, for palettes smaller than three).
  const pool = Array.from({ length: paletteSize }, (_, i) => i);
  const colors = [0, 1, 2].map(() => (pool.length > 1 ? pool.splice(Math.floor(rnd() * pool.length), 1)[0]! : pool[0]!)) as [number, number, number];
  const half = AVATAR_SIZE / 2;
  const cells: number[] = [];
  for (let y = 0; y < AVATAR_SIZE; y++) {
    const row: number[] = [];
    for (let x = 0; x < half; x++) {
      const r = rnd();
      // About a third ground, then the main colour most, the third colour least.
      row.push(r < 0.32 ? 0 : r < 0.68 ? 1 : r < 0.9 ? 2 : 3);
    }
    cells.push(...row, ...row.slice().reverse());
  }
  return { cells, colors };
}

/** The avatar as a tiny canvas (one pixel per block), for drawing on other canvases. */
export function avatarCanvas(handle: string, colors: string[], ground: string): HTMLCanvasElement {
  const { cells, colors: pick } = avatarPattern(handle, colors.length);
  const c = document.createElement('canvas');
  c.width = c.height = AVATAR_SIZE;
  const ctx = c.getContext('2d')!;
  cells.forEach((v, i) => {
    ctx.fillStyle = v === 0 ? ground : colors[pick[v - 1]!]!;
    ctx.fillRect(i % AVATAR_SIZE, Math.floor(i / AVATAR_SIZE), 1, 1);
  });
  return c;
}
