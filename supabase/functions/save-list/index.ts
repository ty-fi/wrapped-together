// POST { year, kind?: 'albums'|'songs'|'artists', items: Item[5..10] } with the
// user's access token. Item: { id } (Apple id, or a negative id already saved
// here) | { mbid } | { custom: { artist, title } } (albums, songs) | { custom: { name } } (artists).
// The older { album_ids } payload is still accepted (albums).
//
// 1. Apple entries are verified with the iTunes Lookup API; MusicBrainz entries
//    against MusicBrainz; hand-added entries are found or created by normalised text.
// 2. The list is replaced in one transaction (public.replace_list_kind).
// 3. In the background, artists are looked up in the WXYC semantic index
//    (https://github.com/WXYC/semantic-index) for artist-level taste similarity.
// See docs/ARCHITECTURE.md §4.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import {
  LIST_KINDS, isAlbum, isArtist, isSong, toAlbumRow, toArtistRow, toTrackRow, validateItems, artworkBase,
  type ItunesArtist, type ItunesCollection, type ItunesTrack, type ListItem, type ListKind,
} from '../_shared/itunes.ts';
import { artistKey, lookupArtist } from '../_shared/wxyc.ts';
import { MB_API, caaBase, creditName, mbDate, type MbArtist, type MbRecording, type MbReleaseGroup } from '../_shared/musicbrainz.ts';

const LIST_YEAR = 2026;
const WXYC_STALE_DAYS = 30; // matched artists: refresh neighbours monthly
const WXYC_RETRY_DAYS = 1; // unmatched artists: retry daily
const MB_UA = 'WrappedTogether/1.0 ( https://wrapped-together.pages.dev )';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** One shape for every kind in the response: artists use `title` for the name. */
type Entry = { id: number; title: string; artist: string; artwork_base: string | null; source: string; external_id: string | null };

const NOUN: Record<ListKind, string> = { albums: 'album', songs: 'song', artists: 'artist' };
const TABLE: Record<ListKind, 'albums' | 'tracks' | 'artists'> = { albums: 'albums', songs: 'tracks', artists: 'artists' };

// --- MusicBrainz -----------------------------------------------------------

async function mbFetch(path: string): Promise<Response> {
  // MusicBrainz answers 503 when we exceed ~1 request/second (searches share our IP): back off and retry.
  let res: Response | null = null;
  for (const wait of [0, 1200, 2500]) {
    if (wait) await sleep(wait);
    res = await fetch(`${MB_API}/${path}`, { headers: { 'User-Agent': MB_UA, Accept: 'application/json' } });
    if (res.status !== 503) break;
  }
  if (!res) throw new Error('musicbrainz unreachable');
  return res;
}

async function hasFrontCover(rg: string): Promise<boolean> {
  const head = await fetch(`https://coverartarchive.org/release-group/${rg}/front-250`, { method: 'HEAD', redirect: 'manual' });
  return head.status < 400; // 307 to archive.org when there is a front cover
}

/** Verifies one MusicBrainz entry and stores it; returns our id, or null if MusicBrainz doesn't know it. */
async function saveMusicBrainz(kind: ListKind, mbid: string): Promise<number | null> {
  const url = (type: string) => `https://musicbrainz.org/${type}/${mbid}`;
  if (kind === 'albums') {
    const res = await mbFetch(`release-group/${mbid}?fmt=json&inc=artist-credits`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`musicbrainz ${res.status}`);
    const rg = (await res.json()) as MbReleaseGroup;
    const { data, error } = await admin.rpc('upsert_external_album', {
      p_source: 'musicbrainz', p_external_id: mbid, p_title: rg.title, p_artist: creditName(rg) || 'Unknown artist',
      p_release_date: mbDate(rg['first-release-date']), p_artwork_base: (await hasFrontCover(mbid)) ? caaBase(mbid) : null, p_url: url('release-group'),
    });
    if (error) throw error;
    return data as number;
  }
  if (kind === 'songs') {
    const res = await mbFetch(`recording/${mbid}?fmt=json&inc=artist-credits+releases+release-groups`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`musicbrainz ${res.status}`);
    const r = (await res.json()) as MbRecording;
    const rel = r.releases?.find((x) => ['Album', 'EP'].includes(x['release-group']?.['primary-type'] ?? '')) ?? r.releases?.[0];
    const rg = rel?.['release-group']?.id;
    const { data, error } = await admin.rpc('upsert_mb_track', {
      p_mbid: mbid, p_title: r.title, p_artist: creditName(r as MbReleaseGroup) || 'Unknown artist', p_album: rel?.title ?? null,
      p_date: mbDate(r['first-release-date']), p_art: rg && (await hasFrontCover(rg)) ? caaBase(rg) : null, p_url: url('recording'),
    });
    if (error) throw error;
    return data as number;
  }
  const res = await mbFetch(`artist/${mbid}?fmt=json`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`musicbrainz ${res.status}`);
  const a = (await res.json()) as MbArtist;
  const { data, error } = await admin.rpc('upsert_mb_artist', { p_mbid: mbid, p_name: a.name, p_art: null, p_url: url('artist') });
  if (error) throw error;
  return data as number;
}

// --- Apple -------------------------------------------------------------------

/** Verifies Apple ids and upserts their rows. Returns the ids Apple didn't recognise. */
async function saveApple(kind: ListKind, ids: number[]): Promise<number[]> {
  const res = await fetch(`https://itunes.apple.com/lookup?id=${ids.join(',')}&country=US`);
  if (!res.ok) throw new Error(`iTunes ${res.status}`);
  const results = ((await res.json()).results ?? []) as Record<string, unknown>[];
  const now = new Date().toISOString();
  let rows: Record<string, unknown>[] = [];
  let found: number[] = [];
  if (kind === 'albums') {
    const hits = results.filter(isAlbum) as ItunesCollection[];
    found = hits.map((r) => r.collectionId);
    rows = hits.map((r) => ({ ...toAlbumRow(r), fetched_at: now }));
  } else if (kind === 'songs') {
    const hits = results.filter(isSong) as ItunesTrack[];
    found = hits.map((r) => r.trackId);
    rows = hits.map((r) => ({ ...toTrackRow(r), source: 'apple', fetched_at: now }));
  } else {
    const hits = results.filter(isArtist) as ItunesArtist[];
    found = hits.map((r) => r.artistId);
    // Artists have no photos here: use their top album's cover, one batched lookup.
    const art = new Map<number, string>();
    try {
      const albums = await fetch(`https://itunes.apple.com/lookup?id=${found.join(',')}&entity=album&limit=1&country=US`);
      for (const r of ((await albums.json()).results ?? []) as ItunesCollection[] & { artistId?: number }[]) {
        const row = r as unknown as ItunesCollection & { artistId: number };
        if (isAlbum(row) && row.artworkUrl100 && !art.has(row.artistId)) art.set(row.artistId, artworkBase(row.artworkUrl100));
      }
    } catch {
      /* covers are decoration; artists still save */
    }
    rows = hits.map((r) => ({ ...toArtistRow(r, art.get(r.artistId) ?? null), source: 'apple', fetched_at: now }));
  }
  if (rows.length) {
    const { error } = await admin.from(TABLE[kind]).upsert(rows, { onConflict: 'id' });
    if (error) throw error;
  }
  return ids.filter((id) => !found.includes(id));
}

// --- WXYC ----------------------------------------------------------------

async function refreshWxyc(artists: string[]) {
  const names = [...new Set(artists.filter(Boolean))];
  const { data: known } = await admin.from('artist_wxyc').select('artist_key, wxyc_id, fetched_at').in('artist_key', names.map(artistKey));
  const fresh = new Set(
    (known ?? [])
      .filter((r) => Date.now() - new Date(r.fetched_at).getTime() < (r.wxyc_id ? WXYC_STALE_DAYS : WXYC_RETRY_DAYS) * 864e5)
      .map((r) => r.artist_key),
  );
  for (const name of names) {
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

// --- Handler -----------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'Sign in first.' });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return reply(401, { error: 'Sign in first.' });

  let body: { year?: unknown; kind?: unknown; items?: unknown; album_ids?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'Body must be JSON.' });
  }
  if (body.year !== LIST_YEAR) return reply(400, { error: `Lists are for ${LIST_YEAR}.` });
  const kind = (body.kind ?? 'albums') as ListKind;
  if (!LIST_KINDS.includes(kind)) return reply(400, { error: 'Unknown list kind.' });
  const rawItems = body.items ?? (Array.isArray(body.album_ids) ? body.album_ids.map((id) => ({ id })) : undefined);
  const invalid = validateItems(rawItems, kind);
  if (invalid) return reply(400, { error: invalid });
  const items = rawItems as ListItem[];
  const noun = NOUN[kind];

  // Negative ids are entries already saved here (hand-added or MusicBrainz): they must exist.
  const knownIds = items.flatMap((it) => ('id' in it && it.id < 0 ? [it.id] : []));
  if (knownIds.length) {
    const { data } = await admin.from(TABLE[kind]).select('id').in('id', knownIds);
    const have = new Set((data ?? []).map((r) => r.id));
    const unknown = knownIds.filter((id) => !have.has(id));
    if (unknown.length) return reply(422, { error: `Some ${noun}s on the list don't exist any more.`, missing: unknown });
  }

  // Apple ids: one batched lookup.
  const appleIds = items.flatMap((it) => ('id' in it && it.id > 0 ? [it.id] : []));
  if (appleIds.length) {
    try {
      const missing = await saveApple(kind, appleIds);
      if (missing.length) return reply(422, { error: `Some ${noun}s couldn't be found on Apple Music.`, missing });
    } catch (e) {
      console.error('apple save failed', e);
      return reply(502, { error: `Couldn't reach Apple Music to check the ${noun}s. Try again in a minute.` });
    }
  }

  // MusicBrainz and hand-added entries, in list order.
  const ids: number[] = [];
  let mbCalls = 0;
  for (const it of items) {
    if ('id' in it) {
      ids.push(it.id);
      continue;
    }
    if ('mbid' in it) {
      if (mbCalls++) await sleep(1100);
      let id: number | null;
      try {
        id = await saveMusicBrainz(kind, it.mbid);
      } catch (e) {
        console.error('musicbrainz save failed', e);
        return reply(502, { error: `Couldn't reach MusicBrainz to check a ${noun}. Try again in a minute.` });
      }
      if (id === null) return reply(422, { error: `A ${noun} couldn't be found on MusicBrainz.`, missing: [it.mbid] });
      ids.push(id);
      continue;
    }
    const custom = it.custom as { artist?: string; title?: string; name?: string };
    const { data, error } =
      kind === 'albums'
        ? await admin.rpc('upsert_custom_album', { p_user: auth.user.id, p_artist: custom.artist, p_title: custom.title })
        : kind === 'songs'
          ? await admin.rpc('upsert_custom_track', { p_user: auth.user.id, p_artist: custom.artist, p_title: custom.title })
          : await admin.rpc('upsert_custom_artist', { p_user: auth.user.id, p_name: custom.name });
    if (error || typeof data !== 'number') {
      console.error('hand-added entry failed', error);
      return reply(500, { error: `Saving a hand-added ${noun} failed. Try again.` });
    }
    ids.push(data);
  }
  if (new Set(ids).size !== ids.length) return reply(400, { error: `The same ${noun} is on the list twice.` });

  const { error: listError } = await admin.rpc('replace_list_kind', { p_user: auth.user.id, p_year: LIST_YEAR, p_kind: kind, p_ids: ids });
  if (listError) {
    if (listError.code === '53400') return reply(429, { error: 'Too many saves this hour. Try again later.' });
    if (listError.code === 'P0002') return reply(403, { error: 'Pick a handle before saving a list.' });
    console.error('replace_list_kind failed', listError);
    return reply(500, { error: 'Saving failed. Try again.' });
  }

  // Read back what was saved, in one shape for every kind.
  const cols = kind === 'artists' ? 'id, title:name, artwork_base, source, external_id' : 'id, title, artist, artwork_base, source, external_id';
  const { data: rows } = await admin.from(TABLE[kind]).select(cols).in('id', ids);
  const byId = new Map(((rows ?? []) as unknown as Entry[]).map((r) => [r.id, { ...r, artist: r.artist ?? '' }]));
  const entries = ids.map((id) => byId.get(id)).filter((e): e is Entry => !!e);

  // WXYC lookups after responding: artists are artists; albums and songs bring their artist.
  const pending = refreshWxyc(entries.map((e) => (kind === 'artists' ? e.title : e.artist)));
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(pending);
  else await pending;

  return reply(200, { ok: true, kind, entries, ...(kind === 'albums' ? { albums: entries } : {}) });
});
