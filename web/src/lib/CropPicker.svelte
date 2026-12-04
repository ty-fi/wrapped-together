<script lang="ts">
  // Pick which part of the #1's cover the poster's dithered field shows: drag the frame,
  // or use the arrow keys and + / −. Commits on release (and shortly after keys), so the
  // poster isn't redrawn on every pixel. fit = null means the default crop.
  import { artworkAt } from '../../../supabase/functions/_shared/itunes';
  import { hotQuadrant, loadImage } from './mosaic';
  import type { Fit } from './dither';

  let { base, aspect, fit = $bindable(null) }: { base: string; aspect: number; fit?: Fit | null } = $props();

  const ZOOM_MIN = 1, ZOOM_MAX = 3, DEFAULT_ZOOM = 1.15;
  let src = $state('');
  let ratio = $state(1); // the cover's width / height
  let auto = $state<{ fx: number; fy: number }>({ fx: 0.5, fy: 0.5 });
  let live = $state<{ zoom: number; fx: number; fy: number }>({ zoom: DEFAULT_ZOOM, fx: 0.5, fy: 0.5 });
  let box = $state<HTMLDivElement | null>(null);

  $effect(() => {
    const url = artworkAt(base, 600);
    loadImage(url).then((img) => {
      src = url;
      ratio = img.naturalWidth / img.naturalHeight || 1;
      auto = hotQuadrant(img);
      live = fit ? { zoom: fit.zoom ?? DEFAULT_ZOOM, fx: fit.fx ?? 0.5, fy: fit.fy ?? 0.5 } : { zoom: DEFAULT_ZOOM, ...auto };
    }, () => (src = ''));
  });

  /** The visible part of the cover, as fractions of it (the same maths as dither.ts toneOf). */
  const view = $derived.by(() => {
    const scale = Math.max(aspect / ratio, 1) * live.zoom; // in units of the cover's height
    const vw = Math.min(1, aspect / (ratio * scale)), vh = Math.min(1, 1 / scale);
    const left = Math.min(1 - vw, Math.max(0, live.fx - vw / 2));
    const top = Math.min(1 - vh, Math.max(0, live.fy - vh / 2));
    return { vw, vh, left, top };
  });

  /** Keep the focus inside what the frame can reach, so later moves respond straight away. */
  function clamp(next: { zoom: number; fx: number; fy: number }) {
    const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next.zoom));
    const scale = Math.max(aspect / ratio, 1) * zoom;
    const hw = Math.min(1, aspect / (ratio * scale)) / 2, hh = Math.min(1, 1 / scale) / 2;
    return { zoom, fx: Math.min(1 - hw, Math.max(hw, next.fx)), fy: Math.min(1 - hh, Math.max(hh, next.fy)) };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  function commit(soon = false) {
    clearTimeout(timer);
    if (soon) timer = setTimeout(() => (fit = { ...live }), 300);
    else fit = { ...live };
  }

  let drag: { id: number; x: number; y: number; fx: number; fy: number } | null = null;
  function down(e: PointerEvent) {
    if (!box) return;
    box.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, fx: live.fx, fy: live.fy };
  }
  function move(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id || !box) return;
    const r = box.getBoundingClientRect();
    live = clamp({ zoom: live.zoom, fx: drag.fx + (e.clientX - drag.x) / r.width, fy: drag.fy + (e.clientY - drag.y) / r.height });
  }
  function up(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    commit();
  }
  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 0.1 : 0.03;
    const d: Record<string, [number, number, number]> = {
      ArrowLeft: [-step, 0, 0], ArrowRight: [step, 0, 0], ArrowUp: [0, -step, 0], ArrowDown: [0, step, 0],
      '+': [0, 0, 0.15], '=': [0, 0, 0.15], '-': [0, 0, -0.15], _: [0, 0, -0.15],
    };
    const k = d[e.key];
    if (!k) return;
    e.preventDefault();
    live = clamp({ fx: live.fx + k[0], fy: live.fy + k[1], zoom: live.zoom + k[2] });
    commit(true);
  }
  function reset() {
    live = { zoom: DEFAULT_ZOOM, ...auto };
    fit = null;
  }
</script>

{#if src}
  <div class="crop">
    <span class="field-label" id="crop-label">Crop the picture</span>
    <!-- A 2-D control: drag, or arrow keys and + / − (described by #crop-help). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="box"
      style:aspect-ratio={ratio}
      bind:this={box}
      role="application"
      aria-roledescription="crop frame"
      tabindex="0"
      aria-labelledby="crop-label"
      aria-describedby="crop-help"
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
      onkeydown={key}
    >
      <img {src} alt="" draggable="false" />
      <div
        class="frame"
        style:left={`${view.left * 100}%`}
        style:top={`${view.top * 100}%`}
        style:width={`${view.vw * 100}%`}
        style:height={`${view.vh * 100}%`}
      ></div>
    </div>
    <div class="row">
      <label class="zoom">
        <span>Zoom</span>
        <input
          type="range" min={ZOOM_MIN} max={ZOOM_MAX} step="0.05"
          value={live.zoom}
          oninput={(e) => (live = clamp({ ...live, zoom: Number(e.currentTarget.value) }))}
          onchange={() => commit()}
        />
      </label>
      <button class="btn btn-quiet reset" type="button" onclick={reset} disabled={!fit}>Reset</button>
    </div>
    <p class="help-text" id="crop-help">Drag the frame, or use the arrow keys and + / −.</p>
  </div>
{/if}

<style>
  .crop { display: grid; gap: var(--s-2); width: min(100%, 260px); }
  .box {
    position: relative; width: 100%; overflow: hidden; border-radius: 4px;
    cursor: grab; touch-action: none; user-select: none; background: var(--loden-900);
  }
  .box:active { cursor: grabbing; }
  .box:focus-visible { outline: 2px solid var(--saddle); outline-offset: 3px; }
  img { display: block; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
  .frame {
    position: absolute; pointer-events: none;
    border: 2px solid var(--saddle);
    box-shadow: 0 0 0 999px oklch(0.12 0.02 118 / 0.6);
    background: transparent;
  }
  .row { display: flex; align-items: center; gap: var(--s-3); }
  .zoom { display: flex; align-items: center; gap: var(--s-2); flex: 1; font-size: var(--step-14); color: var(--sage-400); }
  .zoom input { flex: 1; accent-color: var(--saddle); }
  .reset { min-height: 36px; padding: 0 var(--s-3); }
</style>
