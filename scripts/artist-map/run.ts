// Artist map pipeline. Usage: node scripts/artist-map/run.ts daily|monthly
//   daily:   resolve new artists, fetch ListenBrainz for new/stale ones, rescore
//   monthly: the same plus the Discogs dumps (styles, labels, credits)
// See docs/ARTIST_MAP.md. Needs SUPABASE_SERVICE_ROLE_KEY.
import { insertReturning, log, update } from './common.ts';
import { discogs } from './discogs.ts';
import { listedArtists } from './listed.ts';
import { listenbrainz } from './listenbrainz.ts';
import { resolve } from './resolve.ts';
import { score } from './score.ts';

const kind = process.argv[2];
if (kind !== 'daily' && kind !== 'monthly') { console.error('usage: run.ts daily|monthly'); process.exit(2); }
const run = await insertReturning<{ id: number }>('artist_map_runs', { kind });
try {
  const listed = await listedArtists();
  log(`${kind}: ${listed.size} listed artists`);
  await resolve(listed);
  await listenbrainz();
  let note: string | null = null;
  if (kind === 'monthly') {
    // A Discogs failure (e.g. the dumps site refusing this machine) shouldn't stop the rest:
    // score with ListenBrainz and whatever Discogs data is already stored, and say so.
    try { await discogs(); } catch (e) { note = `discogs skipped: ${(e as Error).message}`; log(note); }
  }
  const pairs = await score(listed, run.id);
  await update('artist_map_runs', `id=eq.${run.id}`, { ok: true, artists: listed.size, pairs, note });
  log('done');
} catch (e) {
  await update('artist_map_runs', `id=eq.${run.id}`, { ok: false, note: String((e as Error).stack ?? e).slice(0, 2000) });
  console.error(e);
  process.exit(1);
}
