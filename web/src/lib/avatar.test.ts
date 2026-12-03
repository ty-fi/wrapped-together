import { describe, expect, it } from 'vitest';
import { avatarPattern, AVATAR_SIZE } from './avatar';

describe('avatarPattern', () => {
  it('is the same every time for a handle, whatever its case', () => {
    expect(avatarPattern('tyfi', 6)).toEqual(avatarPattern('TyFi', 6));
  });
  it('differs between handles', () => {
    expect(avatarPattern('tyfi', 6).cells).not.toEqual(avatarPattern('bee', 6).cells);
  });
  it('is a mirrored 6×6 grid using the ground and three distinct colours', () => {
    const { cells, colors } = avatarPattern('marisol', 9);
    expect(cells).toHaveLength(AVATAR_SIZE * AVATAR_SIZE);
    for (let y = 0; y < AVATAR_SIZE; y++) {
      const row = cells.slice(y * AVATAR_SIZE, (y + 1) * AVATAR_SIZE);
      expect(row).toEqual(row.slice().reverse());
    }
    expect(new Set(colors).size).toBe(3);
    expect(colors.every((c) => c >= 0 && c < 9)).toBe(true);
    expect(cells.every((c) => c >= 0 && c <= 3)).toBe(true);
  });
  it('copes with a palette of one colour', () => {
    expect(avatarPattern('x', 1).colors).toEqual([0, 0, 0]);
  });
});
