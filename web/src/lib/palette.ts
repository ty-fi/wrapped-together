// Chamonix palette from NatParksPalettes (github.com/kevinsblake/NatParksPalettes).
export const CHAMONIX = {
  blue: '#008FF8',
  olive: '#B6AA0D',
  sand: '#E2C2A2',
  red: '#E23B0E',
  yellow: '#F2C621',
  teal: '#196689',
} as const;

export const CHAMONIX_LIST = Object.values(CHAMONIX);

/** Small stable string hash (FNV-1a). */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
