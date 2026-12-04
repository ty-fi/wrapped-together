// Poster renderer (DESIGN.md §8). Canvas 2D; covers come from mzstatic with CORS,
// so the canvas stays exportable.
import QRCode from 'qrcode';
import { artworkAt } from '../../../supabase/functions/_shared/itunes';
import { oklchToHex, type Lch } from './colors';
import { hotQuadrant, loadImage, type CoverSource } from './mosaic';
import { coverSeed, ditherTile, drawDitherTile, inkFor } from './customCover';
import { groundColor } from './theme.svelte';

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

// Ground and text follow the site's current ground (olive, palette or ink).
const C = {
  get ground() { return groundColor('loden-950'); },
  get band() { return groundColor('loden-900'); },
  get sage200() { return groundColor('sage-200'); },
  get sage400() { return groundColor('sage-400'); },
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

async function qr(url: string, size: number): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  await QRCode.toCanvas(c, url, { width: size, margin: 2, color: { dark: C.ground, light: C.sage200 }, errorCorrectionLevel: 'M' });
  return c;
}

/** "Top styles" as a strip of tags across the top of the dithered field (below Instagram's bar on stories). */
function drawStyles(ctx: CanvasRenderingContext2D, styles: string[], x: number, maxW: number, story: boolean) {
  if (!styles.length) return;
  const size = story ? 26 : 22;
  const padX = 16, h = size + 20, gap = 10;
  ctx.font = `600 ${size}px ${TEXT}`;
  const tags = ['Top styles', ...styles];
  let cx = x;
  const y = story ? 230 : 44;
  tags.forEach((t, i) => {
    const label = fit(ctx, t, maxW - (cx - x) - 2 * padX);
    const w = ctx.measureText(label).width + 2 * padX;
    if (cx + w > x + maxW) return;
    ctx.fillStyle = i === 0 ? C.saddle : C.ground;
    ctx.beginPath();
    ctx.roundRect(cx, y, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = i === 0 ? C.ground : C.sage200;
    ctx.fillText(label, cx + padX, y + h / 2 + size * 0.36);
    cx += w + gap;
  });
}

export async function renderPoster(format: PosterFormat, handle: string, year: number, albums: PosterAlbum[], url: string, styles: string[] = []) {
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
  const ink = inkFor(handle);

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
  // Story: Instagram's UI covers roughly the top 200px and bottom 250px.
  const M = 48; // side margin
  const fieldH = story ? 820 : 520;
  const bandH = story ? 190 : 160;
  const listTop = fieldH + bandH + (story ? 36 : 24);
  const footH = story ? 210 : 190;
  const footTop = (story ? H - 250 : H) - footH;

  // 1. #1 as a dithered field across the top
  paintDitherField(ctx, albums[0]!.artwork_base ? one : null, coverSeed(albums[0]!), ink, 0, 0, W, fieldH, { zoom: 1.15, ...focus });
  drawStyles(ctx, styles, M, W - 2 * M, story);

  // 2. #1 band
  ctx.fillStyle = C.ground;
  ctx.fillRect(0, fieldH, W, H - fieldH);
  ctx.fillStyle = C.saddle;
  ctx.font = `400 ${story ? 280 : 250}px ${DISPLAY}`;
  ctx.fillText('1', M - 8, fieldH + bandH - 26);
  ctx.fillStyle = C.sage200;
  ctx.font = `400 ${story ? 58 : 52}px ${DISPLAY}`;
  const titleLines = wrap(ctx, albums[0]!.title, W - 220 - M, 2);
  const lh = story ? 62 : 56;
  const ty = fieldH + (titleLines.length === 1 ? 80 : 62);
  titleLines.forEach((l, i) => ctx.fillText(l, 200, ty + i * lh));
  ctx.fillStyle = C.sage400;
  ctx.font = `500 ${story ? 30 : 28}px ${TEXT}`;
  ctx.fillText(fit(ctx, albums[0]!.artist, W - 220 - M), 200, ty + titleLines.length * lh - 8);

  // 3. Ranks 2–10 in two columns, reading down the left column first
  const rows = albums.slice(1, 10);
  const perCol = Math.ceil(rows.length / 2);
  const gap = 40;
  const colW = (W - 2 * M - gap) / 2;
  const rowH = Math.min(story ? 92 : 84, (footTop - 24 - listTop) / Math.max(perCol, 1));
  const cover = Math.round(rowH - 16);
  const numW = 54;
  rows.forEach((a, i) => {
    const col = i < perCol ? 0 : 1;
    const x = M + col * (colW + gap);
    const y = listTop + (i % perCol) * rowH;
    ctx.fillStyle = C.sage400;
    ctx.font = `400 ${Math.round(cover * 0.72)}px ${DISPLAY}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(i + 2), x + numW - 8, y + cover - 6);
    ctx.textAlign = 'left';
    ctx.imageSmoothingEnabled = covers[i + 1] instanceof HTMLImageElement;
    ctx.drawImage(covers[i + 1]!, x + numW + 6, y, cover, cover);
    ctx.imageSmoothingEnabled = true;
    const tx = x + numW + 6 + cover + 16;
    const tw = x + colW - tx;
    ctx.fillStyle = C.sage200;
    ctx.font = `700 ${story ? 25 : 23}px ${TEXT}`;
    ctx.fillText(fit(ctx, a.title, tw), tx, y + cover / 2 - 2);
    ctx.fillStyle = C.sage400;
    ctx.font = `500 ${story ? 21 : 19}px ${TEXT}`;
    ctx.fillText(fit(ctx, a.artist, tw), tx, y + cover / 2 + 24);
  });

  // 4. Footer: QR and what it does
  ctx.fillStyle = C.band;
  ctx.fillRect(0, footTop, W, footH);
  const qrSize = footH - 48;
  const qy = footTop + 24;
  ctx.drawImage(await qr(url, qrSize), M, qy, qrSize, qrSize);
  const fx = M + qrSize + 32;
  const fw = W - fx - M;
  ctx.fillStyle = C.sage200;
  ctx.font = `400 ${story ? 44 : 40}px ${DISPLAY}`;
  ctx.fillText(fit(ctx, `@${handle}`, fw), fx, qy + 38);
  ctx.fillStyle = C.sage400;
  ctx.font = `500 ${story ? 22 : 20}px ${TEXT}`;
  ctx.fillText(`My ${year}, wrapped together with friends.`, fx, qy + 74);
  ctx.fillStyle = C.sage200;
  ctx.font = `700 ${story ? 22 : 20}px ${TEXT}`;
  const lines = wrap(ctx, 'Scan to make your own list: this opens my invite to Wrapped Together.', fw, 2);
  lines.forEach((l, i) => ctx.fillText(l, fx, qy + 112 + i * (story ? 30 : 28)));

  return canvas;
}

// ---------------------------------------------------------------------------
// Several lists on one poster (albums, songs, artists: whichever were checked)
// ---------------------------------------------------------------------------

export type PosterSection = { kind: 'albums' | 'songs' | 'artists'; entries: PosterAlbum[] };
const SECTION_TITLE = { albums: 'Top albums', songs: 'Top songs', artists: 'Top artists' } as const;

/** One section: the current layout. Several: the combined layout below. */
export async function renderPosterFor(format: PosterFormat, handle: string, year: number, sections: PosterSection[], url: string, styles: string[] = []) {
  const usable = sections.filter((s) => s.entries.length > 0);
  if (usable.length <= 1 || format === 'card') return renderPoster(format, handle, year, (usable[0] ?? sections[0]!).entries, url, format === 'card' ? [] : styles);
  return renderCombined(format, handle, year, usable, url, styles);
}

async function renderCombined(format: PosterFormat, handle: string, year: number, sections: PosterSection[], url: string, styles: string[] = []) {
  const [W, H] = SIZES[format];
  const story = format === 'story';
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  await fontsReady();
  const ink = inkFor(handle);
  const M = 48;

  // Covers for every entry shown (photos; dither tiles for hand-added or art-less entries).
  const load = (a: PosterAlbum, size: number): Promise<CoverSource> =>
    a.artwork_base ? loadImage(artworkAt(a.artwork_base, size)).catch(() => ditherTile(null, coverSeed(a), 120, 24)) : Promise.resolve(ditherTile(null, coverSeed(a), 120, 24));
  const lead = sections[0]!.entries[0]!;
  const leadCover = await load(lead, 1200);

  ctx.fillStyle = C.ground;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  // 1. The headline #1 as a dithered field, then a title band.
  const fieldH = story ? 640 : 360;
  paintDitherField(ctx, lead.artwork_base ? leadCover : null, coverSeed(lead), ink, 0, 0, W, fieldH, { zoom: 1.15, ...hotQuadrant(leadCover) });
  drawStyles(ctx, styles, M, W - 2 * M, story);
  ctx.fillStyle = C.sage200;
  ctx.font = `400 ${story ? 76 : 64}px ${DISPLAY}`;
  ctx.fillText(fit(ctx, `@${handle}`, W - 2 * M), M, fieldH + (story ? 100 : 84));
  ctx.fillStyle = C.sage400;
  ctx.font = `500 ${story ? 30 : 26}px ${TEXT}`;
  ctx.fillText(`My ${year}, wrapped`, M, fieldH + (story ? 146 : 124));

  // 2. One column per list.
  const footH = story ? 210 : 190;
  const footTop = (story ? H - 250 : H) - footH;
  const top = fieldH + (story ? 200 : 168);
  const gap = 32;
  const colW = (W - 2 * M - gap * (sections.length - 1)) / sections.length;
  const head = story ? 52 : 46;
  const rowH = story ? 84 : 74;
  const cover = rowH - 18;
  const rows = Math.max(1, Math.floor((footTop - 24 - top - head) / rowH));
  for (const [ci, sec] of sections.entries()) {
    const x = M + ci * (colW + gap);
    ctx.fillStyle = C.saddle;
    ctx.font = `400 ${story ? 36 : 32}px ${DISPLAY}`;
    ctx.fillText(SECTION_TITLE[sec.kind], x, top + head - 18);
    const shown = sec.entries.slice(0, Math.min(10, rows));
    const covers = await Promise.all(shown.map((a) => load(a, 300)));
    shown.forEach((a, i) => {
      const y = top + head + i * rowH;
      ctx.fillStyle = C.sage400;
      ctx.font = `400 ${Math.round(cover * 0.62)}px ${DISPLAY}`;
      ctx.textAlign = 'right';
      ctx.fillText(String(i + 1), x + 34, y + cover - 8);
      ctx.textAlign = 'left';
      ctx.imageSmoothingEnabled = covers[i] instanceof HTMLImageElement;
      ctx.drawImage(covers[i]!, x + 42, y, cover, cover);
      ctx.imageSmoothingEnabled = true;
      const tx = x + 42 + cover + 12;
      const tw = x + colW - tx;
      ctx.fillStyle = C.sage200;
      ctx.font = `700 ${story ? 22 : 19}px ${TEXT}`;
      ctx.fillText(fit(ctx, a.title, tw), tx, y + cover / 2 - (a.artist ? 2 : -6));
      if (a.artist) {
        ctx.fillStyle = C.sage400;
        ctx.font = `500 ${story ? 18 : 16}px ${TEXT}`;
        ctx.fillText(fit(ctx, a.artist, tw), tx, y + cover / 2 + 20);
      }
    });
  }

  // 3. Footer: QR and what it does (same as the single-list poster).
  ctx.fillStyle = C.band;
  ctx.fillRect(0, footTop, W, footH);
  const qrSize = footH - 48;
  const qy = footTop + 24;
  ctx.drawImage(await qr(url, qrSize), M, qy, qrSize, qrSize);
  const fx = M + qrSize + 32;
  const fw = W - fx - M;
  ctx.fillStyle = C.sage200;
  ctx.font = `400 ${story ? 44 : 40}px ${DISPLAY}`;
  ctx.fillText(fit(ctx, `@${handle}`, fw), fx, qy + 38);
  ctx.fillStyle = C.sage400;
  ctx.font = `500 ${story ? 22 : 20}px ${TEXT}`;
  ctx.fillText(`My ${year}, wrapped together with friends.`, fx, qy + 74);
  ctx.fillStyle = C.sage200;
  ctx.font = `700 ${story ? 22 : 20}px ${TEXT}`;
  wrap(ctx, 'Scan to make your own list: this opens my invite to Wrapped Together.', fw, 2).forEach((l, i) =>
    ctx.fillText(l, fx, qy + 112 + i * (story ? 30 : 28)),
  );
  return canvas;
}

export function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export failed'))), 'image/png'));
}
