// Two-tone ordered dither, after the triangle-shows.net poster ripple: a picture
// becomes tone, tone is levelled and contrast-stretched, and an 8×8 Bayer matrix
// decides which cells of a fine grid get a square pin. Ordered rather than
// error-diffused: a fixed matrix gives the even mechanical texture of a printed
// screen. Used for the page background, album covers, graph nodes and posters.
import type { CoverSource } from './mosaic';
import { hash } from './palette';

const BAYER_8 = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

// Coverage is kept inside these bounds so no area turns into a solid, featureless
// grid of pins (bright covers did, before) or into nothing at all.
const MIN_COVER = 0.04;
const MAX_COVER = 0.8;

export type Fit = { zoom?: number; fx?: number; fy?: number };

/** Luminance (0..1) of `src`, cover-fit onto a cols×rows grid. */
export function toneOf(src: CoverSource, cols: number, rows: number, fit: Fit = {}): Float32Array {
  const c = document.createElement('canvas');
  c.width = cols;
  c.height = rows;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const sw = src instanceof HTMLImageElement ? src.naturalWidth : src.width;
  const sh = src instanceof HTMLImageElement ? src.naturalHeight : src.height;
  const scale = Math.max(cols / sw, rows / sh) * Math.max(1, fit.zoom ?? 1);
  const dw = sw * scale, dh = sh * scale;
  const fx = fit.fx ?? 0.5, fy = fit.fy ?? 0.5;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, Math.min(0, Math.max(cols - dw, cols / 2 - fx * dw)), Math.min(0, Math.max(rows - dh, rows / 2 - fy * dh)), dw, dh);
  const { data } = ctx.getImageData(0, 0, cols, rows);
  const out = new Float32Array(cols * rows);
  for (let i = 0; i < out.length; i++) {
    out[i] = (0.2126 * data[i * 4]! + 0.7152 * data[i * 4 + 1]! + 0.0722 * data[i * 4 + 2]!) / 255;
  }
  return out;
}

/** Auto-levels: stretch the 2nd–98th percentile of this image to 0..1. */
export function levels(tone: Float32Array): Float32Array {
  const sorted = Float32Array.from(tone).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)] ?? 0;
  const hi = sorted[Math.floor(sorted.length * 0.98)] ?? 1;
  const span = Math.max(0.08, hi - lo); // a nearly flat image stays nearly flat, not noise
  return tone.map((t) => Math.min(1, Math.max(0, (t - lo) / span)));
}

/** Share of cells to ink for a levelled tone: gentle S-curve, bounded so it never goes solid. */
export function coverage(t: number, gain = 1.5): number {
  const s = Math.min(1, Math.max(0, 0.5 + (t - 0.5) * gain));
  return MIN_COVER + (MAX_COVER - MIN_COVER) * s;
}

/** Ink pins for a tone grid. Bright tone = more ink (ink is the light colour on a dark ground). */
export function paintPins(
  ctx: CanvasRenderingContext2D,
  tone: Float32Array,
  cols: number,
  rows: number,
  opts: { pitch: number; pin: number; ink: string; alpha?: number; x?: number; y?: number; gain?: number; progress?: number },
) {
  const { pitch, pin, ink, alpha = 1, x = 0, y = 0, gain, progress = 1 } = opts;
  const off = (pitch - pin) / 2;
  ctx.save();
  ctx.fillStyle = ink;
  ctx.globalAlpha = alpha;
  for (let r = 0; r < rows; r++) {
    const brow = BAYER_8[r & 7]!;
    for (let c = 0; c < cols; c++) {
      // `progress` < 1 raises the threshold: pins arrive in Bayer order, the classic ordered-dither fade.
      if (coverage(tone[r * cols + c]!, gain) * progress * 64 > brow[c & 7]! + 0.5) {
        ctx.fillRect(x + c * pitch + off, y + r * pitch + off, pin, pin);
      }
    }
  }
  ctx.restore();
}

/** A record's grooves, seen close up from one corner: the fallback picture. */
export function grooves(cols: number, rows: number): Float32Array {
  const out = new Float32Array(cols * rows);
  const cx = cols * 1.05, cy = rows * 1.1;
  const groove = 7;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const r = Math.hypot(x - cx, y - cy);
      const sheen = 0.5 + 0.5 * Math.cos(Math.atan2(y - cy, x - cx) * 2 + 0.6);
      out[y * cols + x] = 0.15 + 0.7 * (0.5 + 0.5 * Math.sin((r / groove) * Math.PI * 2)) * sheen;
    }
  }
  return out;
}

/** A seeded soft picture for custom albums (no artwork): two light sources on a dark ground. */
export function seededTone(seed: string, cols: number, rows: number): Float32Array {
  let h = hash(seed);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0), h / 0xffffffff);
  const lights = Array.from({ length: 2 }, () => ({ x: rnd() * cols, y: rnd() * rows, r: (0.35 + rnd() * 0.45) * cols }));
  const rings = 3 + Math.floor(rnd() * 5);
  const out = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let t = 0;
      for (const l of lights) t += Math.max(0, 1 - Math.hypot(x - l.x, y - l.y) / l.r);
      const d = Math.hypot(x - lights[0]!.x, y - lights[0]!.y) / cols;
      out[y * cols + x] = Math.min(1, t * (0.75 + 0.25 * Math.cos(d * rings * Math.PI * 2)));
    }
  }
  return out;
}

/** Full-viewport background field: prepare once per picture/size, then paint at any progress. */
export type Field = { cols: number; rows: number; tone: Float32Array; w: number; h: number };
const FIELD_PITCH = 4;
const FIELD_PIN = 2;

export function prepareField(canvas: HTMLCanvasElement, src: CoverSource | null, seed?: string): Field | null {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return null;
  const cols = Math.ceil(w / FIELD_PITCH), rows = Math.ceil(h / FIELD_PITCH);
  let tone: Float32Array;
  try {
    tone = src ? levels(toneOf(src, cols, rows, { zoom: 1.15 })) : seed ? seededTone(seed, cols, rows) : grooves(cols, rows);
  } catch {
    tone = grooves(cols, rows); // e.g. a tainted canvas: never leave the page bare
  }
  return { cols, rows, tone, w, h };
}

export function paintField(canvas: HTMLCanvasElement, f: Field, ink: string, progress = 1, alpha = 0.3) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(f.w * dpr), H = Math.round(f.h * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, f.w, f.h);
  paintPins(ctx, f.tone, f.cols, f.rows, { pitch: FIELD_PITCH, pin: FIELD_PIN, ink, alpha, progress });
}
