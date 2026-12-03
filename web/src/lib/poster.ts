// Poster renderer (DESIGN.md §8). Canvas 2D; covers come from mzstatic with CORS,
// so the canvas stays exportable.
import QRCode from 'qrcode';
import { artworkAt } from '../../../supabase/functions/_shared/itunes';
import { dye, oklchToHex, type Lch } from './colors';
import { hotQuadrant, loadImage, type CoverSource } from './mosaic';
import { coverSeed, ditherTile, drawDitherTile, inkFor } from './customCover';
import { CHAMONIX_LIST, hash } from './palette';

/** The #1 as a large dithered field, in the member's Chamonix ink. */
function paintDitherField(ctx: CanvasRenderingContext2D, src: CoverSource | null, seed: string, ink: string, x: number, y: number, w: number, h: number, fit: { zoom: number; fx: number; fy: number }) {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  drawDitherTile(c, src, seed, { cells: w / 7, ink, fit });
  ctx.drawImage(c, x, y);
}

export type PosterFormat = 'portrait' | 'story' | 'card';
export type PosterAlbum = { title: string; artist: string; artwork_base: string | null; colors?: Lch[] | null };

export const SIZES: Record<PosterFormat, [number, number]> = {
  portrait: [1080, 1350],
  story: [1080, 1920],
  card: [1200, 630],
};

const C = {
  ground: oklchToHex({ l: 0.25, c: 0.03, h: 118 }),
  band: oklchToHex({ l: 0.29, c: 0.034, h: 117 }),
  sage200: oklchToHex({ l: 0.88, c: 0.03, h: 112 }),
  sage400: oklchToHex({ l: 0.74, c: 0.04, h: 114 }),
  saddle: oklchToHex({ l: 0.7, c: 0.11, h: 62 }),
};
const DISPLAY = 'Redaction';
const TEXT = '"Schibsted Grotesk"';

async function fontsReady() {
  await Promise.all([
    document.fonts.load(`400 64px ${DISPLAY}`),
    document.fonts.load(`500 28px ${TEXT}`),
    document.fonts.load(`700 28px ${TEXT}`),
  ]);
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid).trimEnd() + '…').width <= max) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + '…';
}

/** Wraps into at most `lines` lines, ellipsising the last. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, lines: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i]!;
    if (ctx.measureText(next).width <= max || !cur) {
      cur = next;
      continue;
    }
    out.push(cur);
    cur = words[i]!;
    if (out.length === lines - 1) {
      cur = words.slice(i).join(' ');
      break;
    }
  }
  out.push(fit(ctx, cur, max));
  return out.slice(0, lines);
}

function gradient(ctx: CanvasRenderingContext2D, albums: PosterAlbum[], x: number, y: number, w: number, h: number) {
  const cols = albums.slice(0, 3).map((a) => a.colors?.[0]).filter((c): c is Lch => !!c).map(dye).map(oklchToHex);
  if (cols.length === 0) cols.push(oklchToHex({ l: 0.47, c: 0.052, h: 114 }));
  if (cols.length === 1) cols.push(C.ground);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  cols.forEach((c, i) => g.addColorStop(i / (cols.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}

async function qr(url: string, size: number): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  await QRCode.toCanvas(c, url, { width: size, margin: 2, color: { dark: C.ground, light: C.sage200 }, errorCorrectionLevel: 'M' });
  return c;
}

export async function renderPoster(format: PosterFormat, handle: string, year: number, albums: PosterAlbum[], url: string) {
  const [W, H] = SIZES[format];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  await fontsReady();
  const covers: CoverSource[] = await Promise.all(
    albums.map((a, i) => (a.artwork_base ? loadImage(artworkAt(a.artwork_base, i === 0 ? 1200 : 300)) : ditherTile(null, coverSeed(a), 120, 24))),
  );
  const one = covers[0]!;
  const focus = hotQuadrant(one);
  const ink = CHAMONIX_LIST.filter((c) => c !== '#196689')[hash(handle) % 5] ?? inkFor(handle);

  ctx.fillStyle = C.ground;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  if (format === 'card') {
    paintDitherField(ctx, albums[0]!.artwork_base ? one : null, coverSeed(albums[0]!), ink, 0, 0, 630, H, { zoom: 1.2, ...focus });
    ctx.fillStyle = C.ground;
    ctx.fillRect(630, 0, 570, H);
    ctx.fillStyle = C.sage200;
    ctx.font = `400 60px ${DISPLAY}`;
    ctx.fillText(fit(ctx, `@${handle}`, 500), 670, 110);
    ctx.fillStyle = C.sage400;
    ctx.font = `500 26px ${TEXT}`;
    ctx.fillText(`${year}, wrapped`, 670, 152);
    albums.slice(0, 4).forEach((a, i) => {
      const y = 250 + i * 88;
      ctx.fillStyle = i === 0 ? C.saddle : C.sage400;
      ctx.font = `400 56px ${DISPLAY}`;
      ctx.fillText(String(i + 1), 670, y + 16);
      ctx.fillStyle = C.sage200;
      ctx.font = `700 28px ${TEXT}`;
      ctx.fillText(fit(ctx, a.title, 440), 730, y);
      ctx.fillStyle = C.sage400;
      ctx.font = `500 22px ${TEXT}`;
      ctx.fillText(fit(ctx, a.artist, 440), 730, y + 30);
    });
    return canvas;
  }

  const story = format === 'story';
  const mosaicH = story ? 860 : 560;
  const bandH = story ? 200 : 160;
  const listTop = mosaicH + bandH;
  const listBottom = story ? H - 250 : H; // story UI covers the bottom 250px

  // 1. #1 as a dithered field across the top
  paintDitherField(ctx, albums[0]!.artwork_base ? one : null, coverSeed(albums[0]!), ink, 0, 0, W, mosaicH, { zoom: 1.15, ...focus });

  // 2. #1 band
  ctx.fillStyle = C.ground;
  ctx.fillRect(0, mosaicH, W, bandH);
  ctx.fillStyle = C.saddle;
  ctx.font = `400 ${story ? 300 : 260}px ${DISPLAY}`;
  ctx.fillText('1', 40, mosaicH + bandH - 30);
  ctx.fillStyle = C.sage200;
  ctx.font = `400 ${story ? 60 : 52}px ${DISPLAY}`;
  const titleLines = wrap(ctx, albums[0]!.title, W - 260, 2);
  const lh = story ? 64 : 56;
  const ty = mosaicH + (titleLines.length === 1 ? 82 : 64);
  titleLines.forEach((l, i) => ctx.fillText(l, 210, ty + i * lh));
  ctx.fillStyle = C.sage400;
  ctx.font = `500 ${story ? 32 : 28}px ${TEXT}`;
  ctx.fillText(fit(ctx, albums[0]!.artist, W - 260), 210, ty + titleLines.length * lh - (story ? 8 : 10));

  // 3. Dye field with a solid panel holding ranks 2–10
  gradient(ctx, albums, 0, listTop, W, H - listTop);
  const px = 40, py = listTop + 24, pw = W - 80, ph = listBottom - listTop - 48;
  ctx.fillStyle = C.ground;
  ctx.fillRect(px, py, pw, ph);

  const qrSize = story ? 220 : 170;
  const listW = pw - qrSize - 72;
  const rows = albums.slice(1, 10);
  const rowH = Math.min(story ? 68 : 60, (ph - 40) / rows.length);
  const cover = rowH - 14;
  rows.forEach((a, i) => {
    const y = py + 22 + i * rowH;
    ctx.fillStyle = C.sage400;
    ctx.font = `400 ${Math.round(rowH * 0.66)}px ${DISPLAY}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(i + 2), px + 70, y + cover - 4);
    ctx.textAlign = 'left';
    ctx.imageSmoothingEnabled = covers[i + 1] instanceof HTMLImageElement;
    ctx.drawImage(covers[i + 1]!, px + 86, y, cover, cover);
    ctx.imageSmoothingEnabled = true;
    const tx = px + 86 + cover + 18;
    ctx.fillStyle = C.sage200;
    ctx.font = `700 ${story ? 26 : 23}px ${TEXT}`;
    ctx.fillText(fit(ctx, a.title, listW - (tx - px)), tx, y + cover / 2 - 3);
    ctx.fillStyle = C.sage400;
    ctx.font = `500 ${story ? 21 : 19}px ${TEXT}`;
    ctx.fillText(fit(ctx, a.artist, listW - (tx - px)), tx, y + cover / 2 + (story ? 25 : 22));
  });

  // 4. Handle and QR
  const qx = px + pw - qrSize - 24, qy = py + ph - qrSize - 24;
  ctx.drawImage(await qr(url, qrSize), qx, qy, qrSize, qrSize);
  ctx.fillStyle = C.sage200;
  ctx.font = `400 ${story ? 44 : 38}px ${DISPLAY}`;
  ctx.fillText(fit(ctx, `@${handle}`, qrSize + 20), qx, qy - (story ? 58 : 50));
  ctx.fillStyle = C.sage400;
  ctx.font = `500 ${story ? 22 : 19}px ${TEXT}`;
  ctx.fillText(`${year}, wrapped`, qx, qy - 18);

  return canvas;
}

export function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export failed'))), 'image/png'));
}
