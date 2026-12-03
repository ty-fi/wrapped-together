import { describe, expect, it } from 'vitest';
import { PALETTES, inksOf, lightness } from './palette';

describe('palettes', () => {
  it('every role colour belongs to its palette', () => {
    for (const p of PALETTES) for (const c of Object.values(p.roles)) expect(p.colors).toContain(c);
  });
  it('inks leave out colours too dark to read on the loden ground', () => {
    const ids = Object.fromEntries(PALETTES.map((p) => [p.id, inksOf(p)]));
    expect(ids.chamonix).not.toContain('#196689'); // teal
    expect(ids.acadia).not.toContain('#212E52'); // navy
    expect(ids.olympic).not.toContain('#3A4330'); // forest
    expect(ids.arches).not.toContain('#1A3D82'); // deep blue
    for (const list of Object.values(ids)) {
      expect(list.length).toBeGreaterThanOrEqual(4);
      for (const c of list) expect(lightness(c)).toBeGreaterThanOrEqual(0.58);
    }
  });
});
