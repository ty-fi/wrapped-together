// Step 1: which real artist each listed name means. Strongest evidence first:
//   picked     the member chose a MusicBrainz artist in search (we have its MBID)
//   id-link    an Apple artist ID they picked links to a MusicBrainz artist
//   catalogue  MusicBrainz knows an album from our lists, and who made it
//   heuristic  a clear name match: one strong MusicBrainz hit, or 10x the listeners of the next
// Discogs IDs then come from MusicBrainz's links; the monthly Discogs step fills the rest.
import { nameSimilarity } from '../../supabase/functions/_shared/names.ts';
import { inList, log, mb, remove, selectAll, upsert } from './common.ts';
import type { Listed } from './listed.ts';

type IdRow = { artist_key: string; name: string; apple_id: number | null; mbid: string | null; discogs_ids: number[]; match_method: string; match_confidence: number | null; checked_at: string };
const RECHECK_DAYS = 90;

async function mbidFromApple(appleId: number): Promise<string | null> {
  for (const u of [`https://music.apple.com/us/artist/${appleId}`, `https://itunes.apple.com/us/artist/id${appleId}`]) {
    const j = await mb(`url?resource=${encodeURIComponent(u)}&inc=artist-rels&fmt=json`);
    const id = j?.relations?.find((r: any) => r.artist?.id)?.artist?.id;
    if (id) return id;
  }
  return null;
}

async function listeners(mbids: string[]): Promise<Map<string, number>> {
  const r = await fetch('https://api.listenbrainz.org/1/popularity/artist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ artist_mbids: mbids }) });
  const rows = r.ok ? ((await r.json()) as { artist_mbid: string; total_user_count: number | null }[]) : [];
  return new Map(rows.map((x) => [x.artist_mbid, x.total_user_count ?? 0]));
}

/** An album or song's album we know the artist made: ask MusicBrainz who made it. Exact when it answers. */
async function mbidFromTitles(name: string, titles: Set<string>): Promise<string | null> {
  for (const t of [...titles].slice(0, 3)) {
    const q = `releasegroup:"${t.replace(/["\\]/g, '')}" AND artist:"${name.replace(/["\\]/g, '')}"`;
    const j = await mb(`release-group?query=${encodeURIComponent(q)}&limit=5&fmt=json`);
    for (const rg of (j?.['release-groups'] ?? []) as any[]) {
      if ((rg.score ?? 0) < 90) continue;
      const a = rg['artist-credit']?.find((c: any) => nameSimilarity(name, c.artist?.name ?? c.name ?? '') >= 0.88)?.artist;
      if (a?.id) return a.id;
    }
  }
  return null;
}

/** Name search, accepted only when it's clear-cut. */
async function mbidFromName(name: string): Promise<{ mbid: string; confidence: number } | null> {
  const j = await mb(`artist?query=${encodeURIComponent(`artist:"${name.replace(/"/g, '')}"`)}&limit=8&fmt=json`);
  const hits = ((j?.artists ?? []) as any[]).filter((a) => (a.score ?? 0) >= 90 && nameSimilarity(name, a.name) >= 0.88);
  if (!hits.length) return null;
  if (hits.length === 1) return { mbid: hits[0].id, confidence: 0.7 };
  const n = await listeners(hits.map((h) => h.id));
  const ranked = hits.map((h) => ({ id: h.id, users: n.get(h.id) ?? 0 })).sort((a, b) => b.users - a.users);
  if (ranked[0]!.users >= 10 * Math.max(1, ranked[1]!.users)) return { mbid: ranked[0]!.id, confidence: 0.6 };
  return null; // genuinely ambiguous: don't guess
}

async function discogsFromMbid(mbid: string): Promise<number[]> {
  const j = await mb(`artist/${mbid}?inc=url-rels&fmt=json`);
  const urls: string[] = (j?.relations ?? []).map((r: any) => r.url?.resource ?? '');
  return [...new Set(urls.map((u) => /discogs\.com\/artist\/(\d+)/.exec(u)?.[1]).filter(Boolean).map(Number))];
}

export async function resolve(listed: Map<string, Listed>): Promise<number> {
  const known = new Map((await selectAll<IdRow>('artist_ids?select=*')).map((r) => [r.artist_key, r]));
  // Artists no longer on any list: drop them (their signals cascade).
  const gone = [...known.keys()].filter((k) => !listed.has(k));
  for (let i = 0; i < gone.length; i += 100) await remove('artist_ids', `artist_key=in.${inList(gone.slice(i, i + 100))}`);

  const fresh = (r: IdRow | undefined, e: Listed) =>
    r && r.match_method !== 'none' && Date.now() - Date.parse(r.checked_at) < RECHECK_DAYS * 864e5 &&
    (e.appleId == null || r.apple_id === e.appleId) && (e.mbid == null || r.mbid === e.mbid);
  const todo = [...listed.values()].filter((e) => !fresh(known.get(e.key), e));
  log(`resolve: ${listed.size} listed, ${todo.length} to (re)check, ${gone.length} dropped`);

  const rows: IdRow[] = [];
  for (const e of todo) {
    const prev = known.get(e.key);
    let mbid: string | null = e.mbid ?? null, method = mbid ? 'picked' : 'none', confidence: number | null = mbid ? 1 : null;
    if (!mbid && e.appleId) { mbid = await mbidFromApple(e.appleId); if (mbid) { method = 'id-link'; confidence = 1; } }
    if (!mbid && e.titles.size) { mbid = await mbidFromTitles(e.primary, e.titles); if (mbid) { method = 'catalogue'; confidence = 0.9; } }
    if (!mbid) { const g = await mbidFromName(e.primary); if (g) { mbid = g.mbid; method = 'heuristic'; confidence = g.confidence; } }
    const discogs = mbid ? await discogsFromMbid(mbid) : [];
    // Keep Discogs IDs the monthly step found by catalogue when MusicBrainz has none.
    const keepDiscogs = !discogs.length && prev?.discogs_ids?.length ? prev.discogs_ids : discogs;
    if (method === 'none' && prev && prev.match_method !== 'none') { method = prev.match_method; confidence = prev.match_confidence; }
    rows.push({ artist_key: e.key, name: e.name, apple_id: e.appleId ?? null, mbid, discogs_ids: keepDiscogs, match_method: method, match_confidence: confidence, checked_at: new Date().toISOString() });
  }
  await upsert('artist_ids', rows, 'artist_key');
  const byMethod = rows.reduce((m: Record<string, number>, r) => ((m[r.match_method] = (m[r.match_method] ?? 0) + 1), m), {});
  log(`resolve: ${JSON.stringify(byMethod)}`);
  return rows.length;
}
