<script lang="ts">
  // A made-up poster, drawn by the real renderer, so new members see what they're building before the controls.
  import { renderPosterFor, type PosterColumn } from './poster';
  import { theme } from './theme.svelte';
  import { LIST_YEAR } from './supabase';

  // Invented picks (no real records): their covers are generated, so nothing loads from the network.
  const col = (title: string, rows: [string, string][]): PosterColumn => ({
    title,
    entries: rows.map(([t, a]) => ({ title: t, artist: a, artwork_base: null })),
  });
  const COLUMNS: PosterColumn[] = [
    col('Top albums', [
      ['Low Tide Choir', 'The Marrows'], ['Glasshouse', 'Juno Vale'], ['Second Spring', 'Fen & Ash'], ['Night Bus', 'Okra Moon'], ['Paper Lanterns', 'Ida Kell'],
      ['Saltwater', 'The Pines'], ['Static Bloom', 'Mira Oduya'], ['Field Notes', 'Lark Hollow'], ['Copper Sky', 'Dee Arno'], ['Small Hours', 'Vesper Club'],
    ]),
    col('Top songs', [
      ['Porch Light', 'Juno Vale'], ['Underpass', 'Okra Moon'], ['Seven Rivers', 'The Marrows'], ['Halfway Home', 'Ida Kell'], ['Neon Orchard', 'Fen & Ash'],
      ['Drift', 'Mira Oduya'], ['Cold Open', 'Dee Arno'], ['Long Way Round', 'The Pines'], ['Little Fires', 'Lark Hollow'], ['Afterglow', 'Vesper Club'],
    ]),
    col("Friends' top albums", [
      ['Glasshouse', 'Juno Vale'], ['Harbour Lights', 'Tom Ferro'], ['Low Tide Choir', 'The Marrows'], ['Wild Card', 'Pia Lund'], ['Gold Coast', 'Arlo Wren'],
      ['Snow Day', 'Kit Marsh'], ['Night Bus', 'Okra Moon'], ['Blue Hour', 'Sela Dunn'], ['Open Road', 'Rue Calder'], ['Echo Park', 'Noor Hadi'],
    ]),
  ];

  let frame = $state<HTMLDivElement | null>(null);
  let failed = $state(false);
  let drawing = 0;
  $effect(() => {
    void theme.id; // the ink and the ground follow the site's palette, like the real poster
    void theme.ground;
    if (!frame) return;
    const mine = ++drawing;
    renderPosterFor('portrait', 'you', LIST_YEAR, COLUMNS, `${location.origin}/i/EXAMPLE`).then(
      (c) => {
        if (mine !== drawing || !frame) return;
        c.setAttribute('aria-hidden', 'true');
        frame.replaceChildren(c);
      },
      () => (failed = true),
    );
  });
</script>

{#if !failed}
  <figure class="example">
    <div class="thumb">
      <div class="canvas" bind:this={frame}></div>
      <!-- Where each caption line sits on a 4:5 poster with three columns (poster.ts: field 360, foot 190 of 1350). -->
      <span class="pin" style="top: 13%">A</span>
      <span class="pin" style="top: 52%">B</span>
      <span class="pin" style="top: 93%">C</span>
    </div>
    <figcaption>
      <p class="lead">An example poster</p>
      <ol>
        <li><span class="n">A</span>The #1 from your first column, as a picture across the top.</li>
        <li><span class="n">B</span>Up to three top 10s: your lists, your friends', or your styles.</li>
        <li><span class="n">C</span>A QR code that opens your invite link, so anyone who sees it can join.</li>
      </ol>
      <p class="help-text">Make yours below, then post it or send it around.</p>
    </figcaption>
  </figure>
{/if}

<style>
  .example {
    margin: 0; width: 100%;
    display: grid; grid-template-columns: 8rem minmax(0, 1fr); gap: var(--s-6); align-items: start;
    padding: var(--s-4); border-radius: var(--radius-sheet);
    background: var(--loden-800);
  }
  @media (min-width: 560px) { .example { grid-template-columns: 9rem minmax(0, 1fr); gap: var(--s-6); } }
  .thumb { position: relative; }
  .canvas {
    aspect-ratio: 4 / 5; background: var(--loden-900);
    box-shadow: 0 10px 24px -12px oklch(0.12 0.02 118 / 0.8);
  }
  .canvas :global(canvas) { width: 100%; height: 100%; display: block; }
  /* Lettered pins (not numbers, which the column menus use) on the poster's right edge, matching the caption. */
  .pin {
    position: absolute; right: -0.6rem; translate: 0 -50%;
    display: grid; place-items: center; width: 1.5rem; height: 1.5rem; border-radius: 999px;
    background: var(--saddle); color: var(--loden-950);
    font: 500 var(--step-14) / 1 var(--font-text);
    box-shadow: 0 0 0 2px var(--loden-800);
  }
  figcaption { display: grid; gap: var(--s-2); align-content: start; }
  .lead { font-weight: 500; color: var(--sage-200); }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-2); font-size: var(--step-14); color: var(--sage-400); }
  li { display: grid; grid-template-columns: 1.375rem minmax(0, 1fr); gap: var(--s-2); align-items: start; }
  .n {
    display: grid; place-items: center; width: 1.375rem; height: 1.375rem; border-radius: 999px;
    background: var(--saddle); color: var(--loden-950); font: 500 var(--step-14) / 1 var(--font-text);
  }
</style>
