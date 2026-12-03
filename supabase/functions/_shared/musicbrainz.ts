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

/**
 * Albums and EPs, ranking exact artist-name matches first, then exact titles, then
 * loose matches. (A plain query mostly matches titles, so "big thief" found
 * albums named "Thief" before Big Thief's.) Lucene syntax is stripped from input.
 */
export function buildQuery(q: string): string {
  const t = q.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ').replace(/\s+/g, ' ').trim();
  return `(artist:"${t}"^4 OR releasegroup:"${t}"^2 OR (${t})) AND primarytype:(album OR ep)`;
}

