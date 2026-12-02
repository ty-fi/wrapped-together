import { describe, expect, it } from 'vitest';
import { dominantLab, labToLch, rgbToOklab } from './colors';

describe('oklab', () => {
  it('converts white and black', () => {
    expect(rgbToOklab(255, 255, 255)[0]).toBeCloseTo(1, 3);
    expect(rgbToOklab(0, 0, 0)[0]).toBeCloseTo(0, 3);
  });
  it('gives red a hue near 29°', () => {
    expect(labToLch(rgbToOklab(255, 0, 0)).h).toBeCloseTo(29.2, 0);
  });
});

describe('dominantLab', () => {
  it('finds the biggest cluster first', () => {
    const red = rgbToOklab(220, 30, 30), blue = rgbToOklab(30, 30, 220), white = rgbToOklab(250, 250, 250);
    const px = [...Array(60).fill(red), ...Array(30).fill(blue), ...Array(10).fill(white)];
    const out = dominantLab(px);
    expect(out).toHaveLength(3);
    expect(out[0]![1]).toBeCloseTo(red[1], 2);
  });
});

import { oklchToHex } from './colors';
describe('oklchToHex', () => {
  it('round-trips white, black and red', () => {
    expect(oklchToHex({ l: 1, c: 0, h: 0 })).toBe('#ffffff');
    expect(oklchToHex({ l: 0, c: 0, h: 0 })).toBe('#000000');
    const red = labToLch(rgbToOklab(255, 0, 0));
    expect(oklchToHex(red)).toMatch(/^#f[ef]0[0-2]0[0-2]$/);
  });
});
