import { describe, expect, it } from 'vitest';
import { allMemberStyles, artistStyleShares, isEclectic, rankStyles } from './styles';
import { pairWhy, whyLine } from './taste';
import { pairKey } from './ranking';
import type { Entry, KindData, World } from './world';

/** A tiny world: artists lists only. lists: user → artist names in rank order. */
function world(lists: Record<string, string[]>, styles: Record<string, Record<string, number>>, similar: [string, string, number, object][] = []): World {
  const artists: KindData = { items: [], entries: new Map(), listsByUser: new Map() };
  const ids = new Map<string, number>();
  for (const [uid, names] of Object.entries(lists)) {
    names.forEach((name, i) => {
      if (!ids.has(name)) ids.set(name, ids.size + 1);
      const id = ids.get(name)!;
      artists.entries.set(id, { id, title: name, artist: '', artwork_base: null } as Entry);
      artists.items.push({ user_id: uid, rank: i + 1, album_id: id });
    });
    artists.listsByUser.set(uid, names.map((n) => ids.get(n)!));
  }
  const empty = (): KindData => ({ items: [], entries: new Map(), listsByUser: new Map() });
  return {
    byKind: { albums: empty(), songs: empty(), artists },
    members: [], byId: new Map(), byHandle: new Map(), items: [], albums: new Map(), listsByUser: new Map(), connections: [],
    similar: new Map(similar.map(([a, b, score, why]) => [pairKey(a, b), { score, why, hops: 1 }])),
    styles: new Map(Object.entries(styles)),
  } as World;
}

const STYLES = {
  muna: { 's:Indie Pop': 3, 's:Synth-pop': 1, 'g:Pop': 5 },
  'remember sports': { 's:Pop Punk': 2, 's:Indie Rock': 2, 'g:Rock': 1 },
  enya: { 'g:New Age': 1 },
};

describe('styles', () => {
  it('uses styles over genres, as shares summing to 1', () => {
    expect([...artistStyleShares(STYLES.muna)]).toEqual([['Indie Pop', 0.75], ['Synth-pop', 0.25]]);
    expect([...artistStyleShares(STYLES.enya)]).toEqual([['New Age', 1]]); // no styles: genres
  });

  it('mixes a member’s artists by rank, skipping artists without styles', () => {
    const w = world({ u: ['MUNA', 'Remember Sports', 'Nobody Known'] }, STYLES);
    const m = allMemberStyles(w).get('u')!;
    expect(m.artists).toBe(2);
    // MUNA weighs 1.0, Remember Sports 0.9: Indie Pop = 0.75 / 1.9.
    expect(m.styles[0]).toEqual({ style: 'Indie Pop', share: 0.75 / 1.9 });
    expect(m.styles.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1, 9);
    expect(isEclectic(m)).toBe(false);
  });

  it('ranks styles with each member counting equally', () => {
    const w = world({ u: ['MUNA'], v: ['Remember Sports'], x: ['MUNA'] }, STYLES);
    const rows = rankStyles(allMemberStyles(w));
    expect(rows[0]).toMatchObject({ style: 'Indie Pop', top3: 2, people: 2 });
    expect(rankStyles(allMemberStyles(w), (id) => id === 'v')[0]!.style).toMatch(/Indie Rock|Pop Punk/);
  });
});

describe('pairWhy', () => {
  it('names the strongest related pair of different artists, and shared top styles', () => {
    const w = world({ u: ['MUNA', 'Enya'], v: ['Remember Sports', 'Enya'] }, STYLES, [
      ['muna', 'remember sports', 0.4, { label: 'Saddle Creek' }],
    ]);
    const why = pairWhy(w, 'u', 'v', undefined, allMemberStyles(w));
    expect(why.related).toEqual({ x: 'MUNA', y: 'Remember Sports', phrase: 'both on Saddle Creek' });
    expect(why.styles).toEqual(['New Age']);
    expect(whyLine(why)).toBe('MUNA and Remember Sports (both on Saddle Creek); both into New Age');
  });
});
