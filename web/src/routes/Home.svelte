<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  import Cover from '../lib/Cover.svelte';
  import { coverSeed } from '../lib/customCover';
  import { rankAlbums } from '../lib/ranking';
  import { firstPick, loadWorld, postedMembers, type World } from '../lib/world';
  import { session } from '../lib/session.svelte';
  import { LIST_YEAR } from '../lib/supabase';

  let world = $state<World | null>(null);
  loadWorld().then((w) => (world = w), () => {});

  // Everyone's #1, as a patchwork. Few lists: cycle them so the field still fills.
  // Each person's #1 from their first posted list (albums, then songs, then artists).
  const firsts = $derived.by(() => {
    if (!world) return [];
    return [...postedMembers(world)]
      .map((uid) => ({ handle: world!.byId.get(uid)?.handle ?? '', album: firstPick(world!, uid)! }))
      .filter((x) => x.album && x.handle);
  });
  const top = $derived(world ? rankAlbums(world.items).slice(0, 10) : []);
  const lists = $derived(world ? postedMembers(world).size : 0); // people who've posted anything

  // Background: the chart's #1, once the data is in (so it builds once, not grooves first).
  $effect(() => {
    if (!world) return;
    const first = top[0] && world?.albums.get(top[0].album_id);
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

  {#if top.length}
    <section class="top" aria-labelledby="top-h">
      <h2 id="top-h">Our {LIST_YEAR}, wrapped, so far</h2>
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
      <p class="links"><a href="/chart?kind=albums">Full album chart</a> <a href="/chart">Artists</a> <a href="/chart?kind=songs">Songs</a> <a href="/graph">Who's connected</a> {#if session.profile}<a href="/me">Your lists</a>{/if}</p>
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
  li { display: grid; grid-template-columns: 3rem 56px minmax(0, 1fr) auto; gap: var(--s-4); align-items: center; }
  .num { font-family: var(--font-display); font-size: var(--step-44); line-height: 1; text-align: right; color: var(--sage-400); }
  .num.first { color: var(--saddle); }
  .m { display: grid; min-width: 0; }
  .t { font-weight: 500; }
  .a { font-size: var(--step-14); color: var(--sage-400); }
  .pts { color: var(--sage-400); font-size: var(--step-14); }
  .links { display: flex; flex-wrap: wrap; gap: var(--s-6); font-weight: 500; }
</style>
