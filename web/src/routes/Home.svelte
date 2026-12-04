<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  import Cover from '../lib/Cover.svelte';
  import { coverSeed } from '../lib/customCover';
  import { rankAlbums } from '../lib/ranking';
  import { firstPick, loadWorld, postedMembers, type World } from '../lib/world';
  import { session } from '../lib/session.svelte';
  import { LIST_YEAR } from '../lib/supabase';
  import { TAB_ORDER, type ListKind } from '../../../supabase/functions/_shared/itunes';

  let world = $state<World | null>(null);
  loadWorld().then((w) => (world = w), () => {});

  // Everyone's #1, as a patchwork. Few lists: cycle them so the field still fills.
  // Each person's #1 from their first posted list (artists, then songs, then albums).
  const firsts = $derived.by(() => {
    if (!world) return [];
    return [...postedMembers(world)]
      .map((uid) => ({ handle: world!.byId.get(uid)?.handle ?? '', album: firstPick(world!, uid)! }))
      .filter((x) => x.album && x.handle);
  });
  // The chart preview has a tab per kind, artists first (no points: just the order).
  const LABEL: Record<ListKind, string> = { artists: 'Artists', songs: 'Songs', albums: 'Albums' };
  const NOUN: Record<ListKind, string> = { artists: 'artist', songs: 'song', albums: 'album' };
  let kind = $state<ListKind>(TAB_ORDER[0]!);
  const topOf = (w: World, k: ListKind) => rankAlbums(w.byKind[k].items).slice(0, 10);
  const top = $derived(world ? topOf(world, kind) : []);
  // Bars show each entry's strength relative to #1 (points stay unpublished on the home page).
  const maxPoints = $derived(Math.max(1, ...top.map((r) => r.points)));
  const onLists = (r: { mentions: number; firsts: number }) =>
    `On ${r.mentions} ${r.mentions === 1 ? 'list' : 'lists'}${r.firsts ? `, #1 on ${r.firsts}` : ''}`;
  const chartHref = $derived(kind === TAB_ORDER[0] ? '/chart' : `/chart?kind=${kind}`);
  const lists = $derived(world ? postedMembers(world).size : 0); // people who've posted anything

  // Background: the #1 of the first kind anyone has posted (artists first), set once
  // when the data is in, so switching tabs doesn't rebuild the field.
  $effect(() => {
    if (!world) return;
    const k = TAB_ORDER.find((x) => world!.byKind[x].items.length) ?? TAB_ORDER[0]!;
    const row = topOf(world, k)[0];
    const first = row && world.byKind[k].entries.get(row.album_id);
    setBackdrop({ base: first?.artwork_base ?? null, seed: first ? coverSeed(first) : '', ink: role('home') });
  });

</script>

<main>
  <!-- One dither per screen: the background field is the picture; the hero itself stays plain. -->
  <section class="hero">
    <div class="band">
      <h1>Wrapped, Together</h1>
      <p class="lede">
        Everyone's favorite albums, songs and artists of the year, wrapped together into one chart.
        {#if lists}{lists} {lists === 1 ? 'person' : 'people'} in so far.{/if}
        {#if !session.profile}It's invite-only in beta, so you'll need a friend's link.{/if}
      </p>
      {#if firsts.length}
        <div class="ones">
          <p class="ones-label">Everyone's #1</p>
          <ul>
            {#each firsts as f (f.handle)}
              <li>
                <a href={`/u/${f.handle}`} title={`@${f.handle}: ${f.album.title}, ${f.album.artist}`}>
                  <Cover base={f.album.artwork_base} seed={coverSeed(f.album)} px={100} alt={`@${f.handle}'s #1: ${f.album.title}${f.album.artist ? ` by ${f.album.artist}` : ''}`} />
                </a>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </div>
  </section>

  {#if world && lists}
    <section class="top" aria-labelledby="top-h">
      <h2 id="top-h">Our {LIST_YEAR}, wrapped, so far</h2>
      <div class="tabs" role="tablist" aria-label="Chart">
        {#each TAB_ORDER as k (k)}
          <button type="button" role="tab" aria-selected={kind === k} onclick={() => (kind = k)}>{LABEL[k]}</button>
        {/each}
      </div>
      {#if top.length}
        <ol>
          {#each top as row, i (row.album_id)}
            {@const a = world.byKind[kind].entries.get(row.album_id)!}
            <li title={onLists(row)}>
              <span class="num tabular" class:first={i === 0} aria-hidden="true">{i + 1}</span>
              <div class="art"><Cover base={a.artwork_base} seed={coverSeed(a)} px={200} alt="" /></div>
              <span class="m">
                <span class="t">{a.title}</span>{#if a.artist}<span class="a">{a.artist}</span>{/if}
                <span class="bar" aria-hidden="true"><i style:width={`${(row.points / maxPoints) * 100}%`}></i></span>
                <span class="visually-hidden">{onLists(row)}</span>
              </span>
            </li>
          {/each}
        </ol>
      {:else}
        <p class="lede quiet">No {NOUN[kind]} lists yet. {#if session.profile}<a href="/me">Post yours</a>.{/if}</p>
      {/if}
      <p class="links"><a href={chartHref}>Full {NOUN[kind]} chart</a> <a href="/graph">Who's connected</a> {#if session.profile}<a href="/me">Your lists</a>{/if}</p>
    </section>
  {:else if world}
    <section class="top">
      <p class="lede quiet">No lists yet for {LIST_YEAR}. {#if session.profile}<a href="/me">Post yours first</a>.{/if}</p>
    </section>
  {/if}
</main>

<style>
  /* The hero is transparent: the dithered background field (the chart's #1) is its picture. */
  .hero {
    min-height: min(78vh, 760px);
    display: grid; align-items: end;
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 0 auto;
  }
  .band {
    padding: var(--s-12) var(--gutter) var(--s-8);
    display: grid; gap: var(--s-6);
  }
  .ones { display: grid; gap: var(--s-2); }
  .ones-label { font-size: var(--step-14); color: var(--sage-400); }
  .ones ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .ones li { width: 56px; }
  .ones a { display: block; outline-offset: 2px; }
  .ones a:hover :global(.cover) { outline: 2px solid var(--saddle); outline-offset: 2px; }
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
  li { display: grid; grid-template-columns: 3rem 56px minmax(0, 1fr); gap: var(--s-4); align-items: center; }
  .num { font-family: var(--font-display); font-size: var(--step-44); line-height: 1; text-align: right; color: var(--sage-400); }
  .num.first { color: var(--saddle); }
  .m { display: grid; min-width: 0; }
  .t { font-weight: 500; }
  .a { font-size: var(--step-14); color: var(--sage-400); }
  /* Relative strength: one thin bar per row, scaled to #1, on a faint track. Square at the start, rounded at the data end. */
  .bar { display: block; height: 6px; margin-top: var(--s-2); max-width: 28rem; background: var(--loden-800); border-radius: 0 3px 3px 0; }
  .bar i { display: block; height: 100%; background: var(--saddle); border-radius: 0 3px 3px 0; transition: width 320ms var(--ease-out); }
  @media (prefers-reduced-motion: reduce) { .bar i { transition: none; } }
  .tabs { display: flex; gap: var(--s-1); border-bottom: 1px solid var(--loden-800); }
  .tabs button {
    background: none; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px;
    min-height: 44px; padding: 0 var(--s-4); cursor: pointer;
    font-family: var(--font-display); font-size: var(--step-28); color: var(--sage-400);
  }
  .tabs button:hover { color: var(--sage-200); }
  .tabs button[aria-selected='true'] { color: var(--sage-200); border-bottom-color: var(--saddle); }
  @media (max-width: 480px) { .tabs button { font-size: var(--step-20); padding: 0 var(--s-3); } }
  .links { display: flex; flex-wrap: wrap; gap: var(--s-6); font-weight: 500; }
</style>
