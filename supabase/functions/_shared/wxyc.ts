// WXYC semantic index (https://github.com/WXYC/semantic-index): artist relationships
// mined from 22 years of WXYC 89.3 FM DJ transitions. We cache, per artist, the
// matching WXYC artist and its strongest djTransition neighbours.

const API = 'https://explore.wxyc.org/graph';
const NEIGHBOURS = 50;

export type WxycRow = {
  artist_key: string;
  wxyc_id: number | null;
  name: string | null;
  community: number | null;
  neighbors: { id: number; w: number }[];
};

export const artistKey = (artist: string) => artist.trim().toLowerCase();

export const norm = (x: string) =>
  x.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[.'’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^the /, '');

/** Resolves one artist name; only an exact (normalised) name match counts. */
export async function lookupArtist(artist: string, signal?: AbortSignal): Promise<WxycRow> {
  const key = artistKey(artist);
  const empty: WxycRow = { artist_key: key, wxyc_id: null, name: null, community: null, neighbors: [] };
  type Hit = { id: number; canonical_name: string; community_id: number | null; total_plays: number };
  const search = async (q: string): Promise<Hit[]> => {
    const res = await fetch(`${API}/artists/search?q=${encodeURIComponent(q)}&limit=10`, { signal });
    if (!res.ok) throw new Error(`wxyc search ${res.status}`);
    return ((await res.json()) as { results?: Hit[] }).results ?? [];
  };
  // WXYC's search doesn't fold accents ("ROSALÍA" finds nothing, "rosalia" finds Rosalia),
  // so retry with them stripped.
  const plain = artist.trim().normalize('NFKD').replace(/\p{M}/gu, '');
  let hit = (await search(artist.trim())).find((r) => norm(r.canonical_name) === norm(artist));
  if (!hit && plain !== artist.trim()) hit = (await search(plain)).find((r) => norm(r.canonical_name) === norm(artist));
  if (!hit) return empty;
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
  };
}
