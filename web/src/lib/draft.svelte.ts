// The member's working list: ten slots, saved list tracking, local draft persistence.
import { supabase, LIST_YEAR } from './supabase';
import { artworkAt } from '../../../supabase/functions/_shared/itunes';
import { extractColors, type Lch } from './colors';
import { loadImage } from './mosaic';
import { refreshWorld } from './world';

export type Pick = { id: number; title: string; artist: string; artwork_base: string; colors?: Lch[] | null };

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

export const ids = () => draft.slots.map((s) => s?.id ?? null);
export const filled = () => draft.slots.filter(Boolean).length;
export const isDirty = () => JSON.stringify(ids()) !== JSON.stringify(draft.savedIds.length ? draft.savedIds : Array(SLOTS).fill(null));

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
    .select('rank, albums(id, title, artist, artwork_base, colors)')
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
  if (draft.slots.some((s) => s?.id === pick.id)) return false;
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
  if (filled() !== SLOTS || draft.saving) return;
  draft.saving = true;
  draft.error = '';
  const album_ids = draft.slots.map((s) => s!.id);
  const { data, error } = await supabase.functions.invoke('save-list', { body: { year: LIST_YEAR, album_ids } });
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
    return;
  }
  draft.savedIds = album_ids;
  draft.savedAt = new Date();
  refreshWorld();
  try {
    localStorage.removeItem(key(uid));
  } catch {
    /* ignore */
  }
  void fillColors((data as { albums?: Pick[] })?.albums ?? []);
}

/** Computes dominant colours for albums that don't have them yet. Best effort. */
async function fillColors(albums: Pick[]) {
  const { data } = await supabase.from('albums').select('id').in('id', albums.map((a) => a.id)).is('colors', null);
  for (const { id } of data ?? []) {
    const album = albums.find((a) => a.id === id);
    if (!album) continue;
    try {
      const img = await loadImage(artworkAt(album.artwork_base, 100));
      const colors = extractColors(img);
      if (colors.length) await supabase.rpc('update_album_colors', { p_album_id: id, p_colors: colors });
    } catch {
      /* colours are decoration; skip failures */
    }
  }
}
