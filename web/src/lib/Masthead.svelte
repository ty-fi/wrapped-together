<script lang="ts">
  import { session } from './session.svelte';
  import { router } from './router.svelte';
  import { openInvite } from './invite.svelte';

  const current = $derived(router.route.name);
  /** On your own profile page (the masthead's "Your profile" link). */
  const onMine = $derived(router.route.name === 'person' && router.route.handle === session.profile?.handle.toLowerCase());
</script>

<header class="mast">
  <div class="brand">
    <a class="mark" href="/" aria-label="Wrapped Together, home">Wrapped Together</a>
    <a class="beta beta-pill" href="/beta" aria-label="Beta: what to try">beta</a>
  </div>
  <nav aria-label="Main">
    <a href="/#charts">Charts</a>
    <a href="/graph" aria-current={current === 'graph' ? 'page' : undefined}>Graph</a>
    <a href="/about" aria-current={current === 'about' ? 'page' : undefined}>How it works</a>
    {#if session.profile}
      {#if session.profile.is_admin}<a href="/admin" aria-current={current === 'admin' ? 'page' : undefined}>Admin</a>{/if}
      <a href="/me" aria-current={current === 'me' ? 'page' : undefined}>Your list</a>
      <a href={`/u/${session.profile.handle}`} aria-current={onMine ? 'page' : undefined}>Your profile</a>
      <button class="invite-btn" type="button" onclick={() => openInvite()}>Invite</button>
    {:else if session.ready}
      <a href="/me" aria-current={current === 'me' ? 'page' : undefined}>Sign in</a>
    {/if}
  </nav>
</header>

<style>
  .mast {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s-1) var(--s-4);
    padding: var(--s-4) var(--gutter);
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 0 auto;
  }
  .mark {
    font-family: var(--font-display);
    font-size: var(--step-20);
    text-decoration: none;
    white-space: nowrap;
  }
  .brand { display: inline-flex; align-items: center; gap: var(--s-2); }
  .beta { transform: translateY(-1px); }
  .beta:hover { background: var(--saddle); color: var(--saddle-ink); }
  nav { display: flex; flex-wrap: wrap; gap: 0 var(--s-4); font-size: var(--step-14); font-weight: 500; }
  nav a { text-decoration: none; color: var(--sage-400); padding: var(--s-2) 0; white-space: nowrap; }
  nav a:hover { color: var(--sage-200); }
  nav { align-items: center; }
  /* The one action in the masthead: a small saddle pill, so inviting is always a tap away. */
  .invite-btn {
    min-height: 32px; padding: 0 var(--s-3); border-radius: 999px; cursor: pointer;
    border: 1px solid var(--saddle); background: transparent; color: var(--saddle);
    font: inherit; font-weight: 500;
  }
  .invite-btn:hover, .invite-btn:focus-visible { background: var(--saddle); color: var(--saddle-ink); }
  nav a[aria-current='page'] { color: var(--sage-200); text-decoration: underline; text-decoration-color: var(--saddle); text-underline-offset: 0.35em; }
</style>
