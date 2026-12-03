<script lang="ts">
  // Up to ten ranked slots (publishable from five). Reorder by dragging the grip, with Alt+↑/↓, or the move buttons.
  import { flip } from 'svelte/animate';
  import Cover from './Cover.svelte';
  import { coverSeed } from './customCover';
  import Icon from './Icon.svelte';
  import { draft, move, remove, SLOTS } from './draft.svelte';
  import { prefersReducedMotion } from './mosaic';

  let { onpickslot, fresh, target }: { onpickslot: (i: number) => void; fresh: Set<number>; target: number } = $props();

  let listEl = $state<HTMLOListElement | null>(null);
  let drag = $state<{ from: number; over: number; dy: number; startY: number; mids: number[] } | null>(null);
  let announce = $state('');

  const items = $derived(draft.slots.map((s, i) => ({ s, key: s ? `a${s.id}` : `e${i}`, i })));
  const flipMs = $derived(prefersReducedMotion() ? 0 : 200);

  function moveAndFocus(from: number, to: number) {
    if (to < 0 || to >= SLOTS) return;
    move(from, to);
    const s = draft.slots[to];
    announce = s ? `${s.title} moved to number ${to + 1}` : '';
    requestAnimationFrame(() => (listEl?.querySelectorAll<HTMLElement>('li')[to]?.querySelector('.row') as HTMLElement | null)?.focus());
  }

  function onrowkey(e: KeyboardEvent, i: number) {
    if (!e.altKey) return;
    if (e.key === 'ArrowUp') (e.preventDefault(), moveAndFocus(i, i - 1));
    if (e.key === 'ArrowDown') (e.preventDefault(), moveAndFocus(i, i + 1));
  }

  function startDrag(e: PointerEvent, i: number) {
    if (!listEl) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const mids = [...listEl.children].map((li) => {
      const r = li.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    drag = { from: i, over: i, dy: 0, startY: e.clientY, mids };
  }
  function onDrag(e: PointerEvent) {
    if (!drag) return;
    drag.dy = e.clientY - drag.startY;
    const y = drag.mids[drag.from]! + drag.dy;
    // Drop on the slot whose centre is nearest the dragged row's centre.
    drag.over = drag.mids.reduce((best, m, j) => (Math.abs(m - y) < Math.abs(drag!.mids[best]! - y) ? j : best), 0);
  }
  function endDrag() {
    if (!drag) return;
    const { from, over } = drag;
    drag = null;
    if (from !== over) moveAndFocus(from, over);
  }
</script>

<p class="visually-hidden" aria-live="polite">{announce}</p>
<ol class="ranks" bind:this={listEl}>
  {#each items as { s, key, i } (key)}
    <li
      animate:flip={{ duration: flipMs }}
      class:dragging={drag?.from === i}
      class:drop-above={drag && drag.over === i && drag.over < drag.from}
      class:drop-below={drag && drag.over === i && drag.over > drag.from}
      style:transform={drag?.from === i ? `translateY(${drag.dy}px)` : undefined}
    >
      <span class="num tabular" class:first={i === 0} aria-hidden="true">{i + 1}</span>
      {#if s}
        <!-- The row is the keyboard target for Alt+arrow reordering. -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
        <div class="row" tabindex="0" role="group" aria-label={`Number ${i + 1}: ${s.title} by ${s.artist}. Alt plus arrow keys to move.`} onkeydown={(e) => onrowkey(e, i)}>
          <button
            class="grip"
            type="button"
            aria-label={`Drag to reorder ${s.title}`}
            tabindex="-1"
            onpointerdown={(e) => startDrag(e, i)}
            onpointermove={onDrag}
            onpointerup={endDrag}
            onpointercancel={endDrag}
          ><Icon name="grip" /></button>
          <div class="art"><Cover base={s.artwork_base} seed={coverSeed(s)} px={200} develop={fresh.has(s.id)} alt="" /></div>
          <div class="meta">
            <span class="title">{s.title}</span>
            <span class="artist">{s.artist}</span>
          </div>
          <div class="tools">
            <button type="button" class="icon" aria-label={`Move ${s.title} up`} disabled={i === 0} onclick={() => moveAndFocus(i, i - 1)}><Icon name="up" /></button>
            <button type="button" class="icon" aria-label={`Move ${s.title} down`} disabled={i === SLOTS - 1} onclick={() => moveAndFocus(i, i + 1)}><Icon name="down" /></button>
            <button type="button" class="icon" aria-label={`Remove ${s.title}`} onclick={() => remove(i)}><Icon name="close" /></button>
          </div>
        </div>
      {:else}
        <button type="button" class="empty" class:target={target === i} onclick={() => onpickslot(i)}>
          Pick #{i + 1}
        </button>
      {/if}
    </li>
  {/each}
</ol>

<style>
  .ranks { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-2); }
  li {
    display: grid; grid-template-columns: 3.25rem minmax(0, 1fr); align-items: center; gap: var(--s-2);
    position: relative;
    touch-action: pan-y;
  }
  li.dragging { z-index: 2; transition: none; }
  li.dragging .row { background: var(--loden-800); box-shadow: 0 10px 24px -8px oklch(0.10 0.02 118 / 0.7); }
  li.drop-above::before, li.drop-below::after {
    content: ''; position: absolute; left: 3.25rem; right: 0; height: 2px; background: var(--saddle);
  }
  li.drop-above::before { top: calc(-1 * var(--s-1) - 1px); }
  li.drop-below::after { bottom: calc(-1 * var(--s-1) - 1px); }

  .num {
    font-family: var(--font-display);
    font-size: var(--step-44);
    line-height: 1;
    text-align: right;
    color: var(--sage-400);
  }
  .num.first { color: var(--saddle); }

  .row {
    display: grid; grid-template-columns: 28px 64px minmax(0, 1fr) auto; align-items: center; gap: var(--s-3);
    padding: var(--s-2);
    background: var(--loden-900);
    border-radius: var(--radius-sheet);
  }
  .row:focus-visible { outline-offset: 1px; }
  .grip {
    display: grid; place-items: center; width: 28px; height: 44px;
    background: none; border: 0; color: var(--loden-400); cursor: grab; touch-action: none;
  }
  .grip:active { cursor: grabbing; }
  .art { width: 64px; }
  .meta { display: grid; min-width: 0; }
  .title {
    font-weight: 500; line-height: 1.3;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden;
    overflow-wrap: anywhere;
  }
  .artist { font-size: var(--step-14); color: var(--sage-400); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .tools { display: flex; gap: 2px; }
  .icon {
    display: grid; place-items: center; width: 40px; height: 40px;
    background: none; border: 0; border-radius: 8px; color: var(--sage-400); cursor: pointer;
  }
  .icon:hover:not(:disabled) { background: var(--loden-800); color: var(--sage-200); }
  .icon:disabled { color: var(--loden-600); cursor: default; }
  /* On wide pointers, move buttons appear on hover/focus; the remove button stays. */
  @media (hover: hover) and (pointer: fine) {
    .tools .icon:not(:last-child) { opacity: 0; transition: opacity 120ms var(--ease-out); }
    .row:hover .tools .icon, .row:focus-within .tools .icon { opacity: 1; }
  }
  @media (max-width: 420px) {
    .row { grid-template-columns: 24px 52px minmax(0, 1fr) auto; gap: var(--s-2); }
    .art { width: 52px; }
    .tools .icon:not(:last-child) { display: none; }
  }

  .empty {
    min-height: 80px;
    display: flex; align-items: center; padding: 0 var(--s-4);
    background: transparent;
    border: 1px dashed var(--loden-600);
    border-radius: var(--radius-sheet);
    color: var(--sage-400);
    font: inherit; font-weight: 500;
    text-align: left; cursor: pointer;
  }
  .empty:hover { border-color: var(--sage-400); color: var(--sage-200); }
  .empty.target { border-style: solid; border-color: var(--saddle); color: var(--sage-200); }
</style>
