// Cover image loading and small helpers shared by the dither renderers.

const cache = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  let p = cache.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous'; // mzstatic sends ACAO: *, so canvases stay exportable
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => {
        cache.delete(src);
        reject(new Error(`image failed: ${src}`));
      };
      img.src = src;
    });
    cache.set(src, p);
  }
  return p;
}

export type Crop = { zoom: number; fx: number; fy: number }; // fx/fy: focus 0..1

/** A real cover (image) or a generated custom-album cover (small canvas). */
export type CoverSource = HTMLImageElement | HTMLCanvasElement;
const dims = (src: CoverSource): [number, number] =>
  src instanceof HTMLImageElement ? [src.naturalWidth, src.naturalHeight] : [src.width, src.height];

export function sourceRect(w: number, h: number, crop?: Crop) {
  const zoom = Math.max(1, crop?.zoom ?? 1);
  const sw = w / zoom;
  const sh = h / zoom;
  const fx = crop?.fx ?? 0.5;
  const fy = crop?.fy ?? 0.5;
  const sx = Math.min(Math.max(fx * w - sw / 2, 0), w - sw);
  const sy = Math.min(Math.max(fy * h - sh / 2, 0), h - sh);
  return { sx, sy, sw, sh };
}

/** Finds the focus point of the most saturated quadrant (poster's "hot quadrant"). */
export function hotQuadrant(img: CoverSource): { fx: number; fy: number } {
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx?.drawImage(img, 0, 0, 8, 8);
  if (!ctx) return { fx: 0.5, fy: 0.5 };
  const { data } = ctx.getImageData(0, 0, 8, 8);
  const score = [0, 0, 0, 0];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i = (y * 8 + x) * 4;
      const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      score[(y < 4 ? 0 : 2) + (x < 4 ? 0 : 1)]! += sat;
    }
  }
  const q = score.indexOf(Math.max(...score));
  return { fx: q % 2 ? 0.75 : 0.25, fy: q < 2 ? 0.25 : 0.75 };
}


export function prefersReducedMotion() {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Loading effect: `img` as a grid×grid pixel mosaic filling `target` (cover-fit,
 * optional zoom), drawn with hard pixel edges.
 */
export function pixelate(target: HTMLCanvasElement, img: CoverSource, grid: number, fit: { zoom?: number; fx?: number; fy?: number } = {}) {
  const small = document.createElement('canvas');
  small.width = small.height = grid;
  const sctx = small.getContext('2d')!;
  const sw = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const sh = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const scale = Math.max(grid / sw, grid / sh) * Math.max(1, fit.zoom ?? 1);
  const dw = sw * scale, dh = sh * scale;
  const fx = fit.fx ?? 0.5, fy = fit.fy ?? 0.5;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(img, Math.min(0, Math.max(grid - dw, grid / 2 - fx * dw)), Math.min(0, Math.max(grid - dh, grid / 2 - fy * dh)), dw, dh);
  const ctx = target.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, target.width, target.height);
  ctx.imageSmoothingEnabled = true;
}

export const PIXEL_STEPS = [6, 12, 24];
export const PIXEL_STEP_MS = 110;
