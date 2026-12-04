// Members' styles, from the Discogs styles of the artists they listed (the artist map
// stores them per artist: docs/ARTIST_MAP.md). Shared by the home page, the graph,
// person pages and the poster, so "top styles" means the same everywhere.
import { LIST_KINDS } from '../../../supabase/functions/_shared/itunes';
import { encodeEntry, artistKeyOf, type World } from './world';

export type StyleShare = { style: string; share: number };
export type MemberStyles = { styles: StyleShare[]; artists: number };

/** Below this, a member's top style covers too little of their picks to sum them up. */
export const ECLECTIC_BELOW = 0.15;

/** One artist's styles as shares summing to 1. Discogs styles ('s:'); genres ('g:') only if it has no styles. */
export function artistStyleShares(raw: Record<string, number> | undefined): Map<string, number> {
  const out = new Map<string, number>();
  if (!raw) return out;
  let entries = Object.entries(raw).filter(([k, v]) => k.startsWith('s:') && v > 0);
  if (!entries.length) entries = Object.entries(raw).filter(([k, v]) => k.startsWith('g:') && v > 0);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  for (const [k, v] of entries) out.set(k.slice(2), v / total);
  return out;
}

/** Each member's artists (by key) with their weight: (11 − best rank) / 10 across every list. */
export function memberArtists(w: World): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const kind of LIST_KINDS) {
    for (const it of w.byKind[kind].items) {
      const key = artistKeyOf(w, encodeEntry(kind, it.album_id));
      if (!key) continue;
      const m = out.get(it.user_id) ?? new Map<string, number>();
      m.set(key, Math.max(m.get(key) ?? 0, (11 - it.rank) / 10));
      out.set(it.user_id, m);
    }
  }
  return out;
}

/** Every member's style mix: rank-weighted over their artists that have Discogs styles. */
export function allMemberStyles(w: World): Map<string, MemberStyles> {
  const shares = new Map<string, Map<string, number>>();
  const shareOf = (key: string) => {
    let s = shares.get(key);
    if (!s) shares.set(key, (s = artistStyleShares(w.styles.get(key))));
    return s;
  };
  const out = new Map<string, MemberStyles>();
  for (const [uid, artists] of memberArtists(w)) {
    const acc = new Map<string, number>();
    let total = 0, counted = 0;
    for (const [key, weight] of artists) {
      const s = shareOf(key);
      if (!s.size) continue;
      counted++;
      total += weight;
      for (const [style, share] of s) acc.set(style, (acc.get(style) ?? 0) + weight * share);
    }
    if (!counted) continue;
    const styles = [...acc].map(([style, v]) => ({ style, share: v / total })).sort((a, b) => b.share - a.share || a.style.localeCompare(b.style));
    out.set(uid, { styles, artists: counted });
  }
  return out;
}

export const isEclectic = (m: MemberStyles | undefined) => !!m && (m.styles[0]?.share ?? 0) < ECLECTIC_BELOW;

export type StyleRow = { style: string; score: number; top3: number; people: number };

/**
 * Styles across a group of members: each member counts equally (their shares sum to 1),
 * so one person with ten indie-pop artists doesn't outweigh everyone else.
 */
export function rankStyles(mix: Map<string, MemberStyles>, include?: (uid: string) => boolean): StyleRow[] {
  const acc = new Map<string, StyleRow>();
  for (const [uid, m] of mix) {
    if (include && !include(uid)) continue;
    m.styles.forEach((s, i) => {
      const r = acc.get(s.style) ?? { style: s.style, score: 0, top3: 0, people: 0 };
      r.score += s.share;
      r.people += 1;
      if (i < 3) r.top3 += 1;
      acc.set(s.style, r);
    });
  }
  return [...acc.values()].sort((a, b) => b.score - a.score || b.top3 - a.top3 || a.style.localeCompare(b.style));
}
