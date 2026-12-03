<script lang="ts">
  // "Email an invite": the send-invite function emails friends this member's link.
  import { MAX_NOTE, MAX_RECIPIENTS, splitEmails } from '../../../supabase/functions/_shared/invite-email';
  import { supabase } from './supabase';

  let open = $state(false);
  let to = $state('');
  let note = $state('');
  let replyToMe = $state(false);
  let status = $state<'idle' | 'sending' | 'done' | 'error'>('idle');
  let message = $state('');

  const count = $derived(splitEmails(to).length);

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (!count || status === 'sending') return;
    status = 'sending';
    message = '';
    const { data, error } = await supabase.functions.invoke<{ sent: number; skipped: number; error?: string }>('send-invite', {
      body: { emails: splitEmails(to), note, replyToMe },
    });
    if (error || !data) {
      // The function answers with { error } and a 4xx/5xx; supabase-js puts the response on error.context.
      let text = "Couldn't send right now. Try again in a moment, or copy your link.";
      try {
        const body = await (error as { context?: Response })?.context?.json();
        if (body?.error) text = body.error;
      } catch {
        /* keep the default */
      }
      status = 'error';
      message = text;
      return;
    }
    status = 'done';
    const people = (n: number) => `${n} ${n === 1 ? 'friend' : 'friends'}`;
    message =
      data.sent && data.skipped
        ? `Sent to ${people(data.sent)}. Skipped ${data.skipped} you already emailed this week.`
        : data.sent
          ? `Sent to ${people(data.sent)}.`
          : 'Nothing sent: you already emailed everyone on that list this week.';
    if (data.sent) {
      to = '';
      note = '';
    }
  }
</script>

{#if !open}
  <button class="btn btn-quiet" type="button" onclick={() => ((open = true), (status = 'idle'), (message = ''))}>Email an invite</button>
{:else}
  <form class="mail" onsubmit={send}>
    <label class="field-label" for="inv-to">Friends' email addresses</label>
    <textarea id="inv-to" class="input" rows="2" autocomplete="off" spellcheck="false" placeholder="sam@example.com, jo@example.com" bind:value={to}></textarea>
    <p class="help-text">Up to {MAX_RECIPIENTS} at a time, separated by commas. Each gets their own email from Wrapped Together with your link. We don't keep their addresses.</p>
    <label class="field-label" for="inv-note">A note from you (optional)</label>
    <textarea id="inv-note" class="input" rows="3" maxlength={MAX_NOTE} bind:value={note}></textarea>
    <label class="check"><input type="checkbox" bind:checked={replyToMe} /> Let them reply to my email address</label>
    <div class="actions">
      <button class="btn btn-primary" type="submit" disabled={!count || count > MAX_RECIPIENTS || status === 'sending'}>
        {status === 'sending' ? 'Sending…' : count > 1 ? `Send ${count} invites` : 'Send invite'}
      </button>
      <button class="btn btn-quiet" type="button" onclick={() => (open = false)}>Close</button>
    </div>
    {#if count > MAX_RECIPIENTS}<p class="error-text">That's {count} addresses; send {MAX_RECIPIENTS} at a time.</p>{/if}
    {#if message}<p class={status === 'error' ? 'error-text' : 'sent'} role={status === 'error' ? 'alert' : 'status'}>{message}</p>{/if}
  </form>
{/if}

<style>
  .mail { display: grid; gap: var(--s-2); padding: var(--s-4); background: var(--loden-900); border-radius: var(--radius-sheet); }
  textarea.input { padding: var(--s-3) var(--s-4); resize: vertical; line-height: 1.5; min-height: 0; }
  .check { display: inline-flex; align-items: center; gap: var(--s-2); cursor: pointer; font-size: var(--step-14); color: var(--sage-200); }
  .check input { accent-color: var(--saddle); width: 18px; height: 18px; margin: 0; }
  .actions { display: flex; gap: var(--s-2); flex-wrap: wrap; margin-top: var(--s-2); }
  .sent { color: var(--sage-200); }
</style>
