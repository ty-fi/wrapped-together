<script lang="ts">
  import Icon from './Icon.svelte';
  import { renderPoster, renderPosterFor, toBlob, type PosterFormat, type PosterSection } from './poster';
  import { inviteUrl, session } from './session.svelte';
  import { supabase, LIST_YEAR } from './supabase';
  import { theme } from './theme.svelte';

  let { member, lists, styles = [] }: { member: { id: string; handle: string }; lists: PosterSection[]; styles?: string[] } = $props();

  const LABEL = { albums: 'Albums', songs: 'Songs', artists: 'Artists' } as const;
  // Which lists go on the poster. Starts with all of them; Refresh redraws.
  let checked = $state<Record<string, boolean>>({ albums: true, songs: true, artists: true, styles: false });
  let nonce = $state(0);
  const sections = $derived(lists.filter((l) => checked[l.kind] && l.entries.length >= 5));

  let format = $state<Exclude<PosterFormat, 'card'>>('portrait');
  let preview = $state<HTMLDivElement | null>(null);
  let canvas: HTMLCanvasElement | null = null;
  let status = $state<'rendering' | 'ready' | 'working' | 'error'>('rendering');
  let message = $state('');

  const url = $derived(session.inviteCode ? inviteUrl(session.inviteCode) : `${location.origin}/u/${member.handle}`);
  const canShareFiles =
    typeof navigator !== 'undefined' && 'canShare' in navigator &&
    navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] });

  $effect(() => {
    const f = format;
    const chosen = sections;
    const withStyles = checked.styles && styles.length ? styles : [];
    void nonce;
    if (!chosen.length) {
      status = 'error';
      message = 'Pick at least one list for the poster.';
      return;
    }
    message = '';
    status = 'rendering';
    void theme.id; // the #1's ink follows the palette
    void theme.ground; // and the poster's ground follows the site's
    renderPosterFor(f, member.handle, LIST_YEAR, chosen, url, withStyles).then(
      (c) => {
        canvas = c;
        c.setAttribute('role', 'img');
        c.setAttribute('aria-label', `Poster of @${member.handle}'s ${LIST_YEAR}, wrapped`);
        preview?.replaceChildren(c);
        status = 'ready';
      },
      () => {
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
    {#if lists.length > 1 || styles.length}
      <fieldset class="which">
        <legend class="field-label">What's on it</legend>
        {#if lists.length > 1}
          {#each lists as l (l.kind)}
            <label><input type="checkbox" bind:checked={checked[l.kind]} /> {LABEL[l.kind]}</label>
          {/each}
        {/if}
        {#if styles.length}<label><input type="checkbox" bind:checked={checked.styles} /> Top styles</label>{/if}
        <button class="btn btn-quiet refresh" type="button" onclick={() => nonce++} disabled={status === 'rendering'}>Refresh</button>
      </fieldset>
    {/if}
    <div class="chips" role="radiogroup" aria-label="Poster size">
      <button type="button" role="radio" aria-checked={format === 'portrait'} onclick={() => (format = 'portrait')}>Feed · 4:5</button>
      <button type="button" role="radio" aria-checked={format === 'story'} onclick={() => (format = 'story')}>Story · 9:16</button>
    </div>
    <div class="actions">
      {#if canShareFiles}
        <button class="btn btn-primary" type="button" disabled={status !== 'ready' || !sections.length} onclick={share}>
          <Icon name="share" size={18} />{status === 'rendering' ? 'Drawing…' : 'Share poster'}
        </button>
      {/if}
      <button class={canShareFiles ? 'btn btn-quiet' : 'btn btn-primary'} type="button" disabled={status !== 'ready' || !sections.length} onclick={download}>
        <Icon name="download" size={18} />{status === 'rendering' && !canShareFiles ? 'Drawing…' : 'Download'}
      </button>
    </div>
    <p class="help-text">The QR code opens your invite link.</p>
    {#if message}<p class="error-text" role="alert">{message}</p>{/if}
  </div>
  <div class="frame" class:story={format === 'story'} class:busy={status === 'rendering'} bind:this={preview}></div>
</section>

<style>
  .poster { display: grid; gap: var(--s-8); }
  @media (min-width: 900px) { .poster { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); align-items: start; } }
  .controls { display: grid; gap: var(--s-4); justify-items: start; }
  h2 { font-size: var(--step-28); }
  .chips, .actions { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .which { border: 0; margin: 0; padding: 0; display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2) var(--s-4); }
  .which legend { width: 100%; margin-bottom: var(--s-1); }
  .which label { display: inline-flex; align-items: center; gap: var(--s-2); cursor: pointer; }
  .which input { accent-color: var(--saddle); width: 18px; height: 18px; }
  .refresh { min-height: 40px; padding: 0 var(--s-4); }
  .chips button {
    min-height: 40px; padding: 0 var(--s-4);
    border-radius: 999px; border: 1px solid var(--loden-600);
    background: transparent; color: var(--sage-400); cursor: pointer; font-weight: 500;
  }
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
