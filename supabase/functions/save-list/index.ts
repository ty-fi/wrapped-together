// POST { year, items: ({ id } | { mbid } | { custom: { artist, title } })[5..10] } with the
// user's access token. (The older { album_ids } payload is still accepted.)
//
// 1. Apple Music albums are verified with the iTunes Lookup API; custom albums are
//    found or created by normalised artist + title.
// 2. The list is replaced in one transaction (public.replace_list).
// 3. In the background, new artists are looked up in the WXYC semantic index
//    (https://github.com/WXYC/semantic-index) for artist-level taste similarity.
// See docs/ARCHITECTURE.md §4.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { isAlbum, toAlbumRow, validateItems, type ItunesCollection, type ListItem } from '../_shared/itunes.ts';
import { artistKey, lookupArtist } from '../_shared/wxyc.ts';
import { MB_API, caaBase, creditName, mbDate, mbUrl, type MbReleaseGroup } from '../_shared/musicbrainz.ts';

// MusicBrainz asks for an identifying User-Agent and at most one request a second.
const MB_UA = 'WrappedTogether/1.0 ( https://wrapped-together.pages.dev )';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function verifyMusicBrainz(mbid: string): Promise<{ title: string; artist: string; date: string | null; art: string | null } | null> {
  // MusicBrainz answers 503 when we exceed ~1 request/second (searches share our IP): back off and retry.
  let res: Response | null = null;
  for (const wait of [0, 1200, 2500]) {
    if (wait) await sleep(wait);
    res = await fetch(`${MB_API}/release-group/${mbid}?fmt=json&inc=artist-credits`, { headers: { 'User-Agent': MB_UA } });
    if (res.status !== 503) break;
  }
  if (!res) throw new Error('musicbrainz unreachable');
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`musicbrainz ${res.status}`);
  const rg = (await res.json()) as MbReleaseGroup;
  const head = await fetch(`https://coverartarchive.org/release-group/${mbid}/front-250`, { method: 'HEAD', redirect: 'manual' });
  const hasArt = head.status < 400; // 307 to archive.org when there is a front cover
  return { title: rg.title, artist: creditName(rg) || 'Unknown artist', date: mbDate(rg['first-release-date']), art: hasArt ? caaBase(mbid) : null };
}

const LIST_YEAR = 2026;
const WXYC_STALE_DAYS = 30; // matched artists: refresh neighbours monthly
const WXYC_RETRY_DAYS = 1; // unmatched artists: retry daily (matching improves; WXYC grows nightly)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Album = { id: number; title: string; artist: string; artwork_base: string | null; source: 'apple' | 'custom' | 'musicbrainz'; external_id: string | null };

async function refreshWxyc(artists: string[]) {
  const keys = [...new Set(artists.map(artistKey))];
  const { data: known } = await admin
    .from('artist_wxyc')
    .select('artist_key, wxyc_id, fetched_at')
    .in('artist_key', keys);
  const fresh = new Set(
    (known ?? [])
      .filter((r) => Date.now() - new Date(r.fetched_at).getTime() < (r.wxyc_id ? WXYC_STALE_DAYS : WXYC_RETRY_DAYS) * 864e5)
      .map((r) => r.artist_key),
  );
  for (const name of artists) {
    const key = artistKey(name);
    if (fresh.has(key)) continue;
    fresh.add(key);
    try {
      const row = await lookupArtist(name, AbortSignal.timeout(8000));
      await admin.from('artist_wxyc').upsert({ ...row, fetched_at: new Date().toISOString() });
    } catch (e) {
      console.warn('wxyc lookup failed', name, e); // similarity is a bonus; never fail the save
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'Sign in first.' });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return reply(401, { error: 'Sign in first.' });

  let body: { year?: unknown; items?: unknown; album_ids?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'Body must be JSON.' });
  }
  if (body.year !== LIST_YEAR) return reply(400, { error: `Lists are for ${LIST_YEAR}.` });
  const rawItems = body.items ?? (Array.isArray(body.album_ids) ? body.album_ids.map((id) => ({ id })) : undefined);
  const invalid = validateItems(rawItems);
  if (invalid) return reply(400, { error: invalid });
  const items = rawItems as ListItem[];

  // 1a. Verify Apple Music albums.
  const appleIds = items.flatMap((it) => ('id' in it && it.id > 0 ? [it.id] : []));
  // Negative ids are albums already saved here (custom or MusicBrainz): they must exist.
  const knownIds = items.flatMap((it) => ('id' in it && it.id < 0 ? [it.id] : []));
  if (knownIds.length) {
    const { data } = await admin.from('albums').select('id').in('id', knownIds);
    const have = new Set((data ?? []).map((r) => r.id));
    const unknown = knownIds.filter((id) => !have.has(id));
    if (unknown.length) return reply(422, { error: "Some albums on the list don't exist any more.", missing: unknown });
  }
  const found = new Map<number, ItunesCollection>();
  if (appleIds.length) {
    try {
      const res = await fetch(`https://itunes.apple.com/lookup?id=${appleIds.join(',')}&country=US`);
      if (!res.ok) throw new Error(`iTunes ${res.status}`);
      for (const r of ((await res.json()).results ?? []).filter(isAlbum)) found.set(r.collectionId, r);
    } catch (e) {
      console.error('itunes lookup failed', e);
      return reply(502, { error: "Couldn't reach Apple Music to check the albums. Try again in a minute." });
    }
    const missing = appleIds.filter((id) => !found.has(id));
    if (missing.length) return reply(422, { error: "Some albums couldn't be found on Apple Music.", missing });
    const rows = appleIds.map((id) => ({ ...toAlbumRow(found.get(id)!), fetched_at: new Date().toISOString() }));
    const { error } = await admin.from('albums').upsert(rows, { onConflict: 'id' });
    if (error) {
      console.error('album upsert failed', error);
      return reply(500, { error: 'Saving failed. Try again.' });
    }
  }

  // 1b. Custom albums: find or create.
  const ids: number[] = [];
  let mbCalls = 0;
  for (const it of items) {
    if ('id' in it) {
      ids.push(it.id);
      continue;
    }
    if ('mbid' in it) {
      if (mbCalls++) await sleep(1100);
      let mb;
      try {
        mb = await verifyMusicBrainz(it.mbid);
      } catch (e) {
        console.error('musicbrainz lookup failed', e);
        return reply(502, { error: "Couldn't reach MusicBrainz to check an album. Try again in a minute." });
      }
      if (!mb) return reply(422, { error: "An album couldn't be found on MusicBrainz.", missing: [it.mbid] });
      const { data, error } = await admin.rpc('upsert_external_album', {
        p_source: 'musicbrainz', p_external_id: it.mbid, p_title: mb.title, p_artist: mb.artist,
        p_release_date: mb.date, p_artwork_base: mb.art, p_url: mbUrl(it.mbid),
      });
      if (error || typeof data !== 'number') {
        console.error('musicbrainz album failed', error);
        return reply(500, { error: 'Saving an album failed. Try again.' });
      }
      ids.push(data);
      continue;
    }
    const { data, error } = await admin.rpc('upsert_custom_album', {
      p_user: auth.user.id,
      p_artist: it.custom.artist,
      p_title: it.custom.title,
    });
    if (error || typeof data !== 'number') {
      console.error('custom album failed', error);
      return reply(500, { error: 'Saving a custom album failed. Try again.' });
    }
    ids.push(data);
  }
  if (new Set(ids).size !== ids.length) return reply(400, { error: 'The same album is on the list twice.' });

  // 2. Replace the list.
  const { error: listError } = await admin.rpc('replace_list', { p_user: auth.user.id, p_year: LIST_YEAR, p_album_ids: ids });
  if (listError) {
    if (listError.code === '53400') return reply(429, { error: 'Too many saves this hour. Try again later.' });
    if (listError.code === 'P0002') return reply(403, { error: 'Pick a handle before saving a list.' });
    console.error('replace_list failed', listError);
    return reply(500, { error: 'Saving failed. Try again.' });
  }

  const { data: albums } = await admin.from('albums').select('id, title, artist, artwork_base, source, external_id').in('id', ids);
  const byId = new Map((albums as Album[] | null ?? []).map((a) => [a.id, a]));
  const saved = ids.map((id) => byId.get(id)).filter((a): a is Album => !!a);

  // 3. WXYC lookups after responding.
  const pending = refreshWxyc(saved.map((a) => a.artist));
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(pending);
  else await pending;

  return reply(200, { ok: true, albums: saved });
});
