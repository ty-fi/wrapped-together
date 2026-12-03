<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { CHAMONIX, CHAMONIX_LIST, hash } from '../lib/palette';
  // Static page; no props.

  $effect(() => setBackdrop({ ink: CHAMONIX.red }));

</script>

<main class="nf">
  <h1>Not on the list.</h1>
  <p>Nothing lives at this address. <a href="/">Back to the chart</a>.</p>
</main>

<style>
  .nf {
    min-height: 100dvh;
    display: grid;
    align-content: center;
    gap: var(--s-4);
    padding: var(--gutter);
    max-width: var(--content-max);
    margin: 0 auto;
  }
  h1 { font-size: var(--step-72); }
  p { color: var(--sage-400); font-size: var(--step-20); }
</style>
