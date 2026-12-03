// The member's working list: up to ten slots (five to publish), saved list tracking, local draft persistence.
import { supabase, LIST_YEAR } from './supabase';
import { artworkAt, MIN_ALBUMS } from '../../../supabase/functions/_shared/itunes';
import { extractColors, type Lch } from './colors';
import { loadImage } from './mosaic';
import { refreshWorld } from './world';
import { reportError } from './telemetry';

/** A slot's album. Unsaved custom albums carry `custom: true` and a temporary id below CUSTOM_TEMP. */
export type Pick = { id: number; title: string; artist: string; artwork_base: string | null; colors?: Lch[] | null; custom?: boolean; mbid?: string };

export { MIN_ALBUMS };
const CUSTOM_TEMP = -1e12;
let tempSeq = 0;

export function customPick(artist: string, title: string): Pick {
  tempSeq += 1;
  return { id: CUSTOM_TEMP - Date.now() - tempSeq, title: title.trim(), artist: artist.trim(), artwork_base: null, custom: true };
}

export const SLOTS = 10;

export const draft = $state({
  slots: Array<Pick | null>(SLOTS).fill(null),
  savedIds: [] as number[],
  loaded: false,
  saving: false,
  error: '' as string,
  savedAt: null as Date | null,
});

const key = (uid: string) => `ott.draft.${uid}.${LIST_YEAR}`;

/** Picked albums in rank order; empty slots in between are skipped when publishing. */
export const picks = () => draft.slots.filter((s): s is Pick => !!s);
export const filled = () => picks().length;
export const isDirty = () => JSON.stringify(picks().map((p) => p.id)) !== JSON.stringify(draft.savedIds);
const sameAlbum = (a: Pick, b: Pick) =>
  a.id === b.id ||
  (!!a.mbid && a.mbid === b.mbid) ||
  (a.artist.toLowerCase() === b.artist.toLowerCase() && a.title.toLowerCase() === b.title.toLowerCase());

export function persist(uid: string) {
  try {
    localStorage.setItem(key(uid), JSON.stringify(draft.slots));
  } catch {
    /* ignore */
  }
}

export async function loadDraft(uid: string) {
  draft.loaded = false;
  draft.error = '';
  const { data, error } = await supabase
    .from('list_items')
    .select('rank, albums(id, title, artist, artwork_base, colors, source)')
    .eq('user_id', uid)
    .eq('year', LIST_YEAR)
    .order('rank');
  if (error) draft.error = "Couldn't load your saved list.";
  const saved = Array<Pick | null>(SLOTS).fill(null);
  for (const row of (data ?? []) as unknown as { rank: number; albums: Pick }[]) saved[row.rank - 1] = row.albums;
  draft.savedIds = saved.some(Boolean) ? saved.map((s) => s?.id ?? null).filter((x): x is number => x !== null) : [];

  let local: (Pick | null)[] | null = null;
  try {
    const raw = localStorage.getItem(key(uid));
    if (raw) local = JSON.parse(raw);
  } catch {
    local = null;
  }
  draft.slots = local && Array.isArray(local) && local.length === SLOTS ? local : saved;
  draft.loaded = true;
}

export function add(pick: Pick, at?: number) {
  if (draft.slots.some((s) => s && sameAlbum(s, pick))) return false;
  const i = at ?? draft.slots.findIndex((s) => s === null);
  if (i < 0 || i >= SLOTS) return false;
  draft.slots[i] = pick;
  return true;
}

export function remove(i: number) {
  draft.slots[i] = null;
}

export function move(from: number, to: number) {
  if (to < 0 || to >= SLOTS || from === to) return;
  const next = [...draft.slots];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item ?? null);
  draft.slots = next;
}

export async function save(uid: string) {
  if (filled() < MIN_ALBUMS || draft.saving) return;
  draft.saving = true;
  draft.error = '';
  const items = picks().map((p) =>
    p.custom ? { custom: { artist: p.artist, title: p.title } } : p.mbid && p.id < -1e11 ? { mbid: p.mbid } : { id: p.id },
  );
  const { data, error } = await supabase.functions.invoke('save-list', { body: { year: LIST_YEAR, items } });
  draft.saving = false;
  if (error) {
    let msg = 'Saving failed. Try again.';
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) msg = body.error;
    } catch {
      /* keep default */
    }
    draft.error = msg;
    reportError(`save-list: ${msg}`);
    return;
  }
  // The server's albums replace the draft: custom albums now have real ids, and
  // gaps between picks close up.
  const albums = ((data as { albums?: Pick[] })?.albums ?? []).map((a) => ({ ...a, custom: false }));
  draft.slots = [...albums, ...Array<Pick | null>(SLOTS - albums.length).fill(null)];
  draft.savedIds = albums.map((a) => a.id);
  draft.savedAt = new Date();
  refreshWorld();
  try {
    localStorage.removeItem(key(uid));
  } catch {
    /* ignore */
  }
  void fillColors(albums.filter((a) => a.artwork_base));
}

/** Computes dominant colours for albums that don't have them yet. Best effort. */
async function fillColors(albums: Pick[]) {
  const { data } = await supabase.from('albums').select('id').in('id', albums.map((a) => a.id)).is('colors', null);
  for (const { id } of data ?? []) {
    const album = albums.find((a) => a.id === id);
    if (!album) continue;
    try {
      if (!album.artwork_base) continue;
      const img = await loadImage(artworkAt(album.artwork_base, 100));
      const colors = extractColors(img);
      if (colors.length) await supabase.rpc('update_album_colors', { p_album_id: id, p_colors: colors });
    } catch {
      /* colours are decoration; skip failures */
    }
  }
}
