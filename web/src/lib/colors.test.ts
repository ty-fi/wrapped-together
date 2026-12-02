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
