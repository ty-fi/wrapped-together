<script lang="ts">
  import { session } from './session.svelte';
  import { router } from './router.svelte';

  const current = $derived(router.route.name);
</script>

<header class="mast">
  <a class="mark" href="/" aria-label="Wrapped Together, home">Wrapped Together</a>
  <nav aria-label="Main">
    <a href="/chart" aria-current={current === 'chart' ? 'page' : undefined}>Chart</a>
    <a href="/graph" aria-current={current === 'graph' ? 'page' : undefined}>Graph</a>
    <a href="/about" aria-current={current === 'about' ? 'page' : undefined}>How it works</a>
    {#if session.profile}
      <a href="/me" aria-current={current === 'me' ? 'page' : undefined}>Your list</a>
    {:else if session.ready}
      <a href="/me" aria-current={current === 'me' ? 'page' : undefined}>Sign in</a>
    {/if}
  </nav>
</header>

<style>
  .mast {
    display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--s-1) var(--s-4);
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
  nav { display: flex; flex-wrap: wrap; gap: 0 var(--s-4); font-size: var(--step-14); font-weight: 500; }
  nav a { text-decoration: none; color: var(--sage-400); padding: var(--s-2) 0; white-space: nowrap; }
  nav a:hover { color: var(--sage-200); }
  nav a[aria-current='page'] { color: var(--sage-200); text-decoration: underline; text-decoration-color: var(--saddle); text-underline-offset: 0.35em; }
</style>
