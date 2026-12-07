<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  import { rememberInvite, session } from '../lib/session.svelte';
  import { navigate } from '../lib/router.svelte';
  import ClaimHandle from '../lib/ClaimHandle.svelte';
  import EmailForm from '../lib/EmailForm.svelte';

  let { invite = null }: { invite?: string | null } = $props();
  // Keep it for a new link sent from this page, or a reload after a failed join.
  $effect(() => {
    if (invite) rememberInvite(invite);
  });

  const urlError = new URLSearchParams(location.search).get('error_description')
    ?? new URLSearchParams(location.hash.slice(1)).get('error_description');

  $effect(() => {
    if (session.ready && session.profile) navigate('/me', { replace: true });
  });

  $effect(() => setBackdrop({ ink: role('callback') }));

</script>

<main class="cb">
  {#if urlError || session.linkError}
    <h1>That link didn't work.</h1>
    <p class="sub">{(/expired|invalid/i).test(urlError ?? session.linkError ?? '') ? 'It expired. Links last an hour.' : 'Links only work once.'} Send yourself a new one.</p>
    <EmailForm />
  {:else if !session.ready}
    <p class="help-text" role="status">Signing you in…</p>
  {:else if !session.auth}
    <h1>That link didn't work.</h1>
    <p class="sub">It didn't sign you in. Send yourself a new one from here.</p>
    <EmailForm />
  {:else if session.profileError}
    <h1>Couldn't load your profile.</h1>
    <p class="sub">{session.profileError}. Reload to try again.</p>
  {:else if !session.profile}
    <h1>You're in. Pick a handle.</h1>
    <ClaimHandle {invite} />
  {/if}
</main>

<style>
  .cb {
    max-width: 40rem;
    margin: 0 auto;
    padding: var(--s-12) var(--gutter);
    display: grid; gap: var(--s-6);
  }
  h1 { font-size: clamp(var(--step-44), 8vw, var(--step-72)); }
  .sub { font-size: var(--step-20); color: var(--sage-400); }
</style>
