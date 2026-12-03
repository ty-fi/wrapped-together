// Covers as dither: every album can be drawn as a two-tone dithered tile in a
// Chamonix ink. Albums with artwork dither their cover; custom albums (no artwork)
// dither a seeded soft picture, so they look like a sibling of the real ones.
import { levels, paintPins, seededTone, toneOf, type Fit } from './dither';
import type { CoverSource } from './mosaic';

export const coverSeed = (a: { artist: string; title: string }) => `${a.artist.toLowerCase()}|${a.title.toLowerCase()}`;

import { inkFor } from './theme.svelte';
export { inkFor };
import { groundColor } from './theme.svelte';
/** Paper for dithered tiles: the current ground. */
export const paper = () => groundColor('loden-950');

/**
 * Draws a dithered tile into `canvas` (sized by the caller, in device pixels).
 * `cells` is how many dither cells span the width.
 */
export function drawDitherTile(
  canvas: HTMLCanvasElement,
  source: CoverSource | null,
  seed: string,
  opts: { cells: number; ink?: string; fit?: Fit; paper?: string | null },
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const cols = Math.max(4, Math.round(opts.cells));
  const rows = Math.max(4, Math.round((cols * canvas.height) / canvas.width));
  const pitch = canvas.width / cols;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (opts.paper === null) ctx.clearRect(0, 0, canvas.width, canvas.height);
  else {
    ctx.fillStyle = opts.paper ?? paper();
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  let tone: Float32Array;
  try {
    tone = source ? levels(toneOf(source, cols, rows, opts.fit)) : seededTone(seed, cols, rows);
  } catch {
    tone = seededTone(seed, cols, rows);
  }
  paintPins(ctx, tone, cols, rows, { pitch, pin: Math.max(1, pitch * 0.58), ink: opts.ink ?? inkFor(seed) });
}

/** A standalone dithered tile (graph nodes, posters). */
export function ditherTile(source: CoverSource | null, seed: string, sizePx: number, cells: number, ink?: string, fit?: Fit) {
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(sizePx);
  drawDitherTile(c, source, seed, { cells, ink, fit });
  return c;
}
