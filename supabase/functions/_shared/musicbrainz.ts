// MusicBrainz (https://musicbrainz.org) release groups as a second album source,
// with covers from the Cover Art Archive. Pure helpers, shared by the web app and
// the save-list function.

export const MB_API = 'https://musicbrainz.org/ws/2';
const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isMbid = (x: unknown): x is string => typeof x === 'string' && MBID.test(x);

export type MbReleaseGroup = {
  id: string;
  title: string;
  'primary-type'?: string | null;
  'secondary-types'?: string[];
  'first-release-date'?: string;
  'artist-credit'?: { name: string; joinphrase?: string }[];
  score?: number;
};

/** "Artist A & Artist B", as MusicBrainz credits it. */
export const creditName = (rg: MbReleaseGroup) =>
  (rg['artist-credit'] ?? []).map((a) => a.name + (a.joinphrase ?? '')).join('').trim();

const SKIP_SECONDARY = ['Compilation', 'Live', 'Remix', 'DJ-mix', 'Demo'];

/** Albums and EPs; not compilations, live albums, remixes, DJ mixes or demos. Mixtapes count. */
export function isListable(rg: MbReleaseGroup): boolean {
  const primary = rg['primary-type'];
  if (primary !== 'Album' && primary !== 'EP') return false;
  return !(rg['secondary-types'] ?? []).some((s) => SKIP_SECONDARY.includes(s));
}

/** Cover Art Archive front cover as an artwork template (sizes snap to 250/500/1200). */
export const caaBase = (mbid: string) => `https://coverartarchive.org/release-group/${mbid}/front-{w}`;

/** Release date as YYYY-MM-DD for Postgres, from MusicBrainz's YYYY, YYYY-MM or YYYY-MM-DD. */
export function mbDate(d?: string): string | null {
  if (!d) return null;
  if (/^\d{4}$/.test(d)) return `${d}-01-01`;
  if (/^\d{4}-\d{2}$/.test(d)) return `${d}-01`;
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

export const mbUrl = (mbid: string) => `https://musicbrainz.org/release-group/${mbid}`;

export type MbSearchType = 'release-group' | 'recording' | 'artist';

const clean = (q: string) => q.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * MusicBrainz search queries. Exact artist and title matches rank first (a plain
 * query mostly matches titles, so "big thief" found albums named "Thief");
 * Lucene syntax is stripped from input.
 */
export function buildQuery(q: string, type: MbSearchType = 'release-group'): string {
  const t = clean(q);
  if (type === 'artist') return `artist:"${t}"^4 OR alias:"${t}"^2 OR (${t})`;
  if (type === 'recording') return `(artist:"${t}"^3 OR recording:"${t}"^3 OR (${t})) AND video:false`;
  return `(artist:"${t}"^4 OR releasegroup:"${t}"^2 OR (${t})) AND primarytype:(album OR ep)`;
}

export type MbRecording = {
  id: string;
  title: string;
  score?: number;
  'artist-credit'?: { name: string; joinphrase?: string }[];
  'first-release-date'?: string;
  releases?: { id: string; title: string; 'release-group'?: { id: string; 'primary-type'?: string } }[];
};

export type MbArtist = { id: string; name: string; score?: number; disambiguation?: string; country?: string; type?: string };

/** Trim a MusicBrainz search response to what the client needs (shared by both proxies). */
export function shapeSearch(type: MbSearchType, data: Record<string, unknown>) {
  if (type === 'recording') {
    return ((data.recordings ?? []) as MbRecording[])
      .filter((r) => (r.score ?? 0) >= 50)
      .map((r) => {
        // Prefer a release from an album or EP (for the cover), else any.
        const rel = r.releases?.find((x) => ['Album', 'EP'].includes(x['release-group']?.['primary-type'] ?? '')) ?? r.releases?.[0];
        return {
          mbid: r.id, title: r.title, artist: creditName(r as MbReleaseGroup), date: r['first-release-date'] ?? null,
          album: rel?.title ?? null, rg: rel?.['release-group']?.id ?? null,
        };
      });
  }
  if (type === 'artist') {
    return ((data.artists ?? []) as MbArtist[])
      .filter((a) => (a.score ?? 0) >= 60)
      .map((a) => ({ mbid: a.id, name: a.name, note: [a.disambiguation, a.country].filter(Boolean).join(' · ') || null }));
  }
  return ((data['release-groups'] ?? []) as MbReleaseGroup[])
    .filter((rg) => isListable(rg) && (rg.score ?? 0) >= 50)
    .map((rg) => ({ mbid: rg.id, title: rg.title, artist: creditName(rg), date: rg['first-release-date'] ?? null }));
}
