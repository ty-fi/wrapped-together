<script lang="ts">
  // ARIA combobox over the iTunes catalogue. Picking a result calls onpick.
  import { artworkAt } from '../../../supabase/functions/_shared/itunes';
  import { mergeResults, searchApple, searchMusicBrainz, type SearchAlbum } from './itunes';
  import { searchShared } from './shared-search';
  import type { ListKind } from '../../../supabase/functions/_shared/itunes';
  import { LIST_YEAR } from './supabase';

  let {
    kind = 'albums' as ListKind,
    onpick,
    oncustom,
    pickedIds,
    targetLabel,
    input = $bindable(null),
  }: {
    kind?: ListKind;
    onpick: (a: SearchAlbum) => void;
    oncustom: (artist: string, title: string) => void;
    pickedIds: Set<number>;
    targetLabel: string;
    input?: HTMLInputElement | null;
  } = $props();

  let term = $state('');
  let results = $state<SearchAlbum[]>([]);
  let status = $state<'idle' | 'loading' | 'done' | 'error'>('idle');
  let active = $state(-1);
  let open = $state(false);
  let expanded = $state<number | null>(null);

  // Flattened options so arrow keys reach editions too.
  const options = $derived(
    results.flatMap((r) => [r, ...(expanded === r.id ? r.editions : [])]),
  );

  // Two catalogues: Apple answers fast; MusicBrainz waits longer between keystrokes
  // (it allows about one request a second) and fills in what Apple lacks.
  // Between them come entries members already added (by hand or from MusicBrainz).
  let apple = $state<SearchAlbum[]>([]);
  let mb = $state<SearchAlbum[]>([]);
  let mbStatus = $state<'idle' | 'loading' | 'retrying' | 'done' | 'error'>('idle');
  let shared = $state<SearchAlbum[]>([]);
  let sharedController: AbortController | undefined;
  let sharedTimer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let mbController: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let mbTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    results = mergeResults(apple, mb, shared);
  });

  $effect(() => {
    const q = term;
    clearTimeout(timer);
    clearTimeout(mbTimer);
    clearTimeout(sharedTimer);
    controller?.abort();
    mbController?.abort();
    sharedController?.abort();
    if (q.trim().length < 2) {
      apple = [];
      mb = [];
      shared = [];
      status = 'idle';
      mbStatus = 'idle';
      return;
    }
    status = 'loading';
    mbStatus = 'loading';
    timer = setTimeout(() => {
      controller = new AbortController();
      searchApple(kind, q, LIST_YEAR, controller.signal).then(
        (r) => {
          if (q !== term) return;
          apple = r;
          active = r.length ? 0 : active;
          expanded = null;
          status = 'done';
          open = true;
        },
        (e: unknown) => {
          if ((e as Error).name !== 'AbortError') status = 'error';
        },
      );
    }, 250);
    // MusicBrainz is often busy (the proxy already retried): try once more, and say so.
    const askMb = (attempt: number) => {
      mbController = new AbortController();
      searchMusicBrainz(q, mbController.signal, kind).then(
        (r) => {
          if (q !== term) return;
          mb = r;
          mbStatus = 'done';
          if (r.length) open = true;
          if (active < 0 && results.length) active = 0;
        },
        (e: unknown) => {
          if ((e as Error).name === 'AbortError' || q !== term) return;
          if (attempt > 0) return (mbStatus = 'error');
          mbStatus = 'retrying';
          mbTimer = setTimeout(() => askMb(1), 2500);
        },
      );
    };
    mbTimer = setTimeout(() => askMb(0), 700);
    // Failures are silent: Apple and MusicBrainz still answer.
    sharedTimer = setTimeout(() => {
      sharedController = new AbortController();
      searchShared(q, kind, sharedController.signal).then(
        (r) => {
          if (q !== term) return;
          shared = r;
          if (r.length) open = true;
          if (active < 0 && results.length) active = 0;
        },
        (e: unknown) => {
          if ((e as Error).name !== 'AbortError' && q === term) shared = [];
        },
      );
    }, 400);
  });

  // Albums Apple Music doesn't have: typed in by hand.
  let adding = $state(false);
  let customArtist = $state('');
  let customTitle = $state('');
  const customValid = $derived(customTitle.trim().length > 0 && (kind === 'artists' || customArtist.trim().length > 0));
  const thing = $derived(kind === 'songs' ? 'Song' : kind === 'artists' ? 'Artist' : 'Album');

  function openCustom() {
    adding = true;
    if (!customTitle && term.trim()) customTitle = term.trim();
  }

  function submitCustom(e: SubmitEvent) {
    e.preventDefault();
    if (!customValid) return;
    // Artists: the name goes in `title` (and `artist` stays empty).
    oncustom(kind === 'artists' ? '' : customArtist.slice(0, 200), customTitle.slice(0, 200));
    customArtist = '';
    customTitle = '';
    adding = false;
    term = '';
    input?.focus();
  }

  function pick(a: SearchAlbum) {
    if (pickedIds.has(a.id)) return;
    onpick(a);
    term = '';
    results = [];
    open = false;
    input?.focus();
  }

  function onkeydown(e: KeyboardEvent) {
    if (!options.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      open = true;
      active = (active + 1) % options.length;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active - 1 + options.length) % options.length;
    } else if (e.key === 'Enter' && open && active >= 0) {
      e.preventDefault();
      pick(options[active]!);
    } else if (e.key === 'Escape') {
      open = false;
    }
  }

  $effect(() => {
    if (active < 0) return;
    document.getElementById(`opt-${options[active]?.id}`)?.scrollIntoView({ block: 'nearest' });
  });
</script>

<div class="search">
  <label class="field-label" for="album-search">{targetLabel}</label>
  <input
    bind:this={input}
    id="album-search"
    class="input"
    type="search"
    role="combobox"
    autocomplete="off"
    spellcheck="false"
    placeholder={kind === 'songs' ? 'Song or artist' : kind === 'artists' ? 'Artist' : 'Album or artist'}
    aria-autocomplete="list"
    aria-controls="album-results"
    aria-expanded={open && results.length > 0}
    aria-activedescendant={open && active >= 0 ? `opt-${options[active]?.id}` : undefined}
    bind:value={term}
    {onkeydown}
    onfocus={() => (open = results.length > 0)}
  />
  <p class="help-text status" aria-live="polite">
    {#if status === 'loading'}Searching…
    {:else if status === 'error'}Search isn't responding. Try again in a moment.
    {:else if status === 'done' && mbStatus === 'retrying'}MusicBrainz is busy; trying again…
    {:else if status === 'done' && !results.length && mbStatus === 'loading'}Checking MusicBrainz too…
    {:else if status === 'done' && mbStatus === 'error' && !results.length}Nothing from Apple for "{term}", and MusicBrainz is busy. Try again in a moment, or add it yourself below.
    {:else if status === 'done' && mbStatus === 'error'}MusicBrainz is busy, so these are Apple's results only. Try again in a moment for more.
    {:else if status === 'done' && !results.length}Nothing found for "{term}". Try the artist's name, or add it yourself below.
    {/if}
  </p>

  {#if open && results.length}
    <ul id="album-results" role="listbox" aria-label={`${thing}s`}>
      {#each results as r (r.id)}
        {@const taken = pickedIds.has(r.id)}
        {@const idx = options.indexOf(r)}
        <!-- Options are driven from the combobox input's keyboard handler (ARIA combobox pattern). -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li
          id={`opt-${r.id}`}
          role="option"
          aria-selected={idx === active}
          aria-disabled={taken}
          class:active={idx === active}
          class:taken
          onpointerdown={(e) => e.preventDefault()}
          onclick={() => pick(r)}
          onpointermove={() => (active = idx)}
        >
          {#if r.artwork_base}
            <img src={artworkAt(r.artwork_base, 100)} alt="" crossorigin="anonymous" width="48" height="48" loading="lazy" onerror={(e) => ((e.currentTarget as HTMLImageElement).style.visibility = 'hidden')} />
          {:else}<span class="noart" aria-hidden="true"></span>{/if}
          <span class="meta">
            <span class="title">{r.title}</span>
            <span class="sub">{r.artist}{r.example ? ` · ${r.example.title}${r.example.year ? ` (${r.example.year})` : ''}` : ''}{r.year ? ` · ${r.year}` : ''}{r.explicit ? ' · Explicit' : ''}{r.source === 'musicbrainz' ? ' · MusicBrainz' : r.source === 'member' ? ' · Added by a member' : ''}</span>
          </span>
          {#if taken}<span class="tag">On your list</span>{/if}
        </li>
        {#if r.editions.length}
          <li role="presentation" class="editions-toggle">
            <button
              type="button"
              tabindex="-1"
              onpointerdown={(e) => e.preventDefault()}
              onclick={() => (expanded = expanded === r.id ? null : r.id)}
            >
              {expanded === r.id ? 'Hide' : 'Show'} {r.editions.length} other {r.editions.length === 1 ? 'edition' : 'editions'}
            </button>
          </li>
          {#if expanded === r.id}
            {#each r.editions as ed (ed.id)}
              {@const eidx = options.indexOf(ed)}
              {@const etaken = pickedIds.has(ed.id)}
              <!-- svelte-ignore a11y_click_events_have_key_events -->
              <li
                id={`opt-${ed.id}`}
                role="option"
                aria-selected={eidx === active}
                aria-disabled={etaken}
                class="edition"
                class:active={eidx === active}
                class:taken={etaken}
                onpointerdown={(e) => e.preventDefault()}
                onclick={() => pick(ed)}
                onpointermove={() => (active = eidx)}
              >
                <span class="meta">
                  <span class="title">{ed.title}</span>
                  <span class="sub">{ed.year ?? ''}{ed.explicit ? ' · Explicit' : ''}</span>
                </span>
              </li>
            {/each}
          {/if}
        {/if}
      {/each}
    </ul>
  {/if}

  {#if adding}
    <form class="custom" onsubmit={submitCustom}>
      <p class="help-text">Not on Apple Music or MusicBrainz? Add it by hand. It gets a generated cover.</p>
      {#if kind !== 'artists'}
        <label class="field-label" for="custom-artist">Artist</label>
        <input id="custom-artist" class="input" maxlength="200" autocomplete="off" bind:value={customArtist} />
      {/if}
      <label class="field-label" for="custom-title">{kind === 'artists' ? 'Artist name' : thing}</label>
      <input id="custom-title" class="input" maxlength="200" autocomplete="off" bind:value={customTitle} />
      <div class="custom-actions">
        <button class="btn btn-primary" type="submit" disabled={!customValid}>Add to list</button>
        <button class="btn btn-quiet" type="button" onclick={() => (adding = false)}>Cancel</button>
      </div>
    </form>
  {:else}
    <button class="add-own" type="button" onclick={openCustom}>Can't find it? Add it yourself</button>
  {/if}
</div>

<style>
  .search { display: grid; gap: var(--s-2); }
  .custom { display: grid; gap: var(--s-2); padding: var(--s-4); background: var(--loden-900); border-radius: var(--radius-sheet); }
  .custom-actions { display: flex; gap: var(--s-2); flex-wrap: wrap; margin-top: var(--s-2); }
  .add-own {
    justify-self: start; background: none; border: 0; padding: var(--s-1) 0; cursor: pointer;
    color: var(--sage-400); font-size: var(--step-14);
    text-decoration: underline; text-decoration-color: var(--loden-400); text-underline-offset: 0.2em;
  }
  .add-own:hover { color: var(--sage-200); }
  .status { min-height: 1.5em; }
  ul {
    list-style: none; margin: 0; padding: var(--s-1);
    background: var(--loden-900);
    border: 1px solid var(--loden-600);
    border-radius: var(--radius-sheet);
    max-height: min(60vh, 32rem);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  li[role='option'] {
    display: grid; grid-template-columns: 48px minmax(0, 1fr) auto; align-items: center; gap: var(--s-3);
    padding: var(--s-2);
    border-radius: 6px;
    cursor: pointer;
  }
  li.edition { grid-template-columns: minmax(0, 1fr); padding-left: calc(48px + var(--s-3) + var(--s-2)); }
  li.active { background: var(--loden-800); }
  li.taken { cursor: default; opacity: 0.55; }
  img, .noart { width: 48px; height: 48px; background: var(--loden-800); display: block; }
  .meta { display: grid; min-width: 0; }
  .title { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { font-size: var(--step-14); color: var(--sage-400); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tag { font-size: var(--step-14); color: var(--saddle); }
  .editions-toggle button {
    background: none; border: 0; cursor: pointer;
    padding: var(--s-1) var(--s-2) var(--s-2) calc(48px + var(--s-3) + var(--s-2));
    font-size: var(--step-14); color: var(--sage-400);
    text-decoration: underline; text-decoration-color: var(--loden-400); text-underline-offset: 0.2em;
  }
  .editions-toggle button:hover { color: var(--sage-200); }
</style>
