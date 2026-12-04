// Every artist on a published list this year, keyed the way the site keys them,
// with what we know: titles listed under them, and IDs from how they were picked.
import { LIST_YEAR, primary, selectAll, siteKey } from './common.ts';

export type Listed = { key: string; name: string; primary: string; titles: Set<string>; appleId?: number; mbid?: string };

type Row = {
  albums: { title: string; artist: string } | null;
  tracks: { album_title: string | null; artist: string } | null;
  artists: { id: number; name: string; source: string; external_id: string | null } | null;
};

export async function listedArtists(): Promise<Map<string, Listed>> {
  const rows = await selectAll<Row>(`list_items?year=eq.${LIST_YEAR}&select=albums(title,artist),tracks(album_title,artist),artists(id,name,source,external_id)`);
  const out = new Map<string, Listed>();
  const get = (name: string) => {
    const key = siteKey(name);
    let e = out.get(key);
    if (!e) out.set(key, (e = { key, name, primary: primary(name), titles: new Set() }));
    return e;
  };
  for (const r of rows) {
    if (r.albums) get(r.albums.artist).titles.add(r.albums.title);
    if (r.tracks) { const e = get(r.tracks.artist); if (r.tracks.album_title) e.titles.add(r.tracks.album_title); }
    if (r.artists) {
      const e = get(r.artists.name);
      if (r.artists.source === 'apple' && r.artists.id > 0) e.appleId = r.artists.id;
      if (r.artists.source === 'musicbrainz' && r.artists.external_id) e.mbid = r.artists.external_id;
    }
  }
  return out;
}
