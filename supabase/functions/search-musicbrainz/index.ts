// GET ?q=…&type=release-group|recording|artist → MusicBrainz search, proxied so
// requests carry an identifying User-Agent (MusicBrainz throttles anonymous
// browser requests hard). Results are trimmed and cached for ten minutes.

import { MB_API, buildQuery, shapeSearch, type MbSearchType } from '../_shared/musicbrainz.ts';

const UA = 'WrappedTogether/1.0 ( https://wrapped-together.pages.dev )';
const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; body: string }>();
const TYPES: MbSearchType[] = ['release-group', 'recording', 'artist'];

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};
const json = (body: string, extra: Record<string, string> = {}, status = 200) =>
  new Response(body, { status, headers: { ...cors, 'Content-Type': 'application/json', ...extra } });

async function search(q: string, type: MbSearchType): Promise<Response> {
  const url = `${MB_API}/${type}/?query=${encodeURIComponent(buildQuery(q, type))}&fmt=json&limit=25`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.status !== 503) return res;
    await new Promise((r) => setTimeout(r, 1100)); // busy: wait out the 1 req/s window once
  }
  return new Response(null, { status: 503 });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const params = new URL(req.url).searchParams;
  const q = (params.get('q') ?? '').trim().toLowerCase().slice(0, 120);
  const type = (TYPES.includes(params.get('type') as MbSearchType) ? params.get('type') : 'release-group') as MbSearchType;
  if (q.length < 2) return json('[]');

  const key = `${type}|${q}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return json(hit.body, { 'X-Cache': 'hit' });

  const res = await search(q, type);
  if (!res.ok) return json(JSON.stringify({ error: 'MusicBrainz is busy. Try again in a moment.' }), {}, 502);
  const body = JSON.stringify(shapeSearch(type, await res.json()));
  if (cache.size > 2000) cache.clear();
  cache.set(key, { at: Date.now(), body });
  return json(body, { 'Cache-Control': 'public, max-age=600' });
});
