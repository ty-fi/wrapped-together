<script lang="ts">
  import { artworkAt } from '../../../supabase/functions/_shared/itunes';
  import { backdrop } from './backdrop.svelte';
  import { customCover } from './customCover';
  import { drawDither } from './dither';
  import { loadImage, type CoverSource } from './mosaic';

  let canvas = $state<HTMLCanvasElement | null>(null);
  let source: CoverSource | null = null;
  let token = 0;

  function paint() {
    if (canvas && !backdrop.hidden) drawDither(canvas, source, { ink: backdrop.ink });
  }

  $effect(() => {
    const { base, seed, ink, hidden } = backdrop;
    void ink;
    if (hidden) return;
    const mine = ++token;
    const load: Promise<CoverSource | null> = base
      ? loadImage(artworkAt(base, 300)).catch(() => null)
      : Promise.resolve(seed ? customCover(seed) : null);
    load.then((src) => {
      if (mine !== token) return;
      source = src;
      paint();
    });
  });

  $effect(() => {
    if (!canvas) return;
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(paint, 120);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  });
</script>

{#if !backdrop.hidden}<canvas class="field" bind:this={canvas} aria-hidden="true"></canvas>{/if}

<style>
  .field {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    z-index: -1;
    pointer-events: none;
  }
</style>
