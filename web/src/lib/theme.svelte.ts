// The active palette: chosen in the footer, remembered per browser, and
// overridable with ?palette=<id> so a link can show someone a palette.
import { DEFAULT_PALETTE, PALETTES, hash, inksOf, type Role } from './palette';

const KEY = 'wt.palette';

function initial(): string {
  if (typeof window === 'undefined') return DEFAULT_PALETTE;
  const fromUrl = new URLSearchParams(location.search).get('palette');
  if (fromUrl && PALETTES.some((p) => p.id === fromUrl)) return fromUrl;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && PALETTES.some((p) => p.id === saved)) return saved;
  } catch {
    /* private mode */
  }
  return DEFAULT_PALETTE;
}

export const theme = $state({ id: initial() });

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

/** Mirror the roles CSS needs into custom properties. */
export function applyCssVars() {
  const root = document.documentElement.style;
  root.setProperty('--edge-invite', role('edgeInvite'));
  root.setProperty('--edge-taste', role('edgeTaste'));
  activePalette().colors.forEach((c, i) => root.setProperty(`--pal-${i + 1}`, c));
}
