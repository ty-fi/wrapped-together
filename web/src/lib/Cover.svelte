<script lang="ts">
  // Album cover with the mosaic/develop motif.
  //  - grid set, develop false: stays a mosaic
  //  - develop true: steps 6 → 12 → 24 → 48 → full resolution on mount, or when
  //    `developKey` changes (e.g. a newly added album)
  //  - neither: plain cover
  import { artworkAt } from '../../../supabase/functions/_shared/itunes';
  import { DEVELOP_MS, DEVELOP_STEPS, drawMosaic, loadImage, prefersReducedMotion, type Crop } from './mosaic';

  let {
    base,
    alt = '',
    px = 600,
    grid = 0,
    develop = false,
    developKey = undefined as unknown,
    crop = undefined as Crop | undefined,
    hoverDevelop = false,
    active = undefined as boolean | undefined,
  }: {
    base: string;
    alt?: string;
    px?: number;
    grid?: number;
    develop?: boolean;
    developKey?: unknown;
    crop?: Crop;
    hoverDevelop?: boolean;
    active?: boolean;
  } = $props();

  let canvas = $state<HTMLCanvasElement | null>(null);
  let showFull = $state(false);
  let failed = $state(false);
  let hovering = $state(false);

  const src = $derived(artworkAt(base, px));
  const wantsMosaic = $derived(grid > 0 || develop || hoverDevelop);

  $effect(() => {
    void developKey;
    const target = src;
    const run = { cancelled: false };
    failed = false;
    if (!wantsMosaic) {
      showFull = true;
      return;
    }
    showFull = false;
    const animate = develop && !prefersReducedMotion();
    const startGrid = grid || DEVELOP_STEPS[0]!;
    loadImage(target).then(
      async (img) => {
        if (run.cancelled || !canvas) return;
        if (develop && !animate) {
          showFull = true;
          return;
        }
        drawMosaic(canvas, img, startGrid, crop);
        if (!animate) return;
        for (const step of DEVELOP_STEPS.filter((s) => s > startGrid)) {
          await new Promise((r) => setTimeout(r, DEVELOP_MS));
          if (run.cancelled || !canvas) return;
          drawMosaic(canvas, img, step, crop);
        }
        await new Promise((r) => setTimeout(r, DEVELOP_MS));
        if (!run.cancelled) showFull = true;
      },
      () => {
        if (!run.cancelled) failed = true;
      },
    );
    return () => {
      run.cancelled = true;
    };
  });

  // Hover/focus develop for chart rows: sharpen while hovered, back to mosaic after.
  $effect(() => {
    if (!hoverDevelop || develop) return;
    const h = active ?? hovering;
    if (prefersReducedMotion()) {
      showFull = h;
      return;
    }
    const run = { cancelled: false };
    loadImage(src).then(async (img) => {
      const steps = h ? DEVELOP_STEPS.filter((s) => s > (grid || 6)) : [];
      if (!h) {
        showFull = false;
        if (canvas) drawMosaic(canvas, img, grid || 6, crop);
        return;
      }
      for (const step of steps) {
        if (run.cancelled || !canvas) return;
        drawMosaic(canvas, img, step, crop);
        await new Promise((r) => setTimeout(r, DEVELOP_MS));
      }
      if (!run.cancelled) showFull = true;
    }, () => {});
    return () => {
      run.cancelled = true;
    };
  });
</script>

<div
  class="cover"
  class:failed
  role="img"
  aria-label={alt}
  onpointerenter={() => (hovering = true)}
  onpointerleave={() => (hovering = false)}
>
  {#if wantsMosaic && !showFull}
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
  {/if}
  {#if showFull}
    <img src={src} alt="" crossorigin="anonymous" draggable="false" loading="lazy" />
  {/if}
</div>

<style>
  .cover {
    position: relative;
    aspect-ratio: 1;
    width: 100%;
    background: var(--loden-800);
    overflow: hidden;
  }
  canvas, img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  canvas { image-rendering: pixelated; }
  .failed { background: var(--loden-600); }
</style>
