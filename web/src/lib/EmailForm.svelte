<script lang="ts">
  import { sendMagicLink } from './session.svelte';

  let { cta = 'Email me a sign-in link' }: { cta?: string } = $props();

  let email = $state('');
  let status = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
  let message = $state('');

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (status === 'sending') return;
    status = 'sending';
    const { error } = await sendMagicLink(email);
    if (error) {
      status = 'error';
      message = /rate|limit|seconds/i.test(error.message)
        ? 'Too many links sent. Wait a minute and try again.'
        : `That didn't send: ${error.message}`;
    } else {
      status = 'sent';
    }
  }
</script>

{#if status === 'sent'}
  <div class="sent" role="status">
    <p class="big">Check {email}.</p>
    <p>Open the link on this device; it signs you in here. It can take a minute to arrive.</p>
    <button class="text" type="button" onclick={() => (status = 'idle')}>Use a different email</button>
  </div>
{:else}
  <form onsubmit={submit} novalidate={false}>
    <label class="field-label" for="email">Email</label>
    <div class="row">
      <input
        class="input"
        id="email"
        type="email"
        autocomplete="email"
        inputmode="email"
        required
        placeholder="you@example.com"
        bind:value={email}
        aria-invalid={status === 'error'}
        aria-describedby={status === 'error' ? 'email-error' : undefined}
      />
      <button type="submit" class="btn btn-primary" disabled={status === 'sending' || !email.includes('@')}>
        {status === 'sending' ? 'Sending…' : cta}
      </button>
    </div>
    {#if status === 'error'}<p id="email-error" class="error-text" role="alert">{message}</p>{/if}
    <p class="help-text">No password. We email you a link.</p>
  </form>
{/if}

<style>
  form { display: grid; gap: var(--s-2); max-width: 34rem; }
  .row { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .row .input { flex: 1 1 14rem; width: auto; }
  .sent { display: grid; gap: var(--s-2); }
  .big { font-family: var(--font-display); font-size: var(--step-28); color: var(--sage-200); }
  .sent p:not(.big) { color: var(--sage-400); }
  .text {
    justify-self: start;
    background: none; border: 0; padding: var(--s-2) 0;
    color: var(--sage-200); text-decoration: underline; text-decoration-color: var(--saddle);
    text-underline-offset: 0.2em; cursor: pointer;
  }
</style>
