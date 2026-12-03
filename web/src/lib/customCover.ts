// Covers for custom albums (no artwork): an 8×8 mirrored pixel pattern in two
// Chamonix colours, chosen from the album's artist and title so the same album
// always gets the same cover. It's already a mosaic, so it sits naturally beside
// real covers rendered as mosaics.
import { CHAMONIX_LIST, hash } from './palette';

const GRID = 8;
const cache = new Map<string, HTMLCanvasElement>();

export function customCover(seed: string): HTMLCanvasElement {
  const hit = cache.get(seed);
  if (hit) return hit;
  let h = hash(seed);
  const next = () => ((h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0), h);
  const bg = CHAMONIX_LIST[next() % CHAMONIX_LIST.length]!;
  let fg = CHAMONIX_LIST[next() % CHAMONIX_LIST.length]!;
  if (fg === bg) fg = CHAMONIX_LIST[(CHAMONIX_LIST.indexOf(bg) + 3) % CHAMONIX_LIST.length]!;
  const c = document.createElement('canvas');
  c.width = c.height = GRID;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, GRID, GRID);
  ctx.fillStyle = fg;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID / 2; x++) {
      if (next() % 100 < 45) {
        ctx.fillRect(x, y, 1, 1);
        ctx.fillRect(GRID - 1 - x, y, 1, 1);
      }
    }
  }
  cache.set(seed, c);
  return c;
}

export const coverSeed = (a: { artist: string; title: string }) => `${a.artist.toLowerCase()}|${a.title.toLowerCase()}`;
