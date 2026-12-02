<script lang="ts">
  // Type version of the "develop" motif (DESIGN.md §4.1): the word steps from the
  // most pixelated Redaction cut to the sharp one, once, on mount.
  import { onMount } from 'svelte';

  let { text, as = 'h1' }: { text: string; as?: 'h1' | 'h2' } = $props();

  const cuts = ['var(--font-display-100)', 'var(--font-display-50)', 'var(--font-display-20)', 'var(--font-display)'];
  let step = $state(0);

  onMount(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      step = cuts.length - 1;
      return;
    }
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      step = i;
      if (i >= cuts.length - 1) clearInterval(id);
    }, 140);
    return () => clearInterval(id);
  });
</script>

<svelte:element this={as} class="develop" style:font-family={cuts[step]}>{text}</svelte:element>

<style>
  .develop { font-kerning: normal; }
</style>
