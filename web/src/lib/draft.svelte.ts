// The member's working lists, one per kind (albums, songs, artists): up to ten
// slots each (five to publish), saved-state tracking, local draft persistence.
import { supabase, LIST_YEAR } from './supabase';
import { artworkAt, MIN_ALBUMS, LIST_KINDS, TAB_ORDER, type ListKind } from '../../../supabase/functions/_shared/itunes';
import { extractColors, type Lch } from './colors';
import { loadImage } from './mosaic';
import { refreshWorld } from './world';
import { reportError } from './telemetry';

/**
 * A slot's entry. For artists, `title` is the name and `artist` is empty.
 * Unsaved hand-added entries carry `custom: true` and a temporary id below CUSTOM_TEMP;
 * unsaved MusicBrainz results carry `mbid` and a temporary id.
 */
export type Pick = { id: number; title: string; artist: string; artwork_base: string | null; colors?: Lch[] | null; custom?: boolean; mbid?: string };

export { MIN_ALBUMS, LIST_KINDS, TAB_ORDER };
export type { ListKind };
export const SLOTS = 10;
const CUSTOM_TEMP = -1e12;
let tempSeq = 0;

export function customPick(artist: string, title: string): Pick {
  tempSeq += 1;
  return { id: CUSTOM_TEMP - Date.now() - tempSeq, title: title.trim(), artist: artist.trim(), artwork_base: null, custom: true };
}

type ListState = { slots: (Pick | null)[]; savedIds: number[]; saving: boolean; error: string; savedAt: Date | null };
const emptyList = (): ListState => ({ slots: Array<Pick | null>(SLOTS).fill(null), savedIds: [], saving: false, error: '', savedAt: null });

export const draft = $state({
  kind: TAB_ORDER[0]! as ListKind,
  loaded: false,
  loadError: '',
  lists: { albums: emptyList(), songs: emptyList(), artists: emptyList() } as Record<ListKind, ListState>,
});

/** The list for the active tab. */
export const cur = () => draft.lists[draft.kind];

// Albums keep the original key so drafts from before songs and artists survive.
const key = (uid: string, kind: ListKind) => (kind === 'albums' ? `ott.draft.${uid}.${LIST_YEAR}` : `ott.draft.${uid}.${LIST_YEAR}.${kind}`);

/** Picks in rank order; empty slots in between are skipped when publishing. */
export const picks = (kind: ListKind = draft.kind) => draft.lists[kind].slots.filter((s): s is Pick => !!s);
export const filled = (kind: ListKind = draft.kind) => picks(kind).length;
export const isDirty = (kind: ListKind = draft.kind) =>
  JSON.stringify(picks(kind).map((p) => p.id)) !== JSON.stringify(draft.lists[kind].savedIds);
/** Kinds with a published list. */
export const publishedKinds = () => LIST_KINDS.filter((k) => draft.lists[k].savedIds.length > 0);

const same = (a: Pick, b: Pick) =>
  a.id === b.id ||
  (!!a.mbid && a.mbid === b.mbid) ||
  (a.artist.toLowerCase() === b.artist.toLowerCase() && a.title.toLowerCase() === b.title.toLowerCase());

export function persist(uid: string, kind: ListKind = draft.kind) {
  try {
    localStorage.setItem(key(uid, kind), JSON.stringify(draft.lists[kind].slots));
  } catch {
    /* ignore */
  }
}

type Row = {
  kind: ListKind;
  rank: number;
  albums: Pick | null;
  tracks: Pick | null;
  artists: (Omit<Pick, 'artist'> & { artist?: string }) | null;
};

export async function loadDraft(uid: string) {
  draft.loaded = false;
  draft.loadError = '';
  const { data, error } = await supabase
    .from('list_items')
    .select('kind, rank, albums(id, title, artist, artwork_base, colors, source), tracks(id, title, artist, artwork_base, source), artists(id, title:name, artwork_base, source)')
    .eq('user_id', uid)
    .eq('year', LIST_YEAR)
    .order('rank');
  if (error) draft.loadError = "Couldn't load your saved lists.";
  for (const kind of LIST_KINDS) {
    const saved = Array<Pick | null>(SLOTS).fill(null);
    for (const row of ((data ?? []) as unknown as Row[]).filter((r) => r.kind === kind)) {
      const e = row.albums ?? row.tracks ?? (row.artists ? { ...row.artists, artist: '' } : null);
      if (e) saved[row.rank - 1] = e as Pick;
    }
    const list = draft.lists[kind];
    list.savedIds = saved.filter((s): s is Pick => !!s).map((s) => s.id);
    let local: (Pick | null)[] | null = null;
    try {
      const raw = localStorage.getItem(key(uid, kind));
      if (raw) local = JSON.parse(raw);
    } catch {
      local = null;
    }
    list.slots = local && Array.isArray(local) && local.length === SLOTS ? local : saved;
    list.error = '';
  }
  draft.loaded = true;
}

export function add(pick: Pick, at?: number) {
  const list = cur();
  if (list.slots.some((s) => s && same(s, pick))) return false;
  const i = at ?? list.slots.findIndex((s) => s === null);
  if (i < 0 || i >= SLOTS) return false;
  list.slots[i] = pick;
  return true;
}

export function remove(i: number) {
  cur().slots[i] = null;
}

export function move(from: number, to: number) {
  if (to < 0 || to >= SLOTS || from === to) return;
  const next = [...cur().slots];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item ?? null);
  cur().slots = next;
}

export async function save(uid: string) {
  const kind = draft.kind;
  const list = draft.lists[kind];
  if (filled(kind) < MIN_ALBUMS || list.saving) return;
  list.saving = true;
  list.error = '';
  const items = picks(kind).map((p) =>
    p.custom
      ? { custom: kind === 'artists' ? { name: p.title } : { artist: p.artist, title: p.title } }
      : p.mbid && p.id < -1e11
        ? { mbid: p.mbid }
        : { id: p.id },
  );
  const { data, error } = await supabase.functions.invoke('save-list', { body: { year: LIST_YEAR, kind, items } });
  list.saving = false;
  if (error) {
    let msg = 'Saving failed. Try again.';
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) msg = body.error;
    } catch {
      /* keep default */
    }
    list.error = msg;
    reportError(`save-list (${kind}): ${msg}`);
    return;
  }
  // The server's entries replace the draft: hand-added and MusicBrainz entries now
  // have real ids, and gaps between picks close up.
  const res = data as { entries?: Pick[]; albums?: Pick[] };
  const entries = (res?.entries ?? res?.albums ?? []).map((a) => ({ ...a, custom: false, mbid: undefined }));
  list.slots = [...entries, ...Array<Pick | null>(SLOTS - entries.length).fill(null)];
  list.savedIds = entries.map((a) => a.id);
  list.savedAt = new Date();
  refreshWorld();
  try {
    localStorage.removeItem(key(uid, kind));
  } catch {
    /* ignore */
  }
  if (kind === 'albums') void fillColors(entries.filter((a) => a.artwork_base));
}

/** Computes dominant colours for albums that don't have them yet. Best effort. */
async function fillColors(albums: Pick[]) {
  const { data } = await supabase.from('albums').select('id').in('id', albums.map((a) => a.id)).is('colors', null);
  for (const { id } of data ?? []) {
    const album = albums.find((a) => a.id === id);
    if (!album?.artwork_base) continue;
    try {
      const img = await loadImage(artworkAt(album.artwork_base, 100));
      const colors = extractColors(img);
      if (colors.length) await supabase.rpc('update_album_colors', { p_album_id: id, p_colors: colors });
    } catch {
      /* colours are decoration; skip failures */
    }
  }
}
