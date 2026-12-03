<script lang="ts">
  // Floating "Feedback" button on every page. Opens a small panel; messages go to
  // the feedback table through submit_feedback, with the page they came from.
  import { tick, untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { feedbackPanel } from './feedback.svelte';
  import { session } from './session.svelte';
  import { supabase } from './supabase';

  let body = $state('');
  let contact = $state('');
  let status = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
  let message = $state('');
  let textarea = $state<HTMLTextAreaElement | null>(null);
  let trigger = $state<HTMLButtonElement | null>(null);

  // On phones the label shows for a moment after the page loads, then the button
  // shrinks to its icon (CSS applies this only on narrow screens). First visits wait
  // for the rise-in and rings to finish.
  let compact = $state(false);
  $effect(() => {
    const t = setTimeout(() => (compact = true), seen ? 2500 : 6500);
    return () => clearTimeout(t);
  });

  // The design-directions board (a Cloudflare preview of the design/options branch).
  const DESIGN_BOARD = 'https://design-options.wrapped-together.pages.dev/design/';

  // Until someone has opened the panel once, the button arrives a moment after the
  // page and sends out two slow rings to say it's there. After that it just sits.
  const SEEN_KEY = 'wt.feedback.seen';
  let seen = $state(true);
  try {
    seen = localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    /* private mode: no nudge */
  }

  // Focus the text box whenever the panel opens (from here or from the footer link).
  $effect(() => {
    if (feedbackPanel.open) {
      untrack(() => {
        if (!seen) {
          seen = true;
          try {
            localStorage.setItem(SEEN_KEY, '1');
          } catch {
            /* ignore */
          }
        }
        if (status === 'sent') status = 'idle';
      });
      void tick().then(() => textarea?.focus());
    }
  });

  function close() {
    feedbackPanel.open = false;
    void tick().then(() => trigger?.focus());
  }

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (!body.trim() || status === 'sending') return;
    status = 'sending';
    const { error } = await supabase.rpc('submit_feedback', {
      p_body: body,
      p_contact: contact.trim() || null,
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

  function onkey(e: KeyboardEvent) {
    if (e.key === 'Escape' && feedbackPanel.open) close();
  }
</script>

<svelte:window onkeydown={onkey} />

{#if feedbackPanel.open}
  <div class="panel" role="dialog" aria-labelledby="fb-h">
    <div class="head">
      <h2 id="fb-h">Feedback</h2>
      <button class="x" type="button" aria-label="Close feedback" onclick={close}><Icon name="close" /></button>
    </div>
    {#if status === 'sent'}
      <p class="sent" role="status">Thanks. That went straight to Tyler.</p>
      <div class="actions">
        <button class="btn btn-quiet" type="button" onclick={() => (status = 'idle')}>Send another</button>
        <button class="btn btn-quiet" type="button" onclick={close}>Close</button>
      </div>
    {:else}
      <form onsubmit={send}>
        <p class="intro">This site is in beta, and your notes shape it. Also open: <a href={DESIGN_BOARD} target="_blank" rel="noopener">help pick its look from four design directions</a>.</p>
        <label class="field-label" for="fb-body">What's broken, confusing, or missing? Ideas welcome too.</label>
        <textarea id="fb-body" class="input" rows="5" maxlength="4000" bind:value={body} bind:this={textarea}></textarea>
        {#if !session.profile}
          <label class="field-label" for="fb-contact">How to reach you (optional)</label>
          <input id="fb-contact" class="input" maxlength="200" autocomplete="email" bind:value={contact} />
        {/if}
        <p class="help-text">{session.profile ? `Sent as @${session.profile.handle}, with the page you're on.` : "The page you're on is sent with it."}</p>
        <div class="actions">
          <button class="btn btn-primary" type="submit" disabled={!body.trim() || status === 'sending'}>{status === 'sending' ? 'Sending…' : 'Send'}</button>
        </div>
        {#if status === 'error'}<p class="error-text" role="alert">That didn't send: {message}</p>{/if}
      </form>
    {/if}
  </div>
{:else}
  <button class="fab" class:nudge={!seen} class:compact type="button" aria-label="Feedback (beta)" bind:this={trigger} onclick={() => (feedbackPanel.open = true)}>
    <Icon name="note" size={18} /><span class="label">Feedback<span class="beta-pill">beta</span></span>
  </button>
{/if}

<style>
  .fab, .panel {
    position: fixed; z-index: 20;
    right: calc(var(--s-4) + env(safe-area-inset-right, 0px));
    bottom: calc(var(--s-4) + env(safe-area-inset-bottom, 0px));
  }
  .fab {
    display: inline-flex; align-items: center; gap: var(--s-2);
    min-height: 44px; padding: 0 var(--s-4);
    border: 1px solid var(--loden-600); border-radius: 999px;
    background: var(--loden-900); color: var(--sage-200);
    font: 500 var(--step-14) var(--font-text); cursor: pointer;
    box-shadow: 0 10px 24px -12px oklch(0.10 0.02 118 / 0.8);
    transition: border-color 120ms var(--ease-out), color 120ms var(--ease-out);
  }
  .fab:hover { border-color: var(--saddle); color: var(--sage-200); }
  .label { display: inline-flex; align-items: center; gap: var(--s-2); white-space: nowrap; }
  .fab .beta-pill { margin-left: calc(-1 * var(--s-1)); }
  /* Phones: after a moment, just the icon in a 44px circle. The label stays in the
     accessibility tree (clipped, not removed), so the button keeps its name. */
  @media (max-width: 640px) {
    .label { max-width: 10rem; overflow: hidden; transition: max-width 320ms var(--ease-out), opacity 200ms var(--ease-out); }
    .fab { transition: padding 320ms var(--ease-out), gap 320ms var(--ease-out), border-color 120ms var(--ease-out); }
    .fab { min-width: 44px; justify-content: center; }
    .fab.compact { padding: 0; gap: 0; }
    .fab.compact .label { max-width: 0; opacity: 0; }
  }

  /* First visits only: rise in after the page settles, then two slow saddle rings. */
  .fab.nudge { animation: fab-in 600ms var(--ease-out) 1200ms both; }
  .fab.nudge::after {
    content: ''; position: absolute; inset: -1px; border-radius: inherit;
    border: 2px solid var(--saddle); pointer-events: none; opacity: 0;
    animation: fab-ring 1800ms cubic-bezier(0.25, 0.5, 0.4, 1) 2000ms 2;
  }
  @keyframes fab-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  @keyframes fab-ring {
    0% { opacity: 0.9; transform: scale(1); }
    55% { opacity: 0.45; }
    100% { opacity: 0; transform: scale(1.25, 1.7); }
  }
  .intro { font-size: var(--step-14); color: var(--sage-400); }
  .intro a { color: var(--saddle); }
  .panel {
    width: min(24rem, calc(100vw - 2 * var(--s-4)));
    display: grid; gap: var(--s-3);
    padding: var(--s-4);
    background: var(--loden-900);
    border: 1px solid var(--loden-600);
    border-radius: var(--radius-sheet);
    box-shadow: 0 18px 40px -18px oklch(0.10 0.02 118 / 0.9);
  }
  .head { display: flex; align-items: center; justify-content: space-between; }
  h2 { font-size: var(--step-20); }
  .x {
    display: grid; place-items: center; width: 40px; height: 40px; margin: calc(-1 * var(--s-2));
    background: none; border: 0; border-radius: 8px; color: var(--sage-400); cursor: pointer;
  }
  .x:hover { background: var(--loden-800); color: var(--sage-200); }
  form { display: grid; gap: var(--s-2); }
  textarea.input { min-height: 7rem; padding: var(--s-3) var(--s-4); resize: vertical; line-height: 1.5; }
  .actions { display: flex; gap: var(--s-2); flex-wrap: wrap; }
  .sent { color: var(--sage-200); }
  @media (prefers-reduced-motion: reduce) {
    .fab, .label { transition: none; }
    .fab.nudge, .fab.nudge::after { animation: none; }
  }
</style>
