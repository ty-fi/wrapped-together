<script lang="ts">
  import { supabase } from './supabase';
  import { session } from './session.svelte';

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

<footer class="foot">
  <div class="row">
    <p><strong>Wrapped Together is in beta.</strong> <a href="/about">How it works</a> · <a href="/beta">What to try</a> · <a href="https://github.com/ty-fi/wrapped-together">Code</a></p>
    {#if !open}
      <button class="link" type="button" onclick={() => ((open = true), (status = 'idle'))}>Something off? Tell us</button>
    {/if}
  </div>

  {#if open}
    {#if status === 'sent'}
      <p class="sent" role="status">Thanks. That went straight to Tyler. <button class="link" type="button" onclick={() => (open = false)}>Close</button></p>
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

  <p class="credits">
    Album data from Apple Music. Colors from the Chamonix palette in
    <a href="https://github.com/kevinsblake/NatParksPalettes">NatParksPalettes</a>. Related-artist links from the
    <a href="https://github.com/WXYC/semantic-index">WXYC semantic index</a>, built from 22 years of WXYC 89.3 FM DJ sets.
  </p>
</footer>

<style>
  .foot {
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: var(--s-12) auto 0;
    padding: var(--s-6) var(--gutter) var(--s-12);
    border-top: 1px solid var(--loden-800);
    display: grid; gap: var(--s-4);
    font-size: var(--step-14);
    color: var(--sage-400);
  }
  .row { display: flex; flex-wrap: wrap; gap: var(--s-4); justify-content: space-between; align-items: baseline; }
  strong { color: var(--sage-200); font-weight: 500; }
  form { display: grid; gap: var(--s-2); max-width: 36rem; background: var(--loden-900); padding: var(--s-4); border-radius: var(--radius-sheet); }
  textarea.input { min-height: 7rem; padding: var(--s-3) var(--s-4); resize: vertical; line-height: 1.5; }
  .actions { display: flex; gap: var(--s-2); flex-wrap: wrap; }
  .link {
    background: none; border: 0; padding: 0; cursor: pointer; font: inherit; color: var(--sage-200);
    text-decoration: underline; text-decoration-color: var(--saddle); text-underline-offset: 0.2em;
  }
  .credits { max-width: 72ch; }
</style>
