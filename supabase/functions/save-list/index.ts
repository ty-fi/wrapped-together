// POST { year, album_ids: number[10] } with the user's access token.
// Verifies every id against the iTunes Lookup API, upserts canonical album rows,
// then replaces the user's list in one transaction (public.replace_list).
// See docs/ARCHITECTURE.md §4.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { isAlbum, toAlbumRow, validateAlbumIds, type ItunesCollection } from '../_shared/itunes.ts';

const LIST_YEAR = 2026;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'Sign in first.' });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return reply(401, { error: 'Sign in first.' });

  let body: { year?: unknown; album_ids?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'Body must be JSON.' });
  }
  if (body.year !== LIST_YEAR) return reply(400, { error: `Lists are for ${LIST_YEAR}.` });
  const invalid = validateAlbumIds(body.album_ids);
  if (invalid) return reply(400, { error: invalid });
  const ids = body.album_ids as number[];

  let results: ItunesCollection[];
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${ids.join(',')}&country=US`);
    if (!res.ok) throw new Error(`iTunes ${res.status}`);
    results = ((await res.json()).results ?? []).filter(isAlbum);
  } catch (e) {
    console.error('itunes lookup failed', e);
    return reply(502, { error: "Couldn't reach Apple Music to check the albums. Try again in a minute." });
  }

  const found = new Map(results.map((r) => [r.collectionId, r]));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length) return reply(422, { error: "Some albums couldn't be found on Apple Music.", missing });

  const rows = ids.map((id) => toAlbumRow(found.get(id)!));
  const { error: upsertError } = await admin
    .from('albums')
    .upsert(rows.map((r) => ({ ...r, fetched_at: new Date().toISOString() })), { onConflict: 'id' });
  if (upsertError) {
    console.error('album upsert failed', upsertError);
    return reply(500, { error: 'Saving failed. Try again.' });
  }

  const { error: listError } = await admin.rpc('replace_list', {
    p_user: auth.user.id,
    p_year: LIST_YEAR,
    p_album_ids: ids,
  });
  if (listError) {
    if (listError.code === '53400') return reply(429, { error: 'Too many saves this hour. Try again later.' });
    if (listError.code === 'P0002') return reply(403, { error: 'Pick a handle before saving a list.' });
    console.error('replace_list failed', listError);
    return reply(500, { error: 'Saving failed. Try again.' });
  }

  return reply(200, { ok: true, albums: rows });
});
