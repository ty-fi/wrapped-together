// WXYC semantic index (https://github.com/WXYC/semantic-index): artist relationships
// mined from 22 years of WXYC 89.3 FM DJ transitions. We cache, per artist, the
// matching WXYC artist and its strongest djTransition neighbours.
//
// Matching is fuzzy but conservative: we try a few spellings of the name, score
// every candidate the search returns, and only accept a close match. A wrong
// match is worse than none (it would invent taste links), so the bar is high.

const API = 'https://explore.wxyc.org/graph';
const NEIGHBOURS = 50;
/** Minimum similarity (0..1) for a fuzzy match. Exact normalised matches score 1. */
export const MATCH_THRESHOLD = 0.88;

export type WxycRow = {
  artist_key: string;
  wxyc_id: number | null;
  name: string | null;
  community: number | null;
  neighbors: { id: number; w: number }[];
  /** 1 = exact after normalising; below 1 = fuzzy; null = no match. */
  match_score: number | null;
};

export type Candidate = { id: number; canonical_name: string; community_id: number | null; total_plays: number };

export const artistKey = (artist: string) => artist.trim().toLowerCase();

const stripAccents = (x: string) => x.normalize('NFKD').replace(/\p{M}/gu, '');

// Words DJs (and catalogues) abbreviate: compare in the short form. WXYC has
// "Mt. Eerie" where Apple has "Mount Eerie".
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

/** Spellings to search for, most specific first. */
export function searchVariants(artist: string): string[] {
  const name = artist.trim();
  const noFeat = name.replace(/\s*[([]?\s*(feat\.?|ft\.?|featuring|with)\s.+$/i, '').trim();
  const parts = noFeat.split(/\s*(?:&|,|\+|\/| x | and )\s*/i).map((p) => p.trim()).filter(Boolean);
  // WXYC's search is a plain substring match, so also ask for the abbreviated spelling.
  const abbreviated = noFeat
    .replace(/\bMount\b/gi, 'Mt.')
    .replace(/\bSaint\b/gi, 'St.')
    .replace(/\bDoctor\b/gi, 'Dr.')
    .replace(/\bMister\b/gi, 'Mr.');
  const out = [name, stripAccents(name), noFeat, stripAccents(noFeat), abbreviated];
  if (parts.length > 1) out.push(parts[0]!, stripAccents(parts[0]!)); // a collaboration: its first-billed artist
  return [...new Set(out.filter(Boolean))];
}

/** Best candidate for `target`, or null if none is close enough. Ties go to the more-played artist. */
export function pickMatch(target: string, candidates: Candidate[]): { hit: Candidate; score: number } | null {
  let best: { hit: Candidate; score: number } | null = null;
  for (const c of candidates) {
    const score = nameSimilarity(target, c.canonical_name);
    if (score < MATCH_THRESHOLD) continue;
    if (!best || score > best.score || (score === best.score && c.total_plays > best.hit.total_plays)) best = { hit: c, score };
  }
  return best;
}

export async function lookupArtist(artist: string, signal?: AbortSignal): Promise<WxycRow> {
  const key = artistKey(artist);
  const empty: WxycRow = { artist_key: key, wxyc_id: null, name: null, community: null, neighbors: [], match_score: null };
  const search = async (q: string): Promise<Candidate[]> => {
    const res = await fetch(`${API}/artists/search?q=${encodeURIComponent(q)}&limit=10`, { signal });
    if (!res.ok) throw new Error(`wxyc search ${res.status}`);
    return ((await res.json()) as { results?: Candidate[] }).results ?? [];
  };

  // Try each spelling; compare candidates against that spelling (so a collaboration's
  // first-billed artist is matched against itself, not the whole credit).
  let match: { hit: Candidate; score: number } | null = null;
  for (const q of searchVariants(artist)) {
    const m = pickMatch(q, await search(q));
    if (m && (!match || m.score > match.score)) match = m;
    if (match?.score === 1) break;
  }
  if (!match) return empty;
  const { hit, score } = match;

  const nres = await fetch(`${API}/artists/${hit.id}/neighbors?type=djTransition&limit=${NEIGHBOURS}`, { signal });
  if (!nres.ok) throw new Error(`wxyc neighbours ${nres.status}`);
  const { neighbors = [] } = (await nres.json()) as { neighbors?: { artist: { id: number }; weight: number }[] };
  const best = new Map<number, number>();
  for (const n of neighbors) {
    if (n.artist.id === hit.id) continue; // the API includes self-loops
    best.set(n.artist.id, Math.max(best.get(n.artist.id) ?? 0, Math.round(n.weight * 1000) / 1000));
  }
  return {
    artist_key: key,
    wxyc_id: hit.id,
    name: hit.canonical_name,
    community: hit.community_id,
    neighbors: [...best].map(([id, w]) => ({ id, w })).sort((a, b) => b.w - a.w),
    match_score: Math.round(score * 1000) / 1000,
  };
}
