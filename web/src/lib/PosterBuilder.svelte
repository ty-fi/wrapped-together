<script lang="ts">
  import Icon from './Icon.svelte';
  import { renderPoster, toBlob, type PosterAlbum, type PosterFormat } from './poster';
  import { inviteUrl, session } from './session.svelte';
  import { supabase, LIST_YEAR } from './supabase';

  let { member, albums }: { member: { id: string; handle: string }; albums: PosterAlbum[] } = $props();

  let format = $state<Exclude<PosterFormat, 'card'>>('portrait');
  let preview = $state<HTMLDivElement | null>(null);
  let canvas: HTMLCanvasElement | null = null;
  let status = $state<'rendering' | 'ready' | 'working' | 'error'>('rendering');
  let message = $state('');

  const url = $derived(session.inviteCode ? inviteUrl(session.inviteCode) : `${location.origin}/u/${member.handle}`);
  const canShareFiles = typeof navigator !== 'undefined' && 'canShare' in navigator;

  $effect(() => {
    const f = format;
    const list = albums;
    if (list.length < 10) return;
    status = 'rendering';
    renderPoster(f, member.handle, LIST_YEAR, list, url).then(
      (c) => {
        canvas = c;
        c.setAttribute('role', 'img');
        c.setAttribute('aria-label', `Poster of @${member.handle}'s top ten`);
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
      const card = await renderPoster('card', member.handle, LIST_YEAR, albums, url);
      await upload(await toBlob(card), 'card');
    } catch {
      /* ignore */
    }
  }

  async function share() {
    if (!canvas) return;
    status = 'working';
    const blob = await toBlob(canvas);
    void uploadAll(blob);
    const file = new File([blob], `top-ten-${LIST_YEAR}-${member.handle}.png`, { type: 'image/png' });
    try {
      if (canShareFiles && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `My top ten of ${LIST_YEAR}` });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') message = "Sharing didn't work here. Try Download instead.";
    }
    status = 'ready';
  }
</script>

<section class="poster" aria-labelledby="poster-h">
  <div class="controls">
    <h2 id="poster-h">Your poster</h2>
    <div class="chips" role="radiogroup" aria-label="Poster size">
      <button type="button" role="radio" aria-checked={format === 'portrait'} onclick={() => (format = 'portrait')}>Feed · 4:5</button>
      <button type="button" role="radio" aria-checked={format === 'story'} onclick={() => (format = 'story')}>Story · 9:16</button>
    </div>
    <button class="btn btn-primary" type="button" disabled={status !== 'ready'} onclick={share}>
      <Icon name={canShareFiles ? 'share' : 'download'} size={18} />
      {status === 'rendering' ? 'Drawing…' : canShareFiles ? 'Share poster' : 'Download poster'}
    </button>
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
  .chips { display: flex; gap: var(--s-2); }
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
