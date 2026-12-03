// Palettes from NatParksPalettes (github.com/kevinsblake/NatParksPalettes).
// Each palette lists its colours as published, plus a role map: which colour the
// page backgrounds and graph links use. Inks (for dither pins) are the colours
// light enough to read on the dark loden ground, picked automatically.
import { rgbToOklab } from './colors';

export type Role =
  | 'home' | 'chart' | 'invite' | 'me' | 'graph' | 'about' | 'beta' | 'callback' | 'notfound'
  | 'edgeInvite' | 'edgeTaste';

export type Palette = { id: string; label: string; park: string; colors: string[]; roles: Record<Role, string> };

const roles = (r: Record<Role, string>) => r;

export const PALETTES: Palette[] = [
  {
    id: 'chamonix', label: 'Chamonix', park: 'Chamonix, France',
    colors: ['#008FF8', '#B6AA0D', '#E2C2A2', '#E23B0E', '#F2C621', '#196689'],
    roles: roles({ home: '#F2C621', chart: '#008FF8', invite: '#E23B0E', me: '#E2C2A2', graph: '#196689', about: '#196689', beta: '#F2C621', callback: '#B6AA0D', notfound: '#E23B0E', edgeInvite: '#008FF8', edgeTaste: '#E23B0E' }),
  },
  {
    id: 'acadia', label: 'Acadia', park: 'Acadia National Park, Maine',
    colors: ['#212E52', '#444E7E', '#8087AA', '#B7ABBC', '#F9ECE8', '#FCC893', '#FEB424', '#FD8700', '#D8511D'],
    roles: roles({ home: '#FEB424', chart: '#8087AA', invite: '#D8511D', me: '#FCC893', graph: '#8087AA', about: '#B7ABBC', beta: '#FEB424', callback: '#FCC893', notfound: '#D8511D', edgeInvite: '#8087AA', edgeTaste: '#FD8700' }),
  },
  {
    id: 'olympic', label: 'Olympic', park: 'Olympic National Park, Washington',
    colors: ['#3A4330', '#426737', '#75871B', '#BAB97D', '#FAF3CE', '#FDE16A', '#F9B40E', '#E88C23', '#A25933'],
    roles: roles({ home: '#FDE16A', chart: '#BAB97D', invite: '#E88C23', me: '#FAF3CE', graph: '#75871B', about: '#BAB97D', beta: '#F9B40E', callback: '#75871B', notfound: '#E88C23', edgeInvite: '#BAB97D', edgeTaste: '#F9B40E' }),
  },
  {
    id: 'arches', label: 'Arches', park: 'Arches National Park, Utah',
    colors: ['#1A3D82', '#0C62AF', '#4499F5', '#8FCAFD', '#F2F2F2', '#F0AC7D', '#CD622E', '#B14311', '#832B0F'],
    roles: roles({ home: '#F0AC7D', chart: '#4499F5', invite: '#CD622E', me: '#8FCAFD', graph: '#4499F5', about: '#8FCAFD', beta: '#F0AC7D', callback: '#8FCAFD', notfound: '#CD622E', edgeInvite: '#4499F5', edgeTaste: '#CD622E' }),
  },
];

export const DEFAULT_PALETTE = 'chamonix';

/** OKLab lightness of a #rrggbb colour. */
export function lightness(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return rgbToOklab((n >> 16) & 255, (n >> 8) & 255, n & 255)[0];
}

/** Colours light enough to read as pins on the loden ground. */
export const inksOf = (p: Palette) => p.colors.filter((c) => lightness(c) >= 0.58);

/** Small stable string hash (FNV-1a). */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
