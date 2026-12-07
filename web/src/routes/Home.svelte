<script lang="ts">
  import { untrack } from 'svelte';
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  import Cover from '../lib/Cover.svelte';
  import { coverSeed } from '../lib/customCover';
  import { affinities, distances, rankAlbums } from '../lib/ranking';
  import { socialEdges } from '../lib/social';
  import { allItems, firstPick, loadWorld, postedMembers, type World } from '../lib/world';
  import { scrollToHash } from '../lib/router.svelte';
  import { session } from '../lib/session.svelte';
  import { LIST_YEAR } from '../lib/supabase';
  import { LIST_KINDS, TAB_ORDER, type ListKind } from '../../../supabase/functions/_shared/itunes';
  import Avatar from '../lib/Avatar.svelte';
  import { averageDistances, pairWhy, tastePairs, whyLine } from '../lib/taste';
  import { allMemberStyles, memberArtists, rankStyles, type MemberStyles } from '../lib/styles';

  let world = $state<World | null>(null);
  loadWorld().then(
    (w) => {
      world = w;
      scrollToHash(); // /#charts (and old /chart links) land on the charts once they're drawn
    },
    () => {},
  );

  // Whose charts: everyone, or (signed in) the people within n steps of you, as on the graph.
  // Remembered per browser; storage can fail (private windows), so it's best effort.
  const SCOPE_KEY = 'wt-chart-scope';
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem(SCOPE_KEY) ?? 'null') as { steps: number; via: 'invites' | 'taste' } | null;
    } catch {
      return null;
    }
  })();
  let steps = $state<number>(saved?.steps ?? 0); // 0 = everyone
  let via = $state<'invites' | 'taste'>(saved?.via ?? 'invites');
  $effect(() => {
    try {
      localStorage.setItem(SCOPE_KEY, JSON.stringify({ steps, via }));
    } catch {
      /* ignore */
    }
  });
  const me = $derived(world && session.profile ? world.byId.get(session.profile.id) ?? null : null);
  /** The people in scope, or null for everyone. */
  const circle = $derived.by(() => {
    if (!world || !me || !steps) return null;
    // 'invites' (the stored name) now means invites and connections.
    const edges: [string, string][] = socialEdges(world).map((e) => [e.a, e.b]);
    if (via === 'taste') for (const p of affinities(allItems(world))) edges.push([p.a, p.b]); // ≥ 2 shared, as on the graph
    return new Set([...distances(me.id, edges)].filter(([, d]) => d <= steps).map(([id]) => id));
  });
  const inScope = (uid: string) => !circle || circle.has(uid);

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
  // ?kind=songs (and old /chart?kind=… links) picks the tab.
  const initial = new URLSearchParams(location.search).get('kind');
  let kind = $state<ListKind>(LIST_KINDS.includes(initial as ListKind) ? (initial as ListKind) : TAB_ORDER[0]!);
  const topOf = (w: World, k: ListKind) => rankAlbums(w.byKind[k].items).slice(0, 10);
  // The whole chart: ten rows to start, "Show all" for the rest.
  let shown = $state(10);
  const ranking = $derived(world ? rankAlbums(world.byKind[kind].items, inScope) : []);
  const top = $derived(ranking.slice(0, shown));
  // Bars show each entry's strength relative to #1 (points stay unpublished on the home page).
  const maxPoints = $derived(Math.max(1, ranking[0]?.points ?? 1));
  const onLists = (r: { mentions: number; firsts: number }) =>
    `On ${r.mentions} ${r.mentions === 1 ? 'list' : 'lists'}${r.firsts ? `, #1 on ${r.firsts}` : ''}`;
  const lists = $derived(world ? postedMembers(world).size : 0); // people who've posted anything

  // Two more charts, about people rather than music.
  type Tab = ListKind | 'styles' | 'tastemakers' | 'pairs';
  let tab = $state<Tab>(untrack(() => kind));
  const pickKind = (k: ListKind) => ((kind = k), (tab = k), (shown = 10));
  const pickTab = (t: Tab) => ((tab = t), (shown = 10));
  const posted = $derived(world ? [...postedMembers(world)].filter(inScope) : []);
  const allPairs = $derived(world ? tastePairs(world) : []);
  const pairs = $derived(allPairs.filter((p) => inScope(p.a) && inScope(p.b)));
  const scopeLists = $derived(posted.length);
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
      if (!inScope(it.user_id)) continue;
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
  const allStyleRows = $derived(world ? rankStyles(styleMix, inScope) : []);
  const styleRows = $derived(allStyleRows.slice(0, shown));
  /** Who has each style in their top three, most into it first. */
  const styleFans = $derived.by(() => {
    const m = new Map<string, { handle: string; share: number }[]>();
    for (const [uid, mix] of styleMix) {
      if (!inScope(uid)) continue;
      for (const st of mix.styles.slice(0, 3)) {
        const l = m.get(st.style) ?? [];
        l.push({ handle: handleOf(uid), share: st.share });
        m.set(st.style, l);
      }
    }
    for (const l of m.values()) l.sort((a, b) => b.share - a.share);
    return m;
  });
  const maxStyle = $derived(Math.max(0.0001, allStyleRows[0]?.score ?? 0));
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
        A year-end list swap for friends, and friends of friends: everyone's favorite albums, songs and artists, wrapped together into one chart.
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
    <section class="top" id="charts" aria-labelledby="top-h">
      <h2 id="top-h">Our {LIST_YEAR}, wrapped, so far</h2>
      {#if me}
        <div class="scope">
          <p class="statement small">
            Charts for
            <label class="pick">
              <span class="visually-hidden">Whose lists to count</span>
              <select bind:value={steps} onchange={() => (shown = 10)}>
                <option value={0}>everyone</option>
                <option value={1}>people within 1 step of you</option>
                <option value={2}>people within 2 steps of you</option>
                <option value={3}>people within 3 steps of you</option>
              </select>
            </label>{#if steps}, counting
              <label class="pick">
                <span class="visually-hidden">What counts as a step</span>
                <select bind:value={via}>
                  <option value="invites">invites and connections</option>
                  <option value="taste">those and shared taste</option>
                </select>
              </label>{/if}
          </p>
          {#if circle}<p class="help-text">{circle.size} {circle.size === 1 ? 'person' : 'people'} including you, {scopeLists} with lists. <a href={`/graph?center=${me.handle}&n=${steps}&via=${via === 'taste' ? 'taste' : 'people'}`}>See them on the graph</a>.</p>{/if}
        </div>
      {/if}
      <div class="tabs" role="tablist" aria-label="Chart">
        {#each TAB_ORDER as k (k)}
          <button type="button" role="tab" aria-selected={tab === k} onclick={() => pickKind(k)}>{LABEL[k]}</button>
        {/each}
        <button type="button" role="tab" aria-selected={tab === 'styles'} onclick={() => pickTab('styles')}>Styles</button>
        <button type="button" role="tab" aria-selected={tab === 'tastemakers'} onclick={() => pickTab('tastemakers')}>Tastemakers</button>
        <button type="button" role="tab" aria-selected={tab === 'pairs'} onclick={() => pickTab('pairs')}>Closest pairs</button>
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
          {#if allStyleRows.length > 10}<button class="btn btn-quiet more" type="button" onclick={() => (shown = shown > 10 ? 10 : allStyleRows.length)}>{shown > 10 ? 'Show top 10' : `Show all ${allStyleRows.length}`}</button>{/if}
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
        {#if ranking.length > 10}<button class="btn btn-quiet more" type="button" onclick={() => (shown = shown > 10 ? 10 : ranking.length)}>{shown > 10 ? 'Show top 10' : `Show all ${ranking.length}`}</button>{/if}
        <p class="help-text">A #1 is worth 10 points and a #10 is worth 1; bars are scaled to #1.</p>
      {:else}
        <p class="lede quiet">{circle ? `No ${NOUN[kind]} lists near you yet.` : `No ${NOUN[kind]} lists yet.`} {#if session.profile}<a href="/me">Post yours</a>.{/if}</p>
      {/if}
      <p class="links"><a href="/graph">See everyone on the graph</a> {#if session.profile}<a href={`/u/${session.profile.handle}`}>Your profile</a>{/if}</p>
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
  /* Handles in the highlight colour; the underline fades in on hover or focus. */
  .who a {
    color: var(--saddle);
    text-decoration: underline; text-decoration-color: transparent; text-underline-offset: 0.2em; text-decoration-thickness: 1px;
    transition: text-decoration-color 150ms var(--ease-out);
  }
  .who a:hover, .who a:focus-visible { text-decoration-color: currentColor; }
  @media (prefers-reduced-motion: reduce) { .who a { transition: none; } }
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
  .scope { display: grid; gap: var(--s-1); }
  .statement.small { font-size: var(--step-20); }
  .more { justify-self: start; }
  .links { display: flex; flex-wrap: wrap; gap: var(--s-6); font-weight: 500; }
</style>
