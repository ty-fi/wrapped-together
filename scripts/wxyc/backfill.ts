// Re-match every artist on any list against the WXYC semantic index, using the same
// lookup as the save-list function, and print SQL upserts. Reads only public data.
//
//   node scripts/wxyc/backfill.ts > /tmp/wxyc.sql      (Node 22.6+ runs .ts directly)
//   supabase db query --remote --yes -f /tmp/wxyc.sql
import { lookupArtist } from '../../supabase/functions/_shared/wxyc.ts';

const env = await import('node:fs').then((fs) => fs.readFileSync(new URL('../../web/.env.production', import.meta.url), 'utf8'));
const url = /VITE_SUPABASE_URL=(.+)/.exec(env)![1]!.trim();
const key = /VITE_SUPABASE_ANON_KEY=(.+)/.exec(env)![1]!.trim();
const rows = (await (await fetch(`${url}/rest/v1/albums?select=artist`, { headers: { apikey: key } })).json()) as { artist: string }[];
const names = [...new Set(rows.map((r) => r.artist))].sort();

const lit = (v: unknown) => (v == null ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const out = ['begin;'];
let matched = 0, fuzzy = 0;
for (const name of names) {
  const r = await lookupArtist(name);
  if (r.wxyc_id) matched++;
  if (r.match_score != null && r.match_score < 1) {
    fuzzy++;
    console.error(`fuzzy ${r.match_score}: "${name}" → "${r.name}"`);
  }
  out.push(
    `insert into public.artist_wxyc (artist_key, wxyc_id, name, community, neighbors, match_score, fetched_at) values (` +
      `${lit(r.artist_key)}, ${lit(r.wxyc_id)}, ${lit(r.name)}, ${lit(r.community)}, ${lit(JSON.stringify(r.neighbors))}::jsonb, ${lit(r.match_score)}, now()) ` +
      `on conflict (artist_key) do update set wxyc_id = excluded.wxyc_id, name = excluded.name, community = excluded.community, ` +
      `neighbors = excluded.neighbors, match_score = excluded.match_score, fetched_at = excluded.fetched_at;`,
  );
}
out.push('commit;');
console.log(out.join('\n'));
console.error(`${matched}/${names.length} matched (${fuzzy} fuzzy)`);
