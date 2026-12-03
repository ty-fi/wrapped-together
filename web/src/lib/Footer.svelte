<script lang="ts">
  import { supabase } from './supabase';
  import { session } from './session.svelte';
  import { PALETTES } from './palette';
  import { GROUNDS, setGround, setPalette, theme } from './theme.svelte';

  let open = $state(false);
  let body = $state('');
  let contact = $state('');
  let status = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
  let message = $state('');

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (!body.trim() || status === 'sending') return;
    status = 'sending';
    const { error } = await supabase.rpc('submit_feedback', {
      p_body: body,
      p_contact: contact || null,
      p_url: location.pathname + location.search,
    });
    if (error) {
      status = 'error';
      message = error.message;
      return;
    }
    status = 'sent';
    body = '';
    contact = '';
  }
</script>

<footer class="site-credit">
  <p>
    made by <a href="https://bsky.app/profile/tyfi.bsky.social" target="_blank" rel="noopener">@tyfi</a>.
    it's on <a href="https://github.com/ty-fi/wrapped-together" target="_blank" rel="noopener">github</a>.
    it's in beta: <a href="/about">how it works</a>, <a href="/beta">what to try</a>, or
    {#if !open}<button class="link" type="button" onclick={() => ((open = true), (status = 'idle'))}>tell us something's off</button>{:else}tell us something's off{/if}.
  </p>
  <div class="palettes" role="radiogroup" aria-label="Color palette">
    <span>colors from <a href="https://github.com/kevinsblake/NatParksPalettes" target="_blank" rel="noopener">natparkspalettes</a>:</span>
    {#each PALETTES as p (p.id)}
      <button type="button" role="radio" aria-checked={theme.id === p.id} title={p.park} onclick={() => setPalette(p.id)}>
        <span class="swatch" aria-hidden="true">{#each p.colors as c (c)}<i style:background={c}></i>{/each}</span>
        {p.label.toLowerCase()}
      </button>
    {/each}
  </div>
  <div class="palettes" role="radiogroup" aria-label="Background">
    <span>ground:</span>
    {#each GROUNDS as g (g.id)}
      <button type="button" role="radio" aria-checked={theme.ground === g.id} onclick={() => setGround(g.id)}>{g.label}</button>
    {/each}
  </div>
  <p>
    related artists from the <a href="https://github.com/WXYC/semantic-index" target="_blank" rel="noopener">wxyc semantic index</a>.
  </p>

  {#if open}
    {#if status === 'sent'}
      <p class="sent" role="status">thanks. that went straight to tyler. <button class="link" type="button" onclick={() => (open = false)}>close</button></p>
    {:else}
      <form onsubmit={send}>
        <label class="field-label" for="fb-body">What happened, or what would make it better?</label>
        <textarea id="fb-body" class="input" rows="4" maxlength="4000" bind:value={body}></textarea>
        {#if !session.profile}
          <label class="field-label" for="fb-contact">How to reach you (optional)</label>
          <input id="fb-contact" class="input" maxlength="200" bind:value={contact} />
        {/if}
        <p class="help-text">The page you're on is sent along with it.</p>
        <div class="actions">
          <button class="btn btn-primary" type="submit" disabled={!body.trim() || status === 'sending'}>{status === 'sending' ? 'Sending…' : 'Send'}</button>
          <button class="btn btn-quiet" type="button" onclick={() => (open = false)}>Cancel</button>
        </div>
        {#if status === 'error'}<p class="error-text" role="alert">Didn't send: {message}</p>{/if}
      </form>
    {/if}
  {/if}
</footer>

<style>
  /* After the triangle-shows.net credit line: small, italic, centred, muted, accent links. */
  .site-credit {
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 1in auto 0;
    padding: 0 var(--gutter) var(--s-6);
    display: grid; gap: var(--s-1); justify-items: center;
    font-size: 0.75rem;
    font-style: italic;
    color: var(--sage-400);
    text-align: center;
  }
  .site-credit p { max-width: 72ch; }
  .site-credit a, .link { color: var(--saddle); text-decoration: none; }
  .site-credit a:hover, .link:hover { color: oklch(0.78 0.11 62); text-decoration: underline; text-underline-offset: 0.2em; }
  .link { background: none; border: 0; padding: 0; cursor: pointer; font: inherit; }
  .palettes { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: var(--s-1) var(--s-3); }
  .palettes button {
    display: inline-flex; align-items: center; gap: var(--s-2);
    background: none; border: 1px solid transparent; border-radius: 999px;
    padding: var(--s-1) var(--s-2); cursor: pointer; font: inherit; color: var(--sage-400);
  }
  .palettes button:hover { color: var(--sage-200); }
  .palettes button[aria-checked='true'] { color: var(--sage-200); border-color: var(--loden-600); }
  .swatch { display: inline-flex; }
  .swatch i { width: 6px; height: 12px; display: block; }
  form {
    display: grid; gap: var(--s-2); width: min(100%, 36rem); margin-top: var(--s-4);
    background: var(--loden-900); padding: var(--s-4); border-radius: var(--radius-sheet);
    text-align: left; font-style: normal; font-size: var(--step-16);
  }
  textarea.input { min-height: 7rem; padding: var(--s-3) var(--s-4); resize: vertical; line-height: 1.5; }
  .actions { display: flex; gap: var(--s-2); flex-wrap: wrap; }
</style>
