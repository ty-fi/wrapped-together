<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { CHAMONIX, CHAMONIX_LIST, hash } from '../lib/palette';
  import Cover from '../lib/Cover.svelte';
  import { coverSeed } from '../lib/customCover';
  import DevelopTitle from '../lib/DevelopTitle.svelte';
  import { rankAlbums } from '../lib/ranking';
  import { loadWorld, type World } from '../lib/world';
  import { session } from '../lib/session.svelte';
  import { LIST_YEAR } from '../lib/supabase';

  let world = $state<World | null>(null);
  loadWorld().then((w) => (world = w), () => {});

  // Everyone's #1, as a patchwork. Few lists: cycle them so the field still fills.
  const firsts = $derived.by(() => {
    if (!world) return [];
    const ones = [...world.listsByUser.entries()]
      .map(([uid, ids]) => ({ handle: world!.byId.get(uid)?.handle ?? '', album: world!.albums.get(ids[0]!)! }))
      .filter((x) => x.album);
    if (!ones.length) return [];
    return Array.from({ length: 40 }, (_, i) => ones[i % ones.length]!);
  });
  const top = $derived(world ? rankAlbums(world.items).slice(0, 10) : []);
  const lists = $derived(world?.listsByUser.size ?? 0);

  // Background: the chart's #1, dithered in Chamonix yellow.
  $effect(() => {
    const first = top[0] && world?.albums.get(top[0].album_id);
    setBackdrop({ base: first?.artwork_base ?? null, seed: first ? coverSeed(first) : '', ink: CHAMONIX.yellow });
  });

</script>

<main>
  <section class="hero">
    <div class="patch" aria-hidden="true">
      {#each firsts as f, i (i)}
        <div class="tile"><Cover base={f.album.artwork_base} seed={coverSeed(f.album)} px={200} grid={12} crop={{ zoom: 2.2, fx: 0.5, fy: 0.5 }} /></div>
      {/each}
    </div>
    <div class="band">
      <DevelopTitle text="Wrapped Together" />
      <p class="lede">
        Everyone's favorite albums of the year, wrapped together into one chart.
        {#if lists}{lists} {lists === 1 ? 'list' : 'lists'} in so far.{/if}
        {#if !session.profile}It's invite only, so you'll need a friend's link.{/if}
      </p>
    </div>
  </section>

  {#if top.length}
    <section class="top" aria-labelledby="top-h">
      <h2 id="top-h">The chart so far</h2>
      <ol>
        {#each top as row, i (row.album_id)}
          {@const a = world!.albums.get(row.album_id)!}
          <li>
            <span class="num tabular" class:first={i === 0} aria-hidden="true">{i + 1}</span>
            <div class="art"><Cover base={a.artwork_base} seed={coverSeed(a)} px={200} alt="" /></div>
            <span class="m"><span class="t">{a.title}</span><span class="a">{a.artist}</span></span>
            <span class="pts tabular">{row.points} pts</span>
          </li>
        {/each}
      </ol>
      <p class="links"><a href="/chart">Full chart</a> <a href="/graph">Who's connected</a> {#if session.profile}<a href="/me">Your list</a>{/if}</p>
    </section>
  {:else if world}
    <section class="top">
      <p class="lede quiet">No lists yet for {LIST_YEAR}. {#if session.profile}<a href="/me">Post yours first</a>.{/if}</p>
    </section>
  {/if}
</main>

<style>
  .hero { position: relative; min-height: min(86vh, 820px); display: grid; align-items: end; background: var(--loden-600); overflow: hidden; }
  /* 40 tiles: 4×10 on phones, 8×5 on wide screens, always filling the hero. */
  .patch {
    position: absolute; inset: 0;
    display: grid; grid-template-columns: repeat(4, 1fr); grid-template-rows: repeat(10, 1fr);
  }
  @media (min-width: 900px) {
    .patch { grid-template-columns: repeat(8, 1fr); grid-template-rows: repeat(5, 1fr); }
  }
  .tile { min-height: 0; }
  .tile :global(.cover) { width: 100%; height: 100%; aspect-ratio: auto; }
  .band {
    position: relative;
    background: var(--loden-950);
    padding: var(--s-8) var(--gutter) var(--s-8);
    display: grid; gap: var(--s-4);
    max-width: 52rem;
  }
  .band :global(h1) { font-size: clamp(var(--step-72), 15vw, 10rem); line-height: 0.9; margin-left: -0.04em; }
  .lede { font-size: var(--step-20); color: var(--sage-400); max-width: 40ch; }
  .quiet { color: var(--sage-400); }

  .top {
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 0 auto;
    padding: var(--s-12) var(--gutter) var(--s-18);
    display: grid; gap: var(--s-6);
  }
  h2 { font-size: var(--step-44); }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-3); }
  li { display: grid; grid-template-columns: 3rem 56px minmax(0, 1fr) auto; gap: var(--s-4); align-items: center; }
  .num { font-family: var(--font-display); font-size: var(--step-44); line-height: 1; text-align: right; color: var(--sage-400); }
  .num.first { color: var(--saddle); }
  .m { display: grid; min-width: 0; }
  .t { font-weight: 500; }
  .a { font-size: var(--step-14); color: var(--sage-400); }
  .pts { color: var(--sage-400); font-size: var(--step-14); }
  .links { display: flex; flex-wrap: wrap; gap: var(--s-6); font-weight: 500; }
</style>
