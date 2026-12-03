// GET /api/musicbrainz?q=…&type=release-group|recording|artist
// MusicBrainz search, proxied so requests carry an identifying User-Agent
// (browsers can't set one, and MusicBrainz throttles anonymous requests). Its
// limit is about 1 request/second per address and Cloudflare's addresses are
// shared, so "busy" (503) answers are retried twice. Results are cached at the
// edge for ten minutes, shared by every visitor.
import { MB_API, buildQuery, shapeSearch, type MbSearchType } from '../../../supabase/functions/_shared/musicbrainz';

const UA = 'WrappedTogether/1.0 ( https://wrapped-together.pages.dev )';
const TTL_S = 600;
const TYPES: MbSearchType[] = ['release-group', 'recording', 'artist'];
const RETRY_MS = [0, 1100, 2200];

const headers = (extra: Record<string, string> = {}) => ({
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  ...extra,
});

export const onRequestOptions: PagesFunction = () =>
  new Response(null, { headers: headers({ 'Access-Control-Allow-Methods': 'GET, OPTIONS' }) });

export const onRequestGet: PagesFunction = async ({ request, waitUntil }) => {
  const params = new URL(request.url).searchParams;
  const q = (params.get('q') ?? '').trim().toLowerCase().slice(0, 120);
  const raw = params.get('type') as MbSearchType;
  const type: MbSearchType = TYPES.includes(raw) ? raw : 'release-group';
  if (q.length < 2) return new Response('[]', { headers: headers() });

  // Normalised cache key, so "Big Thief" and "big thief " share one entry.
  const key = new Request(`https://mb-cache.internal/${type}?q=${encodeURIComponent(q)}`);
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return new Response(hit.body, { headers: headers({ 'X-Cache': 'hit' }) });

  const url = `${MB_API}/${type}/?query=${encodeURIComponent(buildQuery(q, type))}&fmt=json&limit=25`;
  let res: Response | null = null;
  let attempts = 0;
  for (const wait of RETRY_MS) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    attempts++;
    res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.status !== 503) break;
  }
  const diag = { 'X-Attempts': String(attempts) };
  if (!res || !res.ok) {
    return new Response(JSON.stringify({ error: 'MusicBrainz is busy. Try again in a moment.' }), { status: 502, headers: headers(diag) });
  }
  const body = JSON.stringify(shapeSearch(type, await res.json()));
  waitUntil(cache.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${TTL_S}` } })));
  return new Response(body, { headers: headers({ ...diag, 'Cache-Control': `public, max-age=${TTL_S}` }) });
};
