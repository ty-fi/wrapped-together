// GET ?q=… → MusicBrainz release-group search, proxied so requests carry an
// identifying User-Agent (MusicBrainz throttles anonymous browser requests hard).
// Results are trimmed, filtered to albums and EPs, and cached for ten minutes.

import { MB_API, buildQuery, creditName, isListable, type MbReleaseGroup } from '../_shared/musicbrainz.ts';

const UA = 'WrappedTogether/1.0 ( https://wrapped-together.pages.dev )';
const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; body: string }>();

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

async function search(q: string): Promise<Response> {
  const url = `${MB_API}/release-group/?query=${encodeURIComponent(buildQuery(q))}&fmt=json&limit=25`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.status !== 503) return res;
    await new Promise((r) => setTimeout(r, 1100)); // busy: wait out the 1 req/s window once
  }
  return new Response(null, { status: 503 });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 120);
  if (q.length < 2) return new Response('[]', { headers: { ...cors, 'Content-Type': 'application/json' } });

  const hit = cache.get(q);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return new Response(hit.body, { headers: { ...cors, 'Content-Type': 'application/json', 'X-Cache': 'hit' } });
  }
  const res = await search(q);
  if (!res.ok) {
    return new Response(JSON.stringify({ error: 'MusicBrainz is busy. Try again in a moment.' }), {
      status: 502,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
  const json = (await res.json()) as { 'release-groups'?: MbReleaseGroup[] };
  const body = JSON.stringify(
    (json['release-groups'] ?? [])
      .filter((rg) => isListable(rg) && (rg.score ?? 0) >= 50)
      .map((rg) => ({ mbid: rg.id, title: rg.title, artist: creditName(rg), date: rg['first-release-date'] ?? null })),
  );
  if (cache.size > 2000) cache.clear();
  cache.set(q, { at: Date.now(), body });
  return new Response(body, { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600' } });
});
