<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import CropPicker from './CropPicker.svelte';
  import { renderPoster, renderPosterFor, toBlob, type PosterColumn, type PosterFormat, type PosterSection } from './poster';
  import { COLUMN_MIN, columnEntries, columnTitle, defaultColumns, friendsOf, posterPeople, type ColumnChoice, type What } from './posterColumns';
  import { socialDistances } from './social';
  import { allMemberStyles } from './styles';
  import { inviteUrl, session } from './session.svelte';
  import { supabase, LIST_YEAR } from './supabase';
  import { theme } from './theme.svelte';
  import { loadWorld, type World } from './world';
  import { links } from './connections.svelte';
  import type { Fit } from './dither';

  let { member, lists, styles = [] }: { member: { id: string; handle: string }; lists: PosterSection[]; styles?: string[] } = $props();

  // Everyone's lists and ties, for friends' columns and the people header. The poster works without them.
  let loaded = $state<World | null>(null);
  loadWorld().then((w) => (loaded = w), () => (loaded = null));
  // Taps on the People tab (same page on /me) reach the poster straight away.
  const world = $derived(loaded && links.loaded ? { ...loaded, connections: links.pairs } : loaded);

  const NOUN: Record<What, string> = { albums: 'albums', songs: 'songs', artists: 'artists', styles: 'styles' };
  const WHATS: What[] = ['artists', 'songs', 'albums', 'styles'];
  const encode = (c: ColumnChoice | null) => (c ? `${c.whose}:${c.what}` : '');
  const decode = (v: string): ColumnChoice | null => (v ? { whose: v.split(':')[0] as ColumnChoice['whose'], what: v.split(':')[1] as What } : null);

  // Three columns; starts as the member's own posted lists. Refresh redraws.
  let picks = $state<string[]>(untrack(() => defaultColumns(lists).map(encode)));
  let steps = $state(1); // friends within this many steps (Infinity = everyone tied to you)
  let header = $state<'pick' | 'people'>('pick');
  let fit = $state<Fit | null>(null);
  let nonce = $state(0);

  const myStyles = $derived(world ? (allMemberStyles(world).get(member.id)?.styles.map((s) => s.style) ?? []) : styles);
  const maxHop = $derived(world ? Math.max(1, ...socialDistances(world, member.id).values()) : 1);
  const everyone = $derived(steps >= maxHop);
  const friends = $derived(friendsOf(world, member.id, steps));
  const usesFriends = $derived(picks.some((p) => p.startsWith('friends:')));
  const people = $derived(world ? posterPeople(world, member.id) : null);

  /** Options per column: your own posted lists (and styles, if you have enough), then friends'. */
  const mineWhats = $derived(WHATS.filter((w) => (w === 'styles' ? myStyles.length >= COLUMN_MIN : lists.some((l) => l.kind === w && l.entries.length >= COLUMN_MIN))));

  const built = $derived(
    picks.map((p) => {
      const c = decode(p);
      if (!c) return null;
      const entries = columnEntries(c, { world, me: member.id, mine: lists, myStyles, friends });
      return { c, column: { title: columnTitle(c), entries } as PosterColumn };
    }),
  );
  const drawn = $derived(built.filter((b) => b && b.column.entries.length >= COLUMN_MIN).map((b) => b!.column));
  /** Why a chosen column isn't on the poster, in plain words. */
  const problems = $derived(
    built.flatMap((b, i) => {
      if (!b || b.column.entries.length >= COLUMN_MIN) return [];
      const n = b.column.entries.length;
      const what = NOUN[b.c.what];
      if (b.c.whose === 'mine') return [`Column ${i + 1}: you haven't posted ${COLUMN_MIN} ${what} yet.`];
      if (!world) return [`Column ${i + 1}: still loading your friends' lists.`];
      return [`Column ${i + 1}: your friends ${everyone ? '' : `within ${steps} ${steps === 1 ? 'step' : 'steps'} `}have ${n} ${what} between them, and a column needs ${COLUMN_MIN}.${everyone ? '' : ' Count more steps.'}`];
    }),
  );

  /** The #1 picture comes from the first column drawn; its crop resets when that changes. */
  const lead = $derived(drawn[0]?.entries[0] ?? null);
  const leadKey = $derived(lead ? `${lead.title}|${lead.artist}|${lead.artwork_base}` : '');
  $effect(() => {
    void leadKey;
    untrack(() => (fit = null));
  });

  let format = $state<Exclude<PosterFormat, 'card'>>('portrait');
  /** The header's shape (width / height), for the crop frame: it's shorter when there are several columns. */
  const aspect = $derived(drawn.length > 1 ? 1080 / (format === 'story' ? 640 : 360) : 1080 / (format === 'story' ? 820 : 520));
  let preview = $state<HTMLDivElement | null>(null);
  let canvas: HTMLCanvasElement | null = null;
  let status = $state<'rendering' | 'ready' | 'working' | 'error'>('rendering');
  let message = $state('');

  const url = $derived(session.inviteCode ? inviteUrl(session.inviteCode) : `${location.origin}/u/${member.handle}`);
  const canShareFiles =
    typeof navigator !== 'undefined' && 'canShare' in navigator &&
    navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] });

  let drawing = 0; // drops a slower, older drawing that finishes after a newer one
  $effect(() => {
    const f = format;
    const chosen = drawn;
    const opts = { header, fit, people: header === 'people' ? people : null };
    void nonce;
    if (!chosen.length) {
      status = 'error';
      message = 'Pick at least one column with five or more entries.';
      return;
    }
    message = '';
    status = 'rendering';
    void theme.id; // the #1's ink and the avatars follow the palette
    void theme.ground; // and the poster's ground follows the site's
    const mine = ++drawing;
    renderPosterFor(f, member.handle, LIST_YEAR, chosen, url, opts).then(
      (c) => {
        if (mine !== drawing) return;
        canvas = c;
        c.setAttribute('role', 'img');
        c.setAttribute('aria-label', `Poster of @${member.handle}'s ${LIST_YEAR}, wrapped: ${chosen.map((s) => s.title.toLowerCase()).join(', ')}`);
        preview?.replaceChildren(c);
        status = 'ready';
      },
      () => {
        if (mine !== drawing) return;
        status = 'error';
        message = "The poster couldn't be drawn. A cover image may have failed to load; reload and try again.";
      },
    );
  });

  async function upload(blob: Blob, f: PosterFormat) {
    await supabase.storage.from('posters').upload(`${member.id}/${LIST_YEAR}-${f}.png`, blob, { upsert: true, contentType: 'image/png', cacheControl: '300' });
  }

  async function uploadAll(blob: Blob) {
    // The card feeds link previews; best effort, never blocks the share.
    try {
      await upload(blob, format);
      // Link previews show the first list you have (albums, if posted).
      const card = await renderPoster('card', member.handle, LIST_YEAR, lists[0]!.entries, url);
      await upload(await toBlob(card), 'card');
    } catch {
      /* ignore */
    }
  }

  const fileName = () => `wrapped-together-${LIST_YEAR}-${member.handle}-${format}.png`;

  async function exportBlob() {
    const blob = await toBlob(canvas!);
    void uploadAll(blob);
    return blob;
  }

  async function share() {
    if (!canvas) return;
    status = 'working';
    message = '';
    const blob = await exportBlob();
    const file = new File([blob], fileName(), { type: 'image/png' });
    try {
      await navigator.share({ files: [file], title: `My ${LIST_YEAR}, wrapped` });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') message = "Sharing didn't work here. Use Download instead.";
    }
    status = 'ready';
  }

  async function download() {
    if (!canvas) return;
    status = 'working';
    const blob = await exportBlob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    status = 'ready';
  }
</script>

<section class="poster" aria-labelledby="poster-h">
  <div class="controls">
    <h2 id="poster-h">Your poster</h2>
    <p class="lede">A picture of your year to post or send around. It has up to three top-10 columns, and a QR code that opens your invite link, so anyone who sees it can join.</p>
    <fieldset class="which">
      <legend class="field-label">What's on it</legend>
      <p class="help-text">One top 10 per column. "My" columns are the lists you posted; "My styles" sums up the Discogs styles of the artists across your lists. "Friends'" columns chart what the people you're tied to picked, ranked like the main chart.</p>
      {#each picks as _, i (i)}
        <label class="col">
          <span class="col-n tabular">{i + 1}</span>
          <span class="visually-hidden">Column {i + 1}</span>
          <select bind:value={picks[i]}>
            {#if i > 0}<option value="">Nothing</option>{/if}
            {#if mineWhats.length}
              <optgroup label="Mine">
                {#each mineWhats as w (w)}<option value={`mine:${w}`}>My {NOUN[w]}</option>{/each}
              </optgroup>
            {/if}
            {#if world}
              <optgroup label="Friends'">
                {#each WHATS as w (w)}<option value={`friends:${w}`}>Friends' {NOUN[w]}</option>{/each}
              </optgroup>
            {/if}
          </select>
        </label>
      {/each}
      {#if usesFriends}
        <div class="steps">
          <span>Friends within</span>
          <span class="stepper">
            <button type="button" aria-label="Fewer steps" disabled={steps <= 1} onclick={() => (steps = Math.max(1, Math.min(steps, maxHop) - 1))}>−</button>
            <output aria-live="polite">{everyone ? 'all' : steps}</output>
            <button type="button" aria-label="More steps" disabled={everyone} onclick={() => (steps = steps + 1 >= maxHop ? Infinity : steps + 1)}>+</button>
          </span>
          <span>{everyone ? '' : steps === 1 ? 'step' : 'steps'}</span>
        </div>
        <p class="help-text">{everyone ? "Everyone you're tied to, however far." : steps === 1 ? 'One step: your inviter, the people you invited, and your connections.' : `Up to ${steps} steps away through invites and connections.`}</p>
      {/if}
      {#each problems as p (p)}<p class="help-text">{p}</p>{/each}
    </fieldset>
    <p class="field-label" id="poster-top">Across the top</p>
    <div class="chips" role="radiogroup" aria-labelledby="poster-top">
      <button type="button" role="radio" aria-checked={header === 'pick'} onclick={() => (header = 'pick')}>#1 picture</button>
      <button type="button" role="radio" aria-checked={header === 'people'} disabled={!people} onclick={() => (header = 'people')}>Your people</button>
    </div>
    {#if header === 'pick'}
      <p class="help-text">The cover of the #1 in your first column, big.</p>
    {/if}
    {#if header === 'pick' && lead?.artwork_base}
      {#key leadKey}<CropPicker base={lead.artwork_base} {aspect} bind:fit />{/key}
    {:else if header === 'people'}
      <p class="help-text">You, the people you're tied to, and theirs. Thick lines are invites.</p>
    {/if}
    <button class="btn btn-quiet refresh" type="button" onclick={() => nonce++} disabled={status === 'rendering'}>Refresh</button>
    <p class="field-label" id="poster-size">Size</p>
    <div class="chips" role="radiogroup" aria-labelledby="poster-size">
      <button type="button" role="radio" aria-checked={format === 'portrait'} onclick={() => (format = 'portrait')}>Feed · 4:5</button>
      <button type="button" role="radio" aria-checked={format === 'story'} onclick={() => (format = 'story')}>Story · 9:16</button>
    </div>
    <p class="help-text">Feed fits an Instagram post. Story fills a phone screen.</p>
    <div class="actions">
      {#if canShareFiles}
        <button class="btn btn-primary" type="button" disabled={status !== 'ready' || !drawn.length} onclick={share}>
          <Icon name="share" size={18} />{status === 'rendering' ? 'Drawing…' : 'Share poster'}
        </button>
      {/if}
      <button class={canShareFiles ? 'btn btn-quiet' : 'btn btn-primary'} type="button" disabled={status !== 'ready' || !drawn.length} onclick={download}>
        <Icon name="download" size={18} />{status === 'rendering' && !canShareFiles ? 'Drawing…' : 'Download'}
      </button>
    </div>
    {#if message}<p class="error-text" role="alert">{message}</p>{/if}
  </div>
  <div class="frame" class:story={format === 'story'} class:busy={status === 'rendering'} bind:this={preview}></div>
</section>

<style>
  /* minmax(0, 1fr): without it Firefox widens the column to the 460px preview and the page scrolls sideways on phones. */
  .poster { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-8); }
  @media (min-width: 900px) { .poster { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); align-items: start; } }
  .controls { display: grid; gap: var(--s-4); justify-items: start; }
  h2 { font-size: var(--step-28); }
  .lede { color: var(--sage-400); max-width: 46ch; }
  .which .help-text { max-width: 46ch; margin-bottom: var(--s-1); }
  .chips, .actions { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .which { border: 0; margin: 0; padding: 0; display: grid; gap: var(--s-2); justify-items: start; }
  .which legend { margin-bottom: var(--s-1); }
  .col { display: inline-flex; align-items: center; gap: var(--s-3); }
  .col-n { font-family: var(--font-display); font-size: var(--step-20); color: var(--saddle); min-width: 1ch; }
  .col select {
    min-height: 40px; padding: 0 var(--s-3); border-radius: 8px;
    border: 1px solid var(--loden-600); background: var(--loden-900); color: var(--sage-200);
    font: 500 var(--step-16) var(--font-text); cursor: pointer;
  }
  .col select:focus-visible { outline: 2px solid var(--saddle); outline-offset: 2px; }
  .steps { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2); font-size: var(--step-14); color: var(--sage-400); }
  .stepper { display: inline-flex; align-items: center; gap: 2px; background: var(--loden-800); border-radius: 999px; padding: 2px; }
  .stepper button {
    width: 36px; height: 36px; border-radius: 999px; border: 0; background: transparent;
    color: var(--sage-200); font-family: var(--font-text); font-size: var(--step-20); cursor: pointer;
  }
  .stepper button:hover:not(:disabled) { background: var(--loden-600); }
  .stepper button:disabled { color: var(--loden-600); cursor: default; }
  .stepper output { min-width: 2ch; text-align: center; font-family: var(--font-display); font-size: var(--step-20); color: var(--saddle); }
  .refresh { min-height: 40px; padding: 0 var(--s-4); }
  .chips button {
    min-height: 40px; padding: 0 var(--s-4);
    border-radius: 999px; border: 1px solid var(--loden-600);
    background: transparent; color: var(--sage-400); cursor: pointer; font-weight: 500;
  }
  .chips button:disabled { opacity: 0.5; cursor: default; }
  .chips button[aria-checked='true'] { background: var(--sage-200); color: var(--loden-950); border-color: var(--sage-200); }
  .frame {
    width: min(100%, 460px);
    aspect-ratio: 4 / 5;
    background: var(--loden-900);
    box-shadow: 0 18px 40px -18px oklch(0.12 0.02 118 / 0.8);
  }
  .frame.story { aspect-ratio: 9 / 16; width: min(100%, 360px); }
  .frame.busy { opacity: 0.6; }
  .frame :global(canvas) { width: 100%; height: 100%; display: block; }
</style>
