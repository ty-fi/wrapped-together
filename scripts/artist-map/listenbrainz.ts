// Step 2: similar artists from ListenBrainz (who listeners play in the same sessions),
// for every resolved artist, refreshed after 30 days. Spaced politely; the endpoint is a "labs" API.
import { log, selectAll, sleep, upsert } from './common.ts';

const ALGO = 'session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30';
const REFRESH_DAYS = 30;

export async function listenbrainz(): Promise<number> {
  const ids = await selectAll<{ artist_key: string; mbid: string | null }>('artist_ids?select=artist_key,mbid&mbid=not.is.null');
  const sig = new Map((await selectAll<{ artist_key: string; lb_fetched_at: string | null }>('artist_signals?select=artist_key,lb_fetched_at')).map((r) => [r.artist_key, r.lb_fetched_at]));
  const todo = ids.filter((r) => { const t = sig.get(r.artist_key); return !t || Date.now() - Date.parse(t) > REFRESH_DAYS * 864e5; });
  log(`listenbrainz: ${todo.length} of ${ids.length} to fetch`);
  const rows: object[] = [];
  for (const r of todo) {
    await sleep(400);
    const res = await fetch(`https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids=${r.mbid}&algorithm=${ALGO}`);
    if (!res.ok) { log(`listenbrainz: ${r.artist_key} ${res.status}`); continue; }
    const data = (await res.json()) as { name?: string; score?: number }[];
    const neighbours = (Array.isArray(data) ? data : []).filter((n) => n.name).map((n) => ({ name: n.name!, score: n.score ?? 0 }));
    rows.push({ artist_key: r.artist_key, lb_neighbours: neighbours, lb_fetched_at: new Date().toISOString() });
    if (rows.length >= 100) { await upsert('artist_signals', rows.splice(0), 'artist_key'); }
  }
  await upsert('artist_signals', rows, 'artist_key');
  return todo.length;
}
