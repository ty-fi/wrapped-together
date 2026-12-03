<script lang="ts">
  // The page background: the page's featured cover (or vinyl grooves), dithered in a
  // muted version of the page's palette ink. A new picture builds up gradually, pins
  // arriving in Bayer order; resizes and palette changes repaint without animating.
  import { artworkAt } from '../../../supabase/functions/_shared/itunes';
  import { backdrop } from './backdrop.svelte';
  import { mute } from './colors';
  import { paintField, prepareField, type Field } from './dither';
  import { loadImage, prefersReducedMotion, type CoverSource } from './mosaic';

  const BUILD_MS = 1600;

  let canvas = $state<HTMLCanvasElement | null>(null);
  let source: CoverSource | null = null;
  let field: Field | null = null;
  let token = 0;
  let frame = 0;

  const ink = $derived(backdrop.ink ? mute(backdrop.ink) : '');

  function prepare() {
    if (canvas) field = prepareField(canvas, source, backdrop.seed);
  }

  function paint(progress = 1) {
    if (canvas && field && ink && !backdrop.hidden) paintField(canvas, field, ink, progress);
  }

  function build() {
    cancelAnimationFrame(frame);
    prepare();
    if (prefersReducedMotion()) return paint(1);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / BUILD_MS);
      paint(1 - Math.pow(1 - t, 3)); // ease-out: quick start, long gentle finish
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  // New picture → gradual build.
  $effect(() => {
    const { base, seed, hidden } = backdrop;
    void seed;
    if (hidden) return;
    const mine = ++token;
    const load: Promise<CoverSource | null> = base ? loadImage(artworkAt(base, 300)).catch(() => null) : Promise.resolve(null);
    load.then((src) => {
      if (mine !== token) return;
      source = src;
      build();
    });
  });

  // Palette change → repaint in place.
  $effect(() => {
    void ink;
    paint(1);
  });

  // Resize → re-prepare and repaint in place.
  $effect(() => {
    if (!canvas) return;
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        prepare();
        paint(1);
      }, 120);
    });
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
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
