<script lang="ts">
  // Album cover with the dither motif.
  //  - dither (or grid > 0): a two-tone dithered tile in a Chamonix ink
  //  - develop: starts dithered, then the photo fades in over it, like a print developing
  //  - hoverDevelop: dithered at rest; the photo fades in while hovered or `active`
  //  - none of these: the plain photo
  // Custom albums (no artwork) are always dithered, from a seeded picture.
  import { artworkAt } from '../../../supabase/functions/_shared/itunes';
  import { drawDitherTile } from './customCover';
  import { inkFor } from './theme.svelte';
  import type { Fit } from './dither';
  import { loadImage, pixelate, PIXEL_STEP_MS, PIXEL_STEPS, prefersReducedMotion } from './mosaic';

  let {
    base,
    seed = '',
    alt = '',
    px = 600,
    grid = 0,
    dither = false,
    develop = false,
    developKey = undefined as unknown,
    crop = undefined as Fit | undefined,
    hoverDevelop = false,
    active = undefined as boolean | undefined,
    ink = undefined as string | undefined,
  }: {
    /** Artwork URL template; null for a custom album, drawn from `seed` instead. */
    base: string | null;
    seed?: string;
    alt?: string;
    px?: number;
    /** Legacy: any value > 0 means "show dithered". */
    grid?: number;
    dither?: boolean;
    develop?: boolean;
    developKey?: unknown;
    crop?: Fit;
    hoverDevelop?: boolean;
    active?: boolean;
    ink?: string;
  } = $props();

  let box = $state<HTMLDivElement | null>(null);
  let canvas = $state<HTMLCanvasElement | null>(null);
  let width = $state(0);
  let developed = $state(false);
  let hovering = $state(false);
  let failed = $state(false);

  const src = $derived(base ? artworkAt(base, px) : '');
  const dithered = $derived(!base || dither || grid > 0 || develop || hoverDevelop);
  const showPhoto = $derived(
    !!base && !failed && (!dithered || (develop && developed) || (hoverDevelop && (active ?? hovering))),
  );
  const seedKey = $derived(seed || alt || src);

  // Size the dither to the rendered size: ~3 CSS px per cell on small covers, ~5 on big ones.
  $effect(() => {
    if (!box) return;
    const ro = new ResizeObserver(([e]) => (width = Math.round(e!.contentRect.width)));
    ro.observe(box);
    return () => ro.disconnect();
  });

  // Pixel steps play once per cover, as it loads; resizes and palette changes redraw quietly.
  let pixelated = false;

  $effect(() => {
    if (!dithered || !canvas || !width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cells = Math.min(140, Math.max(14, Math.round(width / (width > 240 ? 5 : 3))));
    const tileInk = ink ?? inkFor(seedKey); // read here so palette changes redraw
    const target = canvas;
    const run = { cancelled: false };
    target.width = target.height = Math.round(width * dpr);
    const draw = (img: HTMLImageElement | null) => {
      if (!run.cancelled) drawDitherTile(target, img, seedKey, { cells, ink: tileInk, fit: crop });
    };
    if (!base) draw(null);
    else
      loadImage(artworkAt(base, Math.min(px, 300))).then(
        async (img) => {
          if (!pixelated && !prefersReducedMotion()) {
            pixelated = true;
            for (const grid of PIXEL_STEPS) {
              if (run.cancelled) return;
              pixelate(target, img, grid, crop);
              await new Promise((r) => setTimeout(r, PIXEL_STEP_MS));
            }
          }
          draw(img);
        },
        () => draw(null),
      );
    return () => (run.cancelled = true);
  });

  // develop: reveal the photo once it has loaded (instantly with reduced motion).
  $effect(() => {
    void developKey;
    developed = false;
    if (!develop || !src) return;
    const run = { cancelled: false };
    // After the pixel steps (3 × 110ms) and a beat of dither.
    const delay = prefersReducedMotion() ? 0 : 750;
    loadImage(src).then(
      () => setTimeout(() => !run.cancelled && (developed = true), delay),
      () => (failed = true),
    );
    return () => (run.cancelled = true);
  });
</script>

<div
  class="cover"
  bind:this={box}
  role="img"
  aria-label={alt}
  onpointerenter={() => (hovering = true)}
  onpointerleave={() => (hovering = false)}
>
  {#if dithered}<canvas bind:this={canvas} aria-hidden="true"></canvas>{/if}
  {#if base && !failed}
    <img
      class:shown={showPhoto}
      class:instant={!dithered}
      src={src}
      alt=""
      crossorigin="anonymous"
      draggable="false"
      loading="lazy"
      onerror={() => (failed = true)}
    />
  {/if}
</div>

<style>
  .cover {
    position: relative;
    aspect-ratio: 1;
    width: 100%;
    background: var(--loden-950);
    overflow: hidden;
  }
  canvas, img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  img { opacity: 0; transition: opacity 600ms var(--ease-out); }
  img.shown { opacity: 1; }
  img.instant { transition: none; }
  @media (prefers-reduced-motion: reduce) { img { transition: none; } }
</style>
