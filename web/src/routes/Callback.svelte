<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  import { session } from '../lib/session.svelte';
  import { navigate } from '../lib/router.svelte';
  import ClaimHandle from '../lib/ClaimHandle.svelte';
  import EmailForm from '../lib/EmailForm.svelte';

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
    <p class="sub">{(/expired|invalid/i).test(urlError ?? session.linkError ?? '') ? 'It expired. Links last an hour.' : 'Links only work once, and only in the browser that asked for them.'} Send yourself a new one.</p>
    <EmailForm />
  {:else if !session.ready}
    <p class="help-text" role="status">Signing you in…</p>
  {:else if !session.auth}
    <h1>That link didn't work.</h1>
    <p class="sub">Sign-in links only work in the browser that asked for them. Send a new one from here.</p>
    <EmailForm />
  {:else if session.profileError}
    <h1>Couldn't load your profile.</h1>
    <p class="sub">{session.profileError}. Reload to try again.</p>
  {:else if !session.profile}
    <h1>You're in. Pick a handle.</h1>
    <ClaimHandle />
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
