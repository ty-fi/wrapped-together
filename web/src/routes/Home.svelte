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
  import Avatar from '../lib/Avatar.svelte';
  import { averageDistances, pairWhy, tastePairs, whyLine } from '../lib/taste';
  import { allMemberStyles, memberArtists, rankStyles, type MemberStyles } from '../lib/styles';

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

  // Two more charts, about people rather than music.
  type Tab = ListKind | 'styles' | 'tastemakers' | 'pairs';
  let tab = $state<Tab>(TAB_ORDER[0]!);
  const pickKind = (k: ListKind) => ((kind = k), (tab = k));
  const posted = $derived(world ? [...postedMembers(world)] : []);
  const pairs = $derived(world ? tastePairs(world) : []);
  const handleOf = (id: string) => world?.byId.get(id)?.handle ?? '';
  /** Each member's closest other member. */
  const nearestOf = $derived.by(() => {
    const best = new Map<string, { id: string; w: number }>();
    for (const p of pairs) for (const [x, y] of [[p.a, p.b], [p.b, p.a]] as const) if (!best.has(x) || best.get(x)!.w < p.weight) best.set(x, { id: y, w: p.weight });
    return best;
  });
  // Tastemakers: average taste distance to everyone else, most shared or most singular first.
  let tmWay = $state<'similar' | 'unique'>('similar');
  const tastemakers = $derived.by(() => {
    const d = [...averageDistances(pairs, posted)];
    d.sort((x, y) => (tmWay === 'similar' ? x[1] - y[1] : y[1] - x[1]));
    // The bar means the same in both views: overlap with everyone (1 − average distance),
    // scaled to the most connected member. "Unique" simply lists the shortest bars first.
    const max = Math.max(0.0001, ...d.map(([, dist]) => 1 - dist));
    return d.slice(0, 10).map(([id, dist]) => ({ id, share: (1 - dist) / max }));
  });
  // Closest pairs: the ten most similar pairs of members.
  const closestPairs = $derived.by(() => {
    const top10 = [...pairs].filter((p) => p.weight > 0).sort((x, y) => y.weight - x.weight).slice(0, 10);
    const max = Math.max(0.0001, ...top10.map((p) => p.weight));
    return top10.map((p) => ({ ...p, share: p.weight / max }));
  });
  const enoughPeople = $derived(posted.length >= 3);
  // Who picked each entry of the current kind, best rank first.
  const pickers = $derived.by(() => {
    const m = new Map<number, { handle: string; rank: number }[]>();
    if (!world) return m;
    for (const it of world.byKind[kind].items) {
      const handle = handleOf(it.user_id);
      if (!handle) continue;
      const l = m.get(it.album_id) ?? [];
      l.push({ handle, rank: it.rank });
      m.set(it.album_id, l);
    }
    for (const l of m.values()) l.sort((a, b) => a.rank - b.rank || a.handle.localeCompare(b.handle));
    return m;
  });
  // Why each closest pair is close (related artists, shared styles).
  const styleMix = $derived(world ? allMemberStyles(world) : new Map<string, MemberStyles>());
  const artistsByMember = $derived(world ? memberArtists(world) : new Map<string, Map<string, number>>());
  const pairWhyLine = (a: string, b: string) => (world ? whyLine(pairWhy(world, a, b, artistsByMember, styleMix)) : '');
  // Styles: the Discogs styles of everyone's artists, each person counting equally.
  const styleRows = $derived(world ? rankStyles(styleMix).slice(0, 10) : []);
  /** Who has each style in their top three, most into it first. */
  const styleFans = $derived.by(() => {
    const m = new Map<string, { handle: string; share: number }[]>();
    for (const [uid, mix] of styleMix) {
      for (const st of mix.styles.slice(0, 3)) {
        const l = m.get(st.style) ?? [];
        l.push({ handle: handleOf(uid), share: st.share });
        m.set(st.style, l);
      }
    }
    for (const l of m.values()) l.sort((a, b) => b.share - a.share);
    return m;
  });
  const maxStyle = $derived(Math.max(0.0001, ...styleRows.map((r) => r.score)));
  const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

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
          <button type="button" role="tab" aria-selected={tab === k} onclick={() => pickKind(k)}>{LABEL[k]}</button>
        {/each}
        <button type="button" role="tab" aria-selected={tab === 'styles'} onclick={() => (tab = 'styles')}>Styles</button>
        <button type="button" role="tab" aria-selected={tab === 'tastemakers'} onclick={() => (tab = 'tastemakers')}>Tastemakers</button>
        <button type="button" role="tab" aria-selected={tab === 'pairs'} onclick={() => (tab = 'pairs')}>Closest pairs</button>
      </div>
      {#if tab === 'styles'}
        {#if styleRows.length}
          <ol>
            {#each styleRows as r, i (r.style)}
              <li>
                <span class="num tabular" class:first={i === 0} aria-hidden="true">{i + 1}</span>
                <div class="art"><Cover base={null} seed={coverSeed({ title: r.style, artist: '' })} px={200} alt="" /></div>
                <span class="m">
                  <span class="t">{r.style}</span>
                  <span class="a">{r.top3 ? `A top-three style for ${people(r.top3)}` : `In ${people(r.people)}'s picks`}</span>
                  <span class="bar" aria-hidden="true"><i style:width={`${(r.score / maxStyle) * 100}%`}></i></span>
                  {#if styleFans.get(r.style)?.length}
                    <span class="who">{#each styleFans.get(r.style)! as f, j (f.handle)}{j ? ', ' : ''}<a href={`/u/${f.handle}`}>@{f.handle}</a>{/each}</span>
                  {/if}
                </span>
              </li>
            {/each}
          </ol>
          <p class="help-text">Styles of everyone's artists, from <a href="https://www.discogs.com">Discogs</a>. Each person counts equally; bars are scaled to #1.</p>
        {:else}
          <p class="lede quiet">No styles yet. They come from Discogs once the artist map has matched people's artists.</p>
        {/if}
      {:else if tab === 'tastemakers'}
        <p class="statement">
          Members with taste most
          <label class="pick">
            <span class="visually-hidden">Most similar or most unique</span>
            <select bind:value={tmWay}>
              <option value="similar">similar to</option>
              <option value="unique">unique from</option>
            </select>
          </label>
          everyone else's
        </p>
        {#if enoughPeople}
          <ol>
            {#each tastemakers as t, i (t.id)}
              {@const near = nearestOf.get(t.id)}
              <li>
                <span class="num tabular" class:first={i === 0} aria-hidden="true">{i + 1}</span>
                <a class="art" href={`/u/${handleOf(t.id)}`} aria-hidden="true" tabindex="-1"><Avatar handle={handleOf(t.id)} size={56} /></a>
                <span class="m">
                  <a class="t" href={`/u/${handleOf(t.id)}`}>@{handleOf(t.id)}</a>
                  <span class="a">{near ? `Closest to @${handleOf(near.id)}` : 'No overlap with anyone yet'}</span>
                  <span class="bar" aria-hidden="true"><i style:width={`${t.share * 100}%`}></i></span>
                </span>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="lede quiet">This needs at least three people's lists; {posted.length} so far.</p>
        {/if}
        <p class="help-text">Bars show how much each person's taste overlaps with everyone else's (shared picks and related artists), scaled to the most connected member.</p>
      {:else if tab === 'pairs'}
        {#if closestPairs.length}
          <ol>
            {#each closestPairs as p, i (p.a + p.b)}
              <li>
                <span class="num tabular" class:first={i === 0} aria-hidden="true">{i + 1}</span>
                <span class="duo" aria-hidden="true"><Avatar handle={handleOf(p.a)} size={40} /><Avatar handle={handleOf(p.b)} size={40} /></span>
                <span class="m">
                  <span class="t"><a href={`/u/${handleOf(p.a)}`}>@{handleOf(p.a)}</a> &amp; <a href={`/u/${handleOf(p.b)}`}>@{handleOf(p.b)}</a></span>
                  <span class="a">{p.shared ? `${p.shared} shared ${p.shared === 1 ? 'pick' : 'picks'}` : 'Related artists, no shared picks'}</span>
                  <span class="bar" aria-hidden="true"><i style:width={`${p.share * 100}%`}></i></span>
                  {#if pairWhyLine(p.a, p.b)}<span class="who">{pairWhyLine(p.a, p.b)}</span>{/if}
                </span>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="lede quiet">No two people overlap yet. Pairs show up as more lists come in.</p>
        {/if}
      {:else if top.length}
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
                {#if pickers.get(row.album_id)?.length}
                  <span class="who">{#each pickers.get(row.album_id)! as pk, j (pk.handle)}{j ? ', ' : ''}<a href={`/u/${pk.handle}`}>@{pk.handle}</a> <span class="tabular">#{pk.rank}</span>{/each}</span>
                {/if}
              </span>
            </li>
          {/each}
        </ol>
      {:else}
        <p class="lede quiet">No {NOUN[kind]} lists yet. {#if session.profile}<a href="/me">Post yours</a>.{/if}</p>
      {/if}
      <p class="links">{#if tab === 'tastemakers' || tab === 'pairs' || tab === 'styles'}<a href="/graph">See everyone on the graph</a>{:else}<a href={chartHref}>Full {NOUN[kind]} chart</a>{/if} <a href="/graph">Who's connected</a> {#if session.profile}<a href="/me">Your lists</a>{/if}</p>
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
  a.t, .t a { color: inherit; text-decoration: none; }
  a.t:hover, .t a:hover { text-decoration: underline; text-decoration-color: var(--saddle); text-underline-offset: 0.2em; }
  .duo { display: inline-flex; }
  /* Who picked it (or why two people are close): one quiet line under the bar. */
  .who { font-size: var(--step-14); color: var(--sage-400); margin-top: var(--s-1); line-height: 1.4; }
  .who a { color: var(--sage-200); text-decoration: none; }
  .who a:hover { text-decoration: underline; text-decoration-color: var(--saddle); text-underline-offset: 0.2em; }
  .duo :global(.avatar + .avatar) { margin-left: -14px; outline: 2px solid var(--loden-950); }
  .statement { font-family: var(--font-display); font-size: var(--step-28); line-height: 1.4; text-wrap: balance; }
  .pick select {
    font: inherit; color: var(--saddle); background: transparent; cursor: pointer;
    border: 0; border-bottom: 2px solid var(--loden-600); padding: 0 var(--s-1);
    field-sizing: content;
  }
  .pick select:focus-visible { border-bottom-color: var(--saddle); }
  /* Relative strength: one thin bar per row, scaled to #1, on a faint track. Square at the start, rounded at the data end. */
  .bar { display: block; height: 6px; margin-top: var(--s-2); max-width: 28rem; background: var(--loden-800); border-radius: 0 3px 3px 0; }
  .bar i { display: block; height: 100%; background: var(--saddle); border-radius: 0 3px 3px 0; transition: width 320ms var(--ease-out); }
  @media (prefers-reduced-motion: reduce) { .bar i { transition: none; } }
  .tabs { display: flex; flex-wrap: wrap; gap: var(--s-1); border-bottom: 1px solid var(--loden-800); }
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
