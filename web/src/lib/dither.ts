// Two-tone pin-matrix background, after the triangle-shows.net poster ripple:
// a picture becomes tone, tone is contrast-stretched around mid-grey, and an 8×8
// ordered (Bayer) dither decides which cells of a fine grid get a square pin.
// Ordered rather than error-diffused: a fixed matrix gives the even mechanical
// texture of a printed screen.
import type { CoverSource } from './mosaic';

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

export type DitherOptions = {
  pitch?: number; // cell size in CSS px
  pin?: number; // inked square inside a cell
  gain?: number; // contrast stretch around mid-grey before dithering
  ink: string;
  alpha?: number;
};

/** Tone grid (0..1, bright = inked) from a picture, cover-fit to the field. */
function toneFromSource(src: CoverSource, cols: number, rows: number): Float32Array {
  const c = document.createElement('canvas');
  c.width = cols;
  c.height = rows;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const sw = src instanceof HTMLImageElement ? src.naturalWidth : src.width;
  const sh = src instanceof HTMLImageElement ? src.naturalHeight : src.height;
  // Oversized crop, as in the rest of the design: fill the field, then some.
  const scale = Math.max(cols / sw, rows / sh) * 1.15;
  const dw = sw * scale, dh = sh * scale;
  ctx.imageSmoothingEnabled = sw > cols;
  ctx.drawImage(src, (cols - dw) / 2, (rows - dh) / 2, dw, dh);
  const { data } = ctx.getImageData(0, 0, cols, rows);
  const out = new Float32Array(cols * rows);
  for (let i = 0; i < out.length; i++) {
    out[i] = (0.2126 * data[i * 4]! + 0.7152 * data[i * 4 + 1]! + 0.0722 * data[i * 4 + 2]!) / 255;
  }
  return out;
}

/** Fallback when a page has no cover: a record's grooves, seen close up from one corner. */
function toneFromGrooves(cols: number, rows: number): Float32Array {
  const out = new Float32Array(cols * rows);
  const cx = cols * 1.05, cy = rows * 1.1; // centre just off the bottom-right
  const groove = 7; // cells between grooves
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const r = Math.hypot(x - cx, y - cy);
      const angle = Math.atan2(y - cy, x - cx);
      const sheen = 0.5 + 0.5 * Math.cos(angle * 2 + 0.6); // light catching the vinyl
      const wave = 0.5 + 0.5 * Math.sin((r / groove) * Math.PI * 2);
      out[y * cols + x] = 0.2 + 0.55 * wave * sheen;
    }
  }
  return out;
}

export function drawDither(canvas: HTMLCanvasElement, src: CoverSource | null, opts: DitherOptions) {
  const { pitch = 4, pin = 2, gain = 2.2, ink, alpha = 0.32 } = opts;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const cols = Math.ceil(w / pitch), rows = Math.ceil(h / pitch);
  let tone: Float32Array;
  try {
    tone = src ? toneFromSource(src, cols, rows) : toneFromGrooves(cols, rows);
  } catch {
    tone = toneFromGrooves(cols, rows); // e.g. a tainted canvas; never leave the page bare
  }
  ctx.fillStyle = ink;
  ctx.globalAlpha = alpha;
  const off = (pitch - pin) / 2;
  for (let y = 0; y < rows; y++) {
    const brow = BAYER_8[y & 7]!;
    for (let x = 0; x < cols; x++) {
      const t = Math.min(1, Math.max(0, 0.5 + (tone[y * cols + x]! - 0.5) * gain));
      if (t * 64 > brow[x & 7]!) ctx.fillRect(x * pitch + off, y * pitch + off, pin, pin);
    }
  }
  ctx.globalAlpha = 1;
}
