// Artist-name matching, shared by the artist-map pipeline (scripts/artist-map).
// Conservative on purpose: a wrong match is worse than none, because it would invent taste links.

/** Minimum similarity (0..1) for a fuzzy match. Exact normalised matches score 1. */
export const MATCH_THRESHOLD = 0.88;

export const artistKey = (artist: string) => artist.trim().toLowerCase();

const stripAccents = (x: string) => x.normalize('NFKD').replace(/\p{M}/gu, '');

// Words catalogues abbreviate: compare in the short form ("Mt. Eerie" vs "Mount Eerie").
const ABBREVIATIONS: [RegExp, string][] = [
  [/\bmount\b/g, 'mt'],
  [/\bsaint\b/g, 'st'],
  [/\bdoctor\b/g, 'dr'],
  [/\bmister\b/g, 'mr'],
];

/** Lower-case, no accents, no punctuation, no leading "the", abbreviations folded. */
export const norm = (x: string) => {
  let n = stripAccents(x.toLowerCase()).replace(/[.'’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^the /, '');
  for (const [re, short] of ABBREVIATIONS) n = n.replace(re, short);
  return n;
};

/** Order-insensitive form: "Garfunkel & Simon" ≈ "Simon and Garfunkel". */
const tokenKey = (x: string) =>
  norm(x).split(' ').filter((t) => t && t !== 'and' && t !== 'the').sort().join(' ');

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

const ratio = (a: string, b: string) => (a || b ? 1 - levenshtein(a, b) / Math.max(a.length, b.length) : 1);

/** Similarity 0..1 between two artist names: the better of a direct and an order-insensitive comparison. */
export function nameSimilarity(a: string, b: string): number {
  const na = norm(a), nb = norm(b);
  if (na === nb) return 1;
  return Math.max(ratio(na, nb), ratio(tokenKey(a), tokenKey(b)));
}
