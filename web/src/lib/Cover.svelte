<script lang="ts">
  // Album cover with the dither motif.
  //  - dither (or grid > 0): a two-tone dithered tile in a Chamonix ink
  //  - hoverDevelop: dithered at rest; the photo fades in while hovered or `active`
  //  - otherwise the photo, which arrives by a pixel refine-in (6 → 12 → 24 → 48 → photo);
  //    `develop` with a changing `developKey` replays it (e.g. a newly added album)
  // Custom albums (no artwork) are always dithered, from a seeded picture.
  import { artworkAt } from '../../../supabase/functions/_shared/itunes';
  import { drawDitherTile } from './customCover';
  import { inkFor, theme } from './theme.svelte';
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
  let hovering = $state(false);
  let failed = $state(false);

  const src = $derived(base ? artworkAt(base, px) : '');
  /** Rests as a dither (patchwork, chart rows, taste tiles, custom albums); otherwise rests as the photo. */
  // A cover whose image fails (e.g. no Cover Art Archive front) falls back to the generated dither.
  const restsAsDither = $derived(!base || failed || dither || grid > 0 || hoverDevelop);
  let refined = $state(false); // photo covers: the pixel refine-in has finished
  const showPhoto = $derived(
    !!base && !failed && (restsAsDither ? hoverDevelop && (active ?? hovering) : refined),
  );
  const seedKey = $derived(seed || alt || src);

  // Size the canvas to the rendered size.
  $effect(() => {
    if (!box) return;
    const ro = new ResizeObserver(([e]) => (width = Math.round(e!.contentRect.width)));
    ro.observe(box);
    return () => ro.disconnect();
  });

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // Photo covers: pixel refine-in, 6 → 12 → 24 → 48 cells → the photo. Plays once per
  // cover (and again when `developKey` changes, e.g. a newly added album).
  let playedFor: unknown = Symbol('none'); // the developKey the refine-in last played for
  $effect(() => {
    const key = developKey;
    if (restsAsDither || !src) return;
    if (prefersReducedMotion()) {
      refined = true;
      return;
    }
    if (!canvas || !width) return; // wait until the canvas has its rendered size
    if (playedFor === key) return; // resizes don't replay it
    playedFor = key;
    refined = false;
    const run = { cancelled: false };
    loadImage(src).then(
      async (img) => {
        for (const grid of [...PIXEL_STEPS, 48]) {
          if (run.cancelled || !canvas || !width) break;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = canvas.height = Math.round(width * dpr);
          pixelate(canvas, img, grid, crop);
          await wait(PIXEL_STEP_MS);
        }
        if (!run.cancelled) refined = true;
      },
      () => (failed = true),
    );
    return () => {
      run.cancelled = true;
      if (!refined) playedFor = Symbol('restart'); // interrupted (e.g. resized): let it play again
    };
  });

  // Dither covers: pixel steps 6 → 12 → 24 on first load, then the dither. Resizes and
  // palette changes redraw quietly.
  let pixelated = false;
  $effect(() => {
    if (!restsAsDither || !canvas || !width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cells = Math.min(140, Math.max(14, Math.round(width / (width > 240 ? 5 : 3))));
    const tileInk = ink ?? inkFor(seedKey); // read here so palette changes redraw
    void theme.ground; // and ground changes (the tile's paper)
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
              await wait(PIXEL_STEP_MS);
            }
          }
          draw(img);
        },
        () => draw(null),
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
  {#if restsAsDither || !refined}<canvas bind:this={canvas} aria-hidden="true"></canvas>{/if}
  {#if base && !failed}
    <img
      class:shown={showPhoto}
      class:instant={!restsAsDither}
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
