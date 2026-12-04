<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { activePalette, groundColor, role, theme } from '../lib/theme.svelte';
  import { avatarCanvas } from '../lib/avatar';
  import { mute } from '../lib/colors';
  import Avatar from '../lib/Avatar.svelte';
  import { pairId, pairWhy, styleMatches as styleMatchSet, tastePairs, whyLine } from '../lib/taste';
  import { allMemberStyles, memberArtists, rankStyles, type MemberStyles } from '../lib/styles';
  import { onMount, untrack } from 'svelte';
  import Cover from '../lib/Cover.svelte';
  import { coverSeed } from '../lib/customCover';
  import { GraphView, type GLink, type GNode, type Layout } from '../lib/graph';
  import { affinities, distances, rankAlbums } from '../lib/ranking';
  import { navigate } from '../lib/router.svelte';
  import { session } from '../lib/session.svelte';
  import { allItems, loadWorld, type World } from '../lib/world';
  import { TAB_ORDER, type ListKind } from '../../../supabase/functions/_shared/itunes';

  let { params }: { params: URLSearchParams } = $props();

  let world = $state<World | null>(null);
  let failed = $state(false);
  let canvas = $state<HTMLCanvasElement | null>(null);
  let stage = $state<HTMLDivElement | null>(null);
  let view: GraphView | null = null;
  let hovered = $state<string | null>(null);
  let shown = $state(10);

  // URL state: /graph?center=sam&n=2&via=invites (read once; the page owns it after that)
  const p0 = untrack(() => params);
  let centerHandle = $state(p0.get('center')?.toLowerCase() ?? '');
  let n = $state(p0.get('n') === 'all' ? Infinity : Math.max(1, Number(p0.get('n')) || 1));
  let via = $state<'invites' | 'taste'>(p0.get('via') === 'taste' ? 'taste' : 'invites');
  let layout = $state<Layout>(p0.get('layout') === 'rings' ? 'rings' : 'taste');

  loadWorld().then((w) => (world = w), () => (failed = true));

  const root = $derived(world?.members.find((m) => !m.referred_by) ?? world?.members[0]);
  const center = $derived(
    (world && centerHandle && world.byHandle.get(centerHandle)) ||
      (world && session.profile && world.byId.get(session.profile.id)) ||
      root ||
      null,
  );

  // Taste counts every kind: shared albums, songs and artists (combined ids).
  const everything = $derived(world ? allItems(world) : []);
  const taste = $derived(world ? affinities(everything) : []); // ≥ 2 shared: counts as a step
  // Related artists count too (the artist map: ListenBrainz + Discogs). `wxyc=off` still works in old links.
  let useRelated = $state(p0.get('related') !== 'off' && p0.get('wxyc') !== 'off');
  const hasRelated = $derived((world?.similar.size ?? 0) > 0);
  /** One weight per pair in 0..1: shared picks, blended with related artists when that's on (lib/taste.ts). */
  const pulls = $derived(world ? tastePairs(world, useRelated) : []);
  // Taste distance = 1 − similarity (the same blend the taste layout pulls with).
  // Style matches: the closest 10% of all member pairs, among pairs with any overlap.
  const STYLE_SHARE = 0.1;
  const maxPull = $derived(Math.max(0.0001, ...pulls.map((p) => p.weight)));
  const byCloseness = $derived([...pulls].filter((p) => p.weight > 0).sort((x, y) => y.weight - x.weight));
  const styleMatches = $derived(styleMatchSet(pulls, world?.members.length ?? 0, STYLE_SHARE));
  // Sidebar: "Shared Media" (the circle chart) or "Shared Taste" (everyone ranked by closeness to the centre).
  let sideTab = $state<'media' | 'taste'>('media');
  /** Everyone with any overlap with the centre person, closest first. */
  const closest = $derived(
    center && world
      ? byCloseness
          .filter((p) => p.a === center.id || p.b === center.id)
          .map((p) => ({ m: world!.byId.get(p.a === center!.id ? p.b : p.a)!, weight: p.weight, shared: p.shared, style: styleMatches.has(pairId(p.a, p.b)) }))
          .filter((x) => x.m)
      : [],
  );
  const noOverlap = $derived(world && center ? world.members.length - 1 - closest.length : 0);
  /** The centre person's nearest members, closest first. */
  const nearest = $derived(center ? byCloseness.filter((p) => p.a === center.id || p.b === center.id).slice(0, 3).map((p) => (p.a === center!.id ? p.b : p.a)) : []);

  const edges = $derived.by(() => {
    if (!world) return [] as [string, string][];
    const inv = world.members.filter((m) => m.referred_by).map((m) => [m.id, m.referred_by!] as [string, string]);
    return via === 'taste' ? [...inv, ...taste.map((p) => [p.a, p.b] as [string, string])] : inv;
  });
  const dist = $derived(center ? distances(center.id, edges) : new Map<string, number>());
  const maxHop = $derived(Math.max(1, ...dist.values()));
  const radius = $derived(Math.min(n, maxHop));
  const everyone = $derived(n >= maxHop);
  const circle = $derived(new Set([...dist].filter(([, d]) => d <= radius).map(([id]) => id)));
  // Why each of the centre person's closest is close (related artists, shared styles).
  const artistsByMember = $derived(world ? memberArtists(world) : new Map<string, Map<string, number>>());
  const styleMix = $derived(world ? allMemberStyles(world) : new Map<string, MemberStyles>());
  const whyFor = (a: string, b: string) => (world ? whyLine(pairWhy(world, a, b, artistsByMember, styleMix)) : '');

  // Circle charts rank one kind at a time, or styles.
  type CircleKind = ListKind | 'styles';
  const CIRCLE_LABEL: Record<CircleKind, string> = { albums: 'albums', songs: 'songs', artists: 'artists', styles: 'styles' };
  let circleKind = $state<CircleKind>(TAB_ORDER[0]!);
  const circleData = $derived(circleKind === 'styles' ? world?.byKind[TAB_ORDER[0]!] : world?.byKind[circleKind]);
  const overallStyles = $derived(circleKind === 'styles' ? rankStyles(styleMix) : []);
  const overallStylePos = $derived(new Map(overallStyles.map((r, i) => [r.style, i + 1])));
  const circleStyles = $derived(circleKind === 'styles' ? rankStyles(styleMix, (u) => circle.has(u)) : []);
  const withLists = $derived(
    world ? [...circle].filter((id) => (circleKind === 'styles' ? styleMix.has(id) : circleData!.listsByUser.has(id))).length : 0,
  );

  const overall = $derived(circleData ? rankAlbums(circleData.items) : []);
  const overallPos = $derived(new Map(overall.map((r, i) => [r.album_id, i + 1])));
  const ranked = $derived(circleData ? rankAlbums(circleData.items, (u) => circle.has(u)) : []);

  const byHop = $derived.by(() => {
    if (!world) return [];
    const groups = new Map<number, string[]>();
    for (const [id, d] of dist) if (d <= radius) groups.set(d, [...(groups.get(d) ?? []), world.byId.get(id)!.handle]);
    return [...groups].sort((a, b) => a[0] - b[0]);
  });

  $effect(() => {
    if (!centerHandle && center) centerHandle = center.handle;
  });

  // Keep the URL in sync without adding history entries for every click.
  $effect(() => {
    if (!center) return;
    const q = new URLSearchParams({ center: center.handle, n: everyone ? 'all' : String(radius), via, layout });
    if (!useRelated) q.set('related', 'off');
    const next = `/graph?${q}`;
    if (location.pathname + location.search !== next) history.replaceState(null, '', next);
  });

  // Nodes are members' avatars (6×6 blocks in muted palette colours, as elsewhere).
  // They depend on the palette and ground, so the cache is keyed by both.
  const tiles = new Map<string, HTMLCanvasElement>();
  function tileFor(handle: string): HTMLCanvasElement {
    const key = `${theme.id}|${theme.ground}|${handle}`;
    let c = tiles.get(key);
    if (!c) {
      c = avatarCanvas(handle, activePalette().colors.map((x) => mute(x, 0.6)), groundColor('loden-800'));
      tiles.set(key, c);
    }
    return c;
  }

  onMount(() => {
    if (!canvas || !stage) return;
    view = new GraphView(canvas);
    view.onpick = (node) => {
      if (node.handle === center?.handle) navigate(`/u/${node.handle}`);
      else centerHandle = node.handle;
    };
    view.onhover = (node) => (hovered = node?.handle ?? null);
    const ro = new ResizeObserver(([e]) => view?.resize(e!.contentRect.width, e!.contentRect.height));
    ro.observe(stage);
    return () => {
      ro.disconnect();
      view?.destroy();
    };
  });

  // Push data into the view when the world, centre or edge set changes.
  $effect(() => {
    if (!world || !center || !view) return;
    void theme.id; // re-colour avatars when the palette or ground changes
    void theme.ground;
    const nodes: GNode[] = world.members.map((m) => ({ id: m.id, handle: m.handle, tile: tileFor(m.handle), dist: dist.get(m.id) ?? Infinity }));
    const links: GLink[] = [
      ...world.members.filter((m) => m.referred_by).map((m) => ({ source: m.id, target: m.referred_by!, kind: 'invite' as const, weight: 1, shared: 0 })),
      // The layout wants 1 = the closest pair in the group (closeness itself is absolute, 0..1).
      ...pulls.map((p) => ({ source: p.a, target: p.b, kind: 'taste' as const, weight: p.weight / maxPull, shared: p.shared })),
    ];
    view.showTaste = via === 'taste';
    view.layout = layout;
    void theme.id; // repaint nodes and links when the palette or ground changes
    void theme.ground;
    view.setData(nodes, links, center.id);
    view.setRadius(radius);
    view.styleMatches = styleMatches;
    view.focus = nearest;
    view.draw();
  });

  $effect(() => {
    view?.setRadius(radius);
  });

  $effect(() => setBackdrop({ ink: role('graph') }));

</script>

<main class="graph">
  <header class="head">
    <h1>Who's connected</h1>
    <p class="sub">
      {#if layout === 'taste'}{useRelated ? 'People with more in common pull closer together: shared picks, and related artists (listened to together, or sharing styles, labels and collaborators).' : 'People with more picks in common pull closer together.'} Drag anyone to shake things up.{:else}Rings are steps away from the person in the middle.{/if}
      Tap someone to put them in the middle; tap again to open their list.
    </p>
  </header>

  {#if failed}
    <p class="pad error-text">Couldn't load the graph. Reload in a minute.</p>
  {/if}

  <div class="layout">
    <div class="stage">
      <div class="view-tabs" role="tablist" aria-label="Arrange people">
        <button type="button" role="tab" aria-selected={layout === 'taste'} onclick={() => (layout = 'taste')}>By taste</button>
        <button type="button" role="tab" aria-selected={layout === 'rings'} onclick={() => (layout = 'rings')}>By invite</button>
      </div>
      <div class="canvas-wrap" bind:this={stage}>
        <!-- Pointer-only view; the circle control and the list below carry the same information. -->
        <canvas bind:this={canvas} aria-hidden="true"></canvas>
        <button class="recenter" type="button" onclick={() => view?.recenter()}>Re-center</button>
        {#if hovered}<p class="hover" aria-hidden="true">@{hovered}</p>{/if}
      </div>
      <div class="key" aria-hidden="true">
        <span><i class="swatch invite"></i>Invited</span>
        <span><i class="swatch style"></i>Style match (closest 10% of pairs)</span>
        <span><i class="swatch near"></i>Nearest 3 to {center ? `@${center.handle}` : 'the centre'}</span>
      </div>
      {#if layout === 'taste' && hasRelated}
        <div class="stage-foot">
          <label class="related">
            <input type="checkbox" bind:checked={useRelated} />
            <span>Count related artists, from <a href="https://listenbrainz.org">ListenBrainz</a> and <a href="https://www.discogs.com">Discogs</a></span>
          </label>
        </div>
      {/if}
    </div>

    <aside class="sheet" aria-labelledby="circle-h">
      {#if world && center}
        <div class="tabs" role="tablist" aria-label="Sidebar">
          <button type="button" role="tab" id="tab-media" aria-selected={sideTab === 'media'} aria-controls="panel-media" onclick={() => (sideTab = 'media')}>Shared Media</button>
          <button type="button" role="tab" id="tab-taste" aria-selected={sideTab === 'taste'} aria-controls="panel-taste" onclick={() => (sideTab = 'taste')}>Shared Taste</button>
        </div>
        {#if sideTab === 'media'}
        <div class="panel" id="panel-media" role="tabpanel" aria-labelledby="tab-media">
        <div class="control">
          <h2 id="circle-h" class="line">
            Top
            <label class="who">
              <span class="visually-hidden">What to rank</span>
              <select bind:value={circleKind}>
                {#each TAB_ORDER as k (k)}<option value={k}>{CIRCLE_LABEL[k]}</option>{/each}
                <option value="styles">{CIRCLE_LABEL.styles}</option>
              </select>
            </label>
            within
            <span class="stepper">
              <button type="button" aria-label="Fewer steps" disabled={radius <= 1} onclick={() => (n = Math.max(1, radius - 1))}>−</button>
              <output aria-live="polite">{everyone ? 'all' : radius}</output>
              <button type="button" aria-label="More steps" disabled={everyone} onclick={() => (n = radius + 1 >= maxHop ? Infinity : radius + 1)}>+</button>
            </span>
            of
            <label class="who">
              <span class="visually-hidden">Centre person</span>
              <select bind:value={centerHandle}>
                {#each world.members as m (m.id)}<option value={m.handle}>@{m.handle}</option>{/each}
              </select>
            </label>,
            counting
            <label class="who">
              <span class="visually-hidden">What counts as a step</span>
              <select bind:value={via}>
                <option value="invites">invites</option>
                <option value="taste">invites and shared taste</option>
              </select>
            </label>
          </h2>
          <p class="help-text">{circle.size} {circle.size === 1 ? 'person' : 'people'}, {withLists} with {circleKind === 'styles' ? 'styles' : 'lists'}.{#if withLists > 0 && withLists < 3}{' '}One or two lists are driving this.{/if}</p>
        </div>

        {#if circleKind === 'styles'}
          {#if circleStyles.length}
            <ol class="ranked">
              {#each circleStyles.slice(0, shown) as r, i (r.style)}
                {@const delta = overallStylePos.get(r.style)! - (i + 1)}
                <li>
                  <span class="num tabular" class:first={i === 0}>{i + 1}</span>
                  <div class="art"><Cover base={null} seed={coverSeed({ title: r.style, artist: '' })} px={100} alt="" /></div>
                  <span class="m"><span class="t">{r.style}</span><span class="a">{r.top3 ? `Top three for ${r.top3} of ${r.people}` : `In ${r.people} ${r.people === 1 ? "person's" : "people's"} picks`}</span></span>
                  <span class="stats tabular">
                    <span class="delta" class:up={delta > 0} title="Compared with everyone's styles">{everyone ? '' : delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '='}</span>
                  </span>
                </li>
              {/each}
            </ol>
            {#if circleStyles.length > shown}<button class="btn btn-quiet" type="button" onclick={() => (shown = 25)}>Show more</button>{/if}
            <p class="help-text">Styles of this circle's artists, from <a href="https://www.discogs.com">Discogs</a>; each person counts equally.{#if !everyone}{' '}+/− compares with everyone's styles.{/if}</p>
          {:else}
            <p class="help-text">No styles for this circle yet. They come from Discogs once the artist map has matched people's artists.</p>
          {/if}
        {:else if ranked.length}
          <ol class="ranked">
            {#each ranked.slice(0, shown) as r, i (r.album_id)}
              {@const a = circleData!.entries.get(r.album_id)!}
              {@const delta = overallPos.get(r.album_id)! - (i + 1)}
              <li>
                <span class="num tabular" class:first={i === 0}>{i + 1}</span>
                <div class="art"><Cover base={a.artwork_base} seed={coverSeed(a)} px={100} alt="" /></div>
                <span class="m"><span class="t">{a.title}</span><span class="a">{a.artist}</span></span>
                <span class="stats tabular">
                  <span>{r.points} pts · {r.mentions}</span>
                  <span class="delta" class:up={delta > 0} title="Compared with the overall chart">{everyone ? '' : delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '='}</span>
                </span>
              </li>
            {/each}
          </ol>
          {#if ranked.length > shown}<button class="btn btn-quiet" type="button" onclick={() => (shown = 25)}>Show more</button>{/if}
          {#if !everyone}<p class="help-text">+/− is the album's place here compared with the overall chart.</p>{/if}
        {:else}
          <p class="help-text">No one in this circle has posted a list yet.</p>
        {/if}
        </div>
        {:else}
        <div class="panel" id="panel-taste" role="tabpanel" aria-labelledby="tab-taste">
          <div class="control">
            <h2 class="line">
              Closest to
              <label class="who">
                <span class="visually-hidden">Person</span>
                <select bind:value={centerHandle}>
                  {#each world.members as m (m.id)}<option value={m.handle}>@{m.handle}</option>{/each}
                </select>
              </label>
            </h2>
            <p class="help-text">Ranked by shared picks and related artists. Style matches are the closest 10% of all pairs. Tap someone to put them in the middle.</p>
          </div>
          {#if closest.length}
            <ol class="near">
              {#each closest as c, i (c.m.id)}
                <li class:top={i < 3} style:--near={i < 3 ? [0.9, 0.6, 0.35][i] : 0}>
                  <span class="num tabular">{i + 1}</span>
                  <button type="button" class="who-row" onclick={() => (centerHandle = c.m.handle)}>
                    <Avatar handle={c.m.handle} size={32} />
                    <span class="m">
                      <span class="t">@{c.m.handle}</span>
                      <span class="a">{c.shared ? `${c.shared} shared ${c.shared === 1 ? 'pick' : 'picks'}` : 'Related artists'}{#if c.style}{' · '}<span class="style-tag">Style match</span>{/if}</span>
                      {#if i < 10}{@const why = whyFor(center.id, c.m.id)}{#if why}<span class="why">{why}</span>{/if}{/if}
                      <span class="bar" aria-hidden="true"><i style:width={`${(c.weight / closest[0]!.weight) * 100}%`}></i></span>
                    </span>
                  </button>
                </li>
              {/each}
            </ol>
          {:else}
            <p class="help-text">No overlap with anyone yet. Once more people post lists, the closest show up here.</p>
          {/if}
          {#if noOverlap > 0 && closest.length}<p class="help-text">No overlap yet with {noOverlap} {noOverlap === 1 ? 'other person' : 'others'}.</p>{/if}
        </div>
        {/if}
      {:else if !failed}
        <p class="help-text" role="status">Loading…</p>
      {/if}
    </aside>
  </div>

  {#if world}
    <section class="pad text" aria-labelledby="people-h">
      <h2 id="people-h">People in this circle</h2>
      {#each byHop as [hop, handles] (hop)}
        <p><span class="hop">{hop === 0 ? 'Centre' : `${hop} ${hop === 1 ? 'step' : 'steps'}`}</span> {#each handles as h, i (h)}{i ? ', ' : ''}<a href={`/u/${h}`}>@{h}</a>{/each}</p>
      {/each}
    </section>
  {/if}
</main>

<style>
  .graph { padding-bottom: var(--s-18); }
  .head, .pad {
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 0 auto;
    padding: var(--s-8) var(--gutter) var(--s-6);
    display: grid; gap: var(--s-3);
  }
  h1 { font-size: clamp(var(--step-44), 9vw, var(--step-72)); }
  .sub { color: var(--sage-400); max-width: 60ch; }
  .tabs { display: flex; gap: var(--s-1); border-bottom: 1px solid var(--loden-800); margin-bottom: calc(-1 * var(--s-2)); }
  .tabs button {
    background: none; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px;
    min-height: 44px; padding: 0 var(--s-3); cursor: pointer;
    font-family: var(--font-display); font-size: var(--step-20); color: var(--sage-400);
  }
  .tabs button:hover { color: var(--sage-200); }
  .tabs button[aria-selected='true'] { color: var(--sage-200); border-bottom-color: var(--saddle); }
  /* Same column as the text above: the canvas starts where the heading does. */
  .layout {
    display: grid; gap: var(--s-4);
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 0 auto; padding: 0 var(--gutter);
  }
  @media (min-width: 1000px) { .layout { grid-template-columns: minmax(0, 1fr) 420px; } }
  /* The graph sits on light paper: clarity first, since the picture gets busy. */
  .stage {
    display: grid; grid-template-rows: auto minmax(0, 1fr) auto;
    height: min(72vh, 720px); min-height: 380px;
    background: var(--paper-50); color: var(--paper-ink);
    border-radius: var(--radius-sheet); overflow: hidden;
  }
  .canvas-wrap { position: relative; min-height: 0; overflow: hidden; }
  .view-tabs { display: flex; gap: var(--s-1); padding: 0 var(--s-2); border-bottom: 1px solid var(--paper-100); }
  .view-tabs button {
    background: none; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px;
    min-height: 44px; padding: 0 var(--s-3); cursor: pointer;
    font: 500 var(--step-14) var(--font-text); color: var(--paper-500);
  }
  .view-tabs button:hover { color: var(--paper-ink); }
  .view-tabs button[aria-selected='true'] { color: var(--paper-ink); border-bottom-color: var(--saddle); }
  .stage-foot { padding: var(--s-2) var(--s-4); border-top: 1px solid var(--paper-100); }
  .stage { grid-template-rows: auto minmax(0, 1fr) auto auto; }
  .key { display: flex; flex-wrap: wrap; gap: var(--s-1) var(--s-4); padding: var(--s-2) var(--s-4); border-top: 1px solid var(--paper-100); font-size: var(--step-14); color: var(--paper-500); }
  .key span { display: inline-flex; align-items: center; gap: var(--s-2); }
  .swatch { display: inline-block; width: 22px; height: 0; border-top: 2px solid var(--edge-invite); }
  .swatch.invite { filter: brightness(0.75); }
  .swatch.style { border-top: 2px solid var(--edge-taste); filter: brightness(0.75); }
  .swatch.near { border-top: 4px dotted var(--edge-taste); filter: brightness(0.75); }
  canvas { display: block; touch-action: none; cursor: grab; }
  .related { display: flex; gap: var(--s-2); align-items: center; min-height: 36px; font-size: var(--step-14); color: var(--paper-500); cursor: pointer; }
  .related input { accent-color: var(--saddle); width: 18px; height: 18px; margin: 0; flex: none; }
  .related a { color: var(--paper-ink); }
  .recenter {
    position: absolute; top: var(--s-3); right: var(--s-3); z-index: 1;
    min-height: 36px; padding: 0 var(--s-3); border-radius: 8px;
    border: 1px solid var(--paper-300); background: var(--paper-50); color: var(--paper-ink);
    font: 500 var(--step-14) var(--font-text); cursor: pointer;
  }
  .recenter:hover { border-color: var(--paper-500); }
  .hover { pointer-events: none; position: absolute; left: var(--s-4); bottom: var(--s-3); margin: 0; font-size: var(--step-14); color: var(--paper-500); }
  .sheet { background: var(--loden-900); padding: var(--s-6) var(--s-4); display: grid; gap: var(--s-6); align-content: start; border-radius: var(--radius-sheet); }
  @media (min-width: 1000px) { .sheet { max-height: min(72vh, 720px); min-height: 380px; overflow-y: auto; padding: var(--s-6); } }
  .control { display: grid; gap: var(--s-4); }
  .line { font-size: var(--step-28); line-height: 1.5; }
  .stepper { display: inline-flex; align-items: center; gap: 2px; vertical-align: middle; background: var(--loden-800); border-radius: 999px; padding: 2px; }
  .stepper button {
    width: 36px; height: 36px; border-radius: 999px; border: 0; background: transparent;
    color: var(--sage-200); font-family: var(--font-text); font-size: var(--step-20); cursor: pointer;
  }
  .stepper button:hover:not(:disabled) { background: var(--loden-600); }
  .stepper button:disabled { color: var(--loden-600); cursor: default; }
  .stepper output { min-width: 2ch; text-align: center; font-family: var(--font-display); color: var(--saddle); }
  .who select {
    font: inherit; color: var(--saddle); background: transparent;
    border: 0; border-bottom: 2px solid var(--loden-600); padding: 0 var(--s-1); cursor: pointer; max-width: 100%;
    field-sizing: content; /* as wide as the chosen option, where supported */
  }
  .who select:focus-visible { border-bottom-color: var(--saddle); }
  .panel { display: grid; gap: var(--s-6); align-content: start; }
  .near { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-1); }
  .near li { display: grid; grid-template-columns: 2rem minmax(0, 1fr); gap: var(--s-2); align-items: center; border-left: 3px solid oklch(from var(--saddle) l c h / var(--near)); padding-left: var(--s-2); }
  .near .num { font-family: var(--font-display); font-size: var(--step-20); text-align: right; color: var(--sage-400); }
  .near li.top .num { color: var(--saddle); }
  .who-row { display: grid; grid-template-columns: 32px minmax(0, 1fr); gap: var(--s-3); align-items: center; width: 100%; padding: var(--s-2); border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .who-row:hover { background: var(--loden-800); }
  .style-tag { color: var(--saddle); }
  .why { font-size: var(--step-14); color: var(--sage-400); line-height: 1.35; }
  .near .bar { display: block; height: 4px; margin-top: var(--s-1); background: var(--loden-800); border-radius: 0 2px 2px 0; }
  .near .bar i { display: block; height: 100%; background: var(--saddle); border-radius: 0 2px 2px 0; }
  .ranked { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-2); }
  .ranked li { display: grid; grid-template-columns: 2rem 40px minmax(0, 1fr) auto; gap: var(--s-3); align-items: center; }
  .num { font-family: var(--font-display); font-size: var(--step-28); line-height: 1; text-align: right; color: var(--sage-400); }
  .num.first { color: var(--saddle); }
  .m { display: grid; min-width: 0; }
  .t { font-weight: 500; font-size: var(--step-14); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .a { font-size: var(--step-14); color: var(--sage-400); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .stats { display: grid; justify-items: end; font-size: var(--step-14); color: var(--sage-400); }
  .delta.up { color: var(--saddle); }
  .text p { color: var(--sage-400); }
  .hop { color: var(--sage-200); font-weight: 500; margin-right: var(--s-2); }
</style>
