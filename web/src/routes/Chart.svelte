<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  import Cover from '../lib/Cover.svelte';
  import { coverSeed } from '../lib/customCover';
  import { rankAlbums } from '../lib/ranking';
  import { loadWorld, type World } from '../lib/world';
  import { LIST_KINDS, TAB_ORDER, type ListKind } from '../../../supabase/functions/_shared/itunes';
  import { LIST_YEAR } from '../lib/supabase';

  let world = $state<World | null>(null);
  let failed = $state(false);
  let open = $state<number | null>(null);
  let hot = $state<number | null>(null);
  let shown = $state(50);

  loadWorld().then((w) => (world = w), () => (failed = true));

  const LABEL: Record<ListKind, string> = { albums: 'Albums', songs: 'Songs', artists: 'Artists' };
  // ?kind=songs|albums picks the tab (the first in TAB_ORDER, artists, by default).
  const initial = new URLSearchParams(location.search).get('kind') as ListKind | null;
  let kind = $state<ListKind>(initial && LIST_KINDS.includes(initial) ? initial : TAB_ORDER[0]!);
  function selectKind(k: ListKind) {
    kind = k;
    open = null;
    shown = 50;
    history.replaceState(null, '', k === TAB_ORDER[0] ? '/chart' : `/chart?kind=${k}`);
  }

  const data = $derived(world?.byKind[kind]);
  const ranking = $derived(data ? rankAlbums(data.items) : []);
  const lists = $derived(data?.listsByUser.size ?? 0);
  const noun = $derived(kind === 'albums' ? 'albums' : kind === 'songs' ? 'songs' : 'artists');

  function listedBy(albumId: number) {
    if (!world || !data) return [];
    return data.items
      .filter((i) => i.album_id === albumId)
      .sort((a, b) => a.rank - b.rank)
      .map((i) => ({ handle: world!.byId.get(i.user_id)?.handle ?? '?', rank: i.rank }));
  }

  $effect(() => {
    if (!world) return;
    const first = ranking[0] && data?.entries.get(ranking[0].album_id);
    setBackdrop({ base: first?.artwork_base ?? null, seed: first ? coverSeed(first) : '', ink: role('chart') });
  });

</script>

<main class="chart">
  <header>
    <h1>Our {LIST_YEAR}, wrapped</h1>
    {#if world}
      <p class="sub">{LIST_YEAR} · {lists} {lists === 1 ? 'list' : 'lists'} · {ranking.length} {noun}. A #1 scores 10 points, a #10 scores 1.</p>
    {/if}
    <div class="tabs" role="tablist" aria-label="Chart">
      {#each TAB_ORDER as k (k)}
        <button type="button" role="tab" aria-selected={kind === k} onclick={() => selectKind(k)}>{LABEL[k]}</button>
      {/each}
    </div>
  </header>

  {#if failed}
    <p class="error-text">Couldn't load the chart. Reload in a minute.</p>
  {:else if !world}
    <p class="help-text" role="status">Loading…</p>
  {:else if !ranking.length}
    <p class="sub">No {noun} lists yet. This chart fills in as people post them.</p>
  {:else}
    <table>
      <thead>
        <tr>
          <th scope="col" class="r"><span class="visually-hidden">Rank</span></th>
          <th scope="col" colspan="2">{LABEL[kind].slice(0, -1)}</th>
          <th scope="col" class="n">Points</th>
          <th scope="col" class="n">Lists</th>
        </tr>
      </thead>
      <tbody>
        {#each ranking.slice(0, shown) as row, i (row.album_id)}
          {@const a = data!.entries.get(row.album_id)!}
          <tr
            class:open={open === row.album_id}
            onpointerenter={() => (hot = row.album_id)}
            onpointerleave={() => (hot = null)}
          >
            <td class="r tabular" class:top={i === 0}>{i + 1}</td>
            <td class="art"><Cover base={a.artwork_base} seed={coverSeed(a)} px={200} dither hoverDevelop active={hot === row.album_id || open === row.album_id} alt="" /></td>
            <td class="album">
              <button
                type="button"
                aria-expanded={open === row.album_id}
                onfocus={() => (hot = row.album_id)}
                onblur={() => (hot = null)}
                onclick={() => (open = open === row.album_id ? null : row.album_id)}
              >
                <span class="title">{a.title}</span>
                {#if a.artist}<span class="artist">{a.artist}</span>{/if}
              </button>
              {#if open === row.album_id}
                <p class="who">
                  {#each listedBy(row.album_id) as w, j (w.handle)}{j ? ', ' : ''}<a href={`/u/${w.handle}`}>@{w.handle}</a> <span class="tabular">#{w.rank}</span>{/each}
                </p>
              {/if}
            </td>
            <td class="n tabular">{row.points}</td>
            <td class="n tabular">{row.mentions}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if ranking.length > shown}
      <button class="btn btn-quiet more" type="button" onclick={() => (shown += 50)}>Show {Math.min(50, ranking.length - shown)} more</button>
    {/if}
  {/if}
</main>

<style>
  .chart {
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 0 auto;
    padding: var(--s-8) var(--gutter) var(--s-18);
    display: grid; gap: var(--s-8);
  }
  header { display: grid; gap: var(--s-3); }
  .tabs { display: flex; gap: var(--s-1); margin-top: var(--s-3); border-bottom: 1px solid var(--loden-800); }
  .tabs button {
    background: none; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px;
    padding: var(--s-2) var(--s-4); cursor: pointer;
    font-family: var(--font-display); font-size: var(--step-20); color: var(--sage-400);
  }
  .tabs button:hover { color: var(--sage-200); }
  .tabs button[aria-selected='true'] { color: var(--sage-200); border-bottom-color: var(--saddle); }
  h1 { font-size: clamp(var(--step-44), 9vw, var(--step-72)); }
  .sub { color: var(--sage-400); font-size: var(--step-16); max-width: 60ch; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: var(--step-14); font-weight: 500; color: var(--sage-400); padding: 0 var(--s-2) var(--s-3); border-bottom: 1px solid var(--loden-600); }
  td { padding: var(--s-3) var(--s-2); border-bottom: 1px solid var(--loden-800); vertical-align: middle; }
  tr:hover td, tr.open td { background: var(--loden-900); }
  .r { width: 3.5rem; text-align: right; font-family: var(--font-display); font-size: var(--step-28); color: var(--sage-400); }
  .r.top { color: var(--saddle); }
  .art { width: 72px; }
  .art :global(.cover) { width: 56px; }
  .album button {
    display: grid; text-align: left; width: 100%;
    background: none; border: 0; padding: 0; cursor: pointer; color: inherit;
  }
  .title { font-weight: 500; }
  .artist { font-size: var(--step-14); color: var(--sage-400); }
  .who { margin-top: var(--s-2); font-size: var(--step-14); color: var(--sage-400); }
  .n { text-align: right; width: 4.5rem; font-variant-numeric: tabular-nums; }
  @media (max-width: 560px) {
    .r { width: 2.25rem; font-size: var(--step-20); }
    .art { width: 52px; }
    .art :global(.cover) { width: 44px; }
    .n:last-child { display: none; }
  }
  .more { justify-self: start; }
</style>
