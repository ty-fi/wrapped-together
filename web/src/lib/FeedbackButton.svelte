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

  // Focus the text box whenever the panel opens (from here or from the footer link).
  $effect(() => {
    if (feedbackPanel.open) {
      untrack(() => {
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
  <button class="fab" type="button" bind:this={trigger} onclick={() => (feedbackPanel.open = true)}>
    <Icon name="note" size={18} />Feedback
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
  @media (prefers-reduced-motion: reduce) { .fab { transition: none; } }
</style>
