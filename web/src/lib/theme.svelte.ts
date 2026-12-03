// The active palette: chosen in the footer, remembered per browser, and
// overridable with ?palette=<id> so a link can show someone a palette.
import { DEFAULT_PALETTE, PALETTES, hash, inksOf, lightness, type Role } from './palette';
import { labToLch, oklchToHex, rgbToOklab } from './colors';

const KEY = 'wt.palette';
const GROUND_KEY = 'wt.ground';

export const GROUNDS = [
  { id: 'olive', label: 'olive' },
  { id: 'palette', label: 'palette' },
  { id: 'ink', label: 'ink' },
] as const;
export type GroundId = (typeof GROUNDS)[number]['id'];

function initial<T extends string>(param: string, key: string, valid: readonly string[], fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  const fromUrl = new URLSearchParams(location.search).get(param);
  if (fromUrl && valid.includes(fromUrl)) return fromUrl as T;
  try {
    const saved = localStorage.getItem(key);
    if (saved && valid.includes(saved)) return saved as T;
  } catch {
    /* private mode */
  }
  return fallback;
}

export const theme = $state({
  id: initial<string>('palette', KEY, PALETTES.map((p) => p.id), DEFAULT_PALETTE),
  ground: initial<GroundId>('ground', GROUND_KEY, GROUNDS.map((g) => g.id), 'olive'),
});

export const activePalette = () => PALETTES.find((p) => p.id === theme.id) ?? PALETTES[0]!;
export const role = (r: Role) => activePalette().roles[r];
export const inks = () => inksOf(activePalette());
/** A stable ink for any string (album seed, handle) within the active palette. */
export const inkFor = (seed: string) => {
  const list = inks();
  return list[hash(seed) % list.length]!;
};

export function setPalette(id: string) {
  if (!PALETTES.some((p) => p.id === id)) return;
  theme.id = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* ignore */
  }
  applyCssVars();
}

export function setGround(id: GroundId) {
  theme.ground = id;
  try {
    localStorage.setItem(GROUND_KEY, id);
  } catch {
    /* ignore */
  }
  applyCssVars();
}

// ---------------------------------------------------------------------------
// Ground: the dark base the whole site sits on, and the text tinted to match.
// ---------------------------------------------------------------------------

/** Hue and chroma of the ground. Olive is the original loden; palette takes its darkest colour's hue. */
function groundTint(): { h: number; c: number } {
  if (theme.ground === 'ink') return { h: 80, c: 0.006 };
  if (theme.ground === 'palette') {
    const darkest = [...activePalette().colors].sort((a, b) => lightness(a) - lightness(b))[0]!;
    const n = parseInt(darkest.slice(1), 16);
    const { h, c } = labToLch(rgbToOklab((n >> 16) & 255, (n >> 8) & 255, n & 255));
    return { h, c: Math.min(0.05, Math.max(0.02, c * 0.35)) };
  }
  return { h: 118, c: 0.03 };
}

/** Same steps as the original loden/sage scale, re-tinted. */
const STEPS = {
  'loden-950': [0.25, 1], 'loden-900': [0.29, 1.13], 'loden-800': [0.34, 1.27],
  'loden-600': [0.47, 1.73], 'loden-400': [0.64, 1.87], 'sage-200': [0.88, 1], 'sage-400': [0.74, 1.33],
  // Paper: a light surface for the graph, where clarity matters more than mood.
  // paper-50 matches sage-200 (the title text colour); the rest step down from it.
  'paper-50': [0.88, 1], 'paper-100': [0.81, 1.1], 'paper-300': [0.7, 1.3], 'paper-500': [0.47, 1.5], 'paper-ink': [0.25, 1.1],
} as const;
export type GroundStep = keyof typeof STEPS;

/** A ground or text colour as hex, for canvases (posters, graph, cover paper). */
export function groundColor(step: GroundStep): string {
  const { h, c } = groundTint();
  const [l, k] = STEPS[step];
  return oklchToHex({ l, c: c * k, h });
}

/** Mirror the roles CSS needs into custom properties. */
export function applyCssVars() {
  const root = document.documentElement.style;
  root.setProperty('--edge-invite', role('edgeInvite'));
  root.setProperty('--edge-taste', role('edgeTaste'));
  activePalette().colors.forEach((c, i) => root.setProperty(`--pal-${i + 1}`, c));
  const { h, c } = groundTint();
  for (const [name, [l, k]] of Object.entries(STEPS)) root.setProperty(`--${name}`, `oklch(${l} ${(c * k).toFixed(4)} ${h.toFixed(1)})`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', groundColor('loden-950'));
}
