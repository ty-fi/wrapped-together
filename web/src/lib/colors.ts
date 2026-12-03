// Dominant colours in OKLab/OKLCH (DESIGN.md §4.2). Pure maths is exported for tests.

export type Lch = { l: number; c: number; h: number };
type Lab = [number, number, number];

const toLinear = (v: number) => {
  const x = v / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};

export function rgbToOklab(r: number, g: number, b: number): Lab {
  const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function labToLch([L, a, b]: Lab): Lch {
  const c = Math.hypot(a, b);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: round(L), c: round(c), h: round(h, 1) };
}

const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/** k-means (k=3, deterministic seeding) over OKLab pixels; returns clusters by size. */
export function dominantLab(pixels: Lab[], k = 3, iterations = 8): Lab[] {
  if (pixels.length === 0) return [];
  // Seed: spread across lightness order for determinism.
  const sorted = [...pixels].sort((p, q) => p[0] - q[0]);
  let centers: Lab[] = Array.from({ length: k }, (_, i) => sorted[Math.floor(((i + 0.5) * sorted.length) / k)]!);
  let assign = new Array<number>(pixels.length).fill(0);
  for (let it = 0; it < iterations; it++) {
    assign = pixels.map((p) => {
      let best = 0, bestD = Infinity;
      centers.forEach((c, i) => {
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bestD) (bestD = d), (best = i);
      });
      return best;
    });
    centers = centers.map((c, i) => {
      const members = pixels.filter((_, j) => assign[j] === i);
      if (!members.length) return c;
      const sum = members.reduce<Lab>((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0]);
      return [sum[0] / members.length, sum[1] / members.length, sum[2] / members.length];
    });
  }
  const sizes = centers.map((_, i) => assign.filter((a) => a === i).length);
  return centers.map((c, i) => ({ c, n: sizes[i]! })).filter((x) => x.n > 0).sort((x, y) => y.n - x.n).map((x) => x.c);
}

/** Reads a 64px sample of an image and returns up to three dominant colours. */
export function extractColors(img: HTMLImageElement): Lch[] {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, 64, 64);
  const { data } = ctx.getImageData(0, 0, 64, 64);
  const px: Lab[] = [];
  for (let i = 0; i < data.length; i += 16) px.push(rgbToOklab(data[i]!, data[i + 1]!, data[i + 2]!));
  return dominantLab(px).map(labToLch);
}

/** "Dyed" version of a colour: chroma −15%, lightness pulled toward the middle. */
export function dye({ l, c, h }: Lch): Lch {
  return { l: 0.28 + (l - 0.28) * 0.7 + 0.06, c: c * 0.85, h };
}

export const css = ({ l, c, h }: Lch) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`;

/** Vertical gradient through the given colours, interpolated in OKLCH. */
export function dyeGradient(colors: Lch[], angle = '180deg') {
  const stops = colors.length ? colors.map(dye).map(css) : ['var(--loden-600)', 'var(--loden-900)'];
  if (stops.length === 1) stops.push('var(--loden-900)');
  return `linear-gradient(${angle} in oklch, ${stops.join(', ')})`;
}

/** OKLCH → sRGB hex (gamut-clipped). For places that can't take oklch(), like the QR library. */
export function oklchToHex({ l, c, h }: Lch): string {
  const hr = (h * Math.PI) / 180;
  const a = c * Math.cos(hr), b = c * Math.sin(hr);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return '#' + lin
    .map((v) => {
      const x = Math.min(1, Math.max(0, v));
      const srgb = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
      return Math.round(srgb * 255).toString(16).padStart(2, '0');
    })
    .join('');
}

/** A quieter version of a colour for large background fields: less chroma, lightness eased toward the middle. */
export function mute(hex: string, chroma = 0.5): string {
  const n = parseInt(hex.slice(1), 16);
  const { l, c, h } = labToLch(rgbToOklab((n >> 16) & 255, (n >> 8) & 255, n & 255));
  return oklchToHex({ l: l * 0.75 + 0.6 * 0.25, c: c * chroma, h });
}
