<script lang="ts">
  // Pick a handle and join. Uses the stored invite code, or claim_root for the owner.
  import { untrack } from 'svelte';
  import { supabase } from './supabase';
  import { HANDLE_RE, forgetInvite, loadProfile, session, storedInvite } from './session.svelte';
  import { inviteCodeFrom } from './inviteCode';
  import { navigate } from './router.svelte';

  let { invite = null }: { invite?: string | null } = $props();

  // From the sign-in link's path, or saved when this browser opened the invite.
  // Ask for it only when neither has it.
  const known = $derived(invite ?? storedInvite());
  let handle = $state('');
  let code = $state(untrack(() => known) ?? '');
  let availability = $state<'unknown' | 'checking' | 'free' | 'taken'>('unknown');
  let status = $state<'idle' | 'saving' | 'error'>('idle');
  let message = $state('');

  const normalized = $derived(handle.trim().toLowerCase());
  const valid = $derived(HANDLE_RE.test(normalized));

  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const h = normalized;
    clearTimeout(timer);
    if (!HANDLE_RE.test(h)) {
      availability = 'unknown';
      return;
    }
    availability = 'checking';
    timer = setTimeout(async () => {
      const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('handle', h);
      if (normalized === h) availability = count ? 'taken' : 'free';
    }, 300);
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!valid || availability === 'taken' || status === 'saving') return;
    status = 'saving';
    const inviteCode = inviteCodeFrom(code);
    const { error } = inviteCode
      ? await supabase.rpc('claim_profile', { p_handle: normalized, p_invite_code: inviteCode })
      : await supabase.rpc('claim_root', { p_handle: normalized });
    if (error) {
      // Joined already (often in another tab)? Then this isn't an error: go to the list.
      await loadProfile();
      if (session.profile) {
        forgetInvite();
        navigate('/me', { replace: true });
        return;
      }
      status = 'error';
      message = session.profileError ? `Couldn't check your profile: ${session.profileError}. Reload to try again.` :
        error.code === 'P0002' ? "That invite code doesn't work. Ask whoever sent it for a fresh link." :
        error.code === '23505' && /handle/.test(error.message) ? 'Someone just took that handle.' :
        /root already claimed|not the owner/.test(error.message) || error.code === '42501' ? 'You need an invite link to join. Ask a friend for theirs.' :
        `Couldn't save: ${error.message}`;
      return;
    }
    forgetInvite();
    await loadProfile();
    navigate('/me', { replace: true });
  }
</script>

<form onsubmit={submit}>
  <label class="field-label" for="handle">Pick a handle</label>
  <div class="field">
    <span class="at" aria-hidden="true">@</span>
    <input
      id="handle"
      autocomplete="username"
      autocapitalize="none"
      spellcheck="false"
      maxlength="20"
      required
      bind:value={handle}
      aria-describedby="handle-help"
      aria-invalid={availability === 'taken' || (handle.length > 1 && !valid)}
    />
  </div>
  <p id="handle-help" class="help-text help" aria-live="polite">
    {#if handle && !valid}
      2–20 characters: lowercase letters, numbers, underscores.
    {:else if availability === 'checking'}
      Checking…
    {:else if availability === 'taken'}
      @{normalized} is taken.
    {:else if availability === 'free'}
      @{normalized} is yours if you want it.
    {:else}
      This is how people find your list: /u/yourhandle
    {/if}
  </p>

  {#if !known}
    <label class="field-label" for="code">Invite code</label>
    <input id="code" class="input code" autocapitalize="characters" spellcheck="false" maxlength="200" bind:value={code} placeholder="Paste your invite link" aria-describedby="code-help" />
    <p id="code-help" class="help-text help">It's the end of your invite link, after /i/. Pasting the whole link works too.</p>
  {/if}

  <button class="btn btn-primary join" type="submit" disabled={!valid || availability === 'taken' || status === 'saving'}>
    {status === 'saving' ? 'Joining…' : 'Join'}
  </button>
  {#if status === 'error'}<p class="error-text" role="alert">{message}</p>{/if}
</form>

<style>
  form { display: grid; gap: var(--s-2); max-width: 26rem; }
  label { margin-top: var(--s-2); }
  .field { display: flex; align-items: center; background: var(--loden-800); border: 1px solid var(--loden-600); border-radius: var(--radius-sheet); }
  .field:focus-within { border-color: var(--saddle); outline: 2px solid var(--saddle); outline-offset: 1px; }
  .at { padding-left: var(--s-4); font-family: var(--font-display); font-size: var(--step-28); color: var(--sage-400); }
  .field input {
    min-height: 56px; width: 100%;
    padding: 0 var(--s-4) 0 var(--s-1);
    background: transparent; color: var(--sage-200);
    border: 0; font-family: var(--font-display); font-size: var(--step-28);
  }
  .field input:focus-visible { outline: none; }
  .code { font-size: var(--step-20); letter-spacing: 0.08em; }
  .help { min-height: 1.5em; }
  .join { margin-top: var(--s-4); justify-self: start; padding: 0 var(--s-8); }
</style>
