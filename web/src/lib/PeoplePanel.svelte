<script lang="ts">
  // The People tab on /me: who you know. The map is centred on you; people within two
  // steps (your invites, your connections and theirs) are shown in full, everyone else
  // is faded but still tappable. Tapping someone connects you; tapping again removes it.
  // Invites are always connected and can't be removed.
  import { onMount } from 'svelte';
  import Avatar from './Avatar.svelte';
  import { avatarCanvas } from './avatar';
  import { mute } from './colors';
  import { GraphView, type GLink, type GNode } from './graph';
  import { initConnections, isConnected, links, setConnection } from './connections.svelte';
  import { inviteTies, socialDistances, socialEdges } from './social';
  import { activePalette, groundColor, theme } from './theme.svelte';
  import { loadWorld, type Member, type World } from './world';

  let { me }: { me: string } = $props();

  let world = $state<World | null>(null);
  let failed = $state(false);
  let canvas = $state<HTMLCanvasElement | null>(null);
  let stage = $state<HTMLDivElement | null>(null);
  let view: GraphView | null = null;
  let hovered = $state<string | null>(null);
  let note = $state('');
  let query = $state('');
  let showAll = $state(false);

  loadWorld().then(
    (w) => {
      world = w;
      initConnections(w.connections);
    },
    () => (failed = true),
  );

  // The world with your latest taps applied.
  const social = $derived(world ? { members: world.members, connections: links.pairs } : null);
  const ties = $derived(social ? inviteTies(social, me) : new Set<string>());
  const dist = $derived(social ? socialDistances(social, me) : new Map<string, number>());
  const mine = $derived(new Set(links.pairs.flatMap(([a, b]) => (a === me ? [b] : b === me ? [a] : []))));
  const others = $derived(world ? world.members.filter((m) => m.id !== me) : []);
  const inviter = $derived(world?.byId.get(world.byId.get(me)?.referred_by ?? ''));
  const invited = $derived(others.filter((m) => m.referred_by === me));
  const connected = $derived(others.filter((m) => mine.has(m.id) && !ties.has(m.id)).sort(byHandle));
  /** Everyone else, nearest first: the people your circle already knows lead. */
  const candidates = $derived(
    others
      .filter((m) => !ties.has(m.id) && !mine.has(m.id))
      .filter((m) => !query.trim() || m.handle.includes(query.trim().replace(/^@/, '').toLowerCase()))
      .sort((a, b) => (dist.get(a.id) ?? 99) - (dist.get(b.id) ?? 99) || byHandle(a, b)),
  );
  const shownCandidates = $derived(showAll || query.trim() ? candidates : candidates.slice(0, 8));

  function byHandle(a: Member, b: Member) {
    return a.handle.localeCompare(b.handle);
  }

  function toggle(m: Member) {
    if (ties.has(m.id)) {
      note = `@${m.handle} ${m.referred_by === me ? 'joined on your invite' : 'invited you'}, so you're always connected.`;
      return;
    }
    note = '';
    setConnection(me, m.id, !isConnected(me, m.id));
  }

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
    view.useTaste = false;
    view.radius = 2;
    view.onpick = (n) => {
      if (n.id === me || !world) return;
      toggle(world.byId.get(n.id)!);
    };
    view.onhover = (n) => (hovered = n?.handle ?? null);
    const ro = new ResizeObserver(([e]) => view?.resize(e!.contentRect.width, e!.contentRect.height));
    ro.observe(stage);
    return () => {
      ro.disconnect();
      view?.destroy();
    };
  });

  // First load lays everyone out; after that a tap only redraws, so nobody moves under your finger.
  let laidOut = false;
  function push(settle: boolean) {
    if (!world || !social || !view) return;
    const nodes: GNode[] = world.members.map((m) => ({ id: m.id, handle: m.handle, tile: tileFor(m.handle), dist: dist.get(m.id) ?? Infinity }));
    const edges: GLink[] = socialEdges(social).map((e) => ({ source: e.a, target: e.b, kind: e.kind, weight: 1, shared: 0 }));
    view.marked = new Set([...ties, ...mine]);
    view.setData(nodes, edges, me, settle);
    view.setRadius(2);
    if (settle) setTimeout(() => view?.recenter(), 2200); // once the layout has settled
  }

  $effect(() => {
    void theme.id; // re-colour avatars with the palette and ground
    void theme.ground;
    void links.pairs;
    if (!world || !view) return;
    push(!laidOut);
    laidOut = true;
  });
</script>

<section class="people" aria-labelledby="people-h">
  <div class="stage">
    <div class="canvas-wrap" bind:this={stage}>
      <!-- Pointer-only view; the list beside it does the same job. -->
      <canvas bind:this={canvas} aria-hidden="true"></canvas>
      <div class="tools">
        <button type="button" onclick={() => push(true)}>Tidy up</button>
        <button type="button" onclick={() => view?.recenter()}>Re-center</button>
      </div>
      {#if hovered}<p class="hover" aria-hidden="true">@{hovered}</p>{/if}
      {#if failed}<p class="hover error-text">Couldn't load everyone. Reload in a minute.</p>{/if}
    </div>
    <div class="key" aria-hidden="true">
      <span><i class="swatch invite"></i>Invited</span>
      <span><i class="swatch connected"></i>Connected</span>
      <span><i class="ring"></i>Your people</span>
      <span class="faded">Faded: more than two steps away</span>
    </div>
  </div>

  <div class="side">
    <div class="intro">
      <h2 id="people-h">Who you know</h2>
      <p class="help-text">Tap someone on the map or below to connect; tap again to remove. Either of you can undo it. The people they know light up as you go.</p>
    </div>
    <p class="status" aria-live="polite">
      {#if links.error}<span class="error-text">{links.error}</span>{:else if note}{note}{:else if links.pending}Saving…{/if}
    </p>

    {#if world}
      {#if inviter || invited.length}
        <div class="group">
          <h3 class="field-label">Invites</h3>
          <ul>
            {#if inviter}
              <li><Avatar handle={inviter.handle} size={32} /><a href={`/u/${inviter.handle}`}>@{inviter.handle}</a><span class="tag">invited you</span></li>
            {/if}
            {#each invited as m (m.id)}
              <li><Avatar handle={m.handle} size={32} /><a href={`/u/${m.handle}`}>@{m.handle}</a><span class="tag">you invited</span></li>
            {/each}
          </ul>
        </div>
      {/if}

      <div class="group">
        <h3 class="field-label">Connected</h3>
        {#if connected.length}
          <ul>
            {#each connected as m (m.id)}
              <li>
                <Avatar handle={m.handle} size={32} /><a href={`/u/${m.handle}`}>@{m.handle}</a>
                <button type="button" class="toggle" aria-pressed="true" aria-label={`Remove @${m.handle}`} onclick={() => toggle(m)}>Remove</button>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="help-text">No one yet.</p>
        {/if}
      </div>

      <div class="group">
        <label class="field-label" for="people-find">Find someone</label>
        <input id="people-find" class="input" type="search" placeholder="@handle" autocomplete="off" bind:value={query} />
        {#if shownCandidates.length}
          <ul>
            {#each shownCandidates as m (m.id)}
              {@const d = dist.get(m.id)}
              <li class:far={d === undefined || d > 2}>
                <Avatar handle={m.handle} size={32} /><a href={`/u/${m.handle}`}>@{m.handle}</a>
                <button type="button" class="toggle" aria-pressed="false" aria-label={`Connect with @${m.handle}`} onclick={() => toggle(m)}>Connect</button>
              </li>
            {/each}
          </ul>
          {#if !showAll && !query.trim() && candidates.length > shownCandidates.length}
            <button type="button" class="btn btn-quiet more" onclick={() => (showAll = true)}>Show all {candidates.length}</button>
          {/if}
        {:else}
          <p class="help-text">{query.trim() ? `No one called @${query.trim().replace(/^@/, '')}.` : "You're connected to everyone."}</p>
        {/if}
      </div>
    {:else if !failed}
      <p class="help-text" role="status">Loading…</p>
    {/if}
  </div>
</section>

<style>
  .people { display: grid; gap: var(--s-8); }
  @media (min-width: 900px) { .people { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); column-gap: var(--s-12); align-items: start; } }
  /* The map sits on light paper, like the graph page. */
  .stage {
    display: grid; grid-template-rows: minmax(0, 1fr) auto;
    height: min(64vh, 620px); min-height: 360px;
    background: var(--paper-50); color: var(--paper-ink);
    border-radius: var(--radius-sheet); overflow: hidden;
  }
  @media (min-width: 900px) { .stage { position: sticky; top: var(--s-6); } }
  .canvas-wrap { position: relative; min-height: 0; overflow: hidden; }
  canvas { display: block; touch-action: none; cursor: grab; }
  .tools { position: absolute; top: var(--s-3); right: var(--s-3); z-index: 1; display: flex; gap: var(--s-2); }
  .tools button {
    min-height: 36px; padding: 0 var(--s-3); border-radius: 8px;
    border: 1px solid var(--paper-300); background: var(--paper-50); color: var(--paper-ink);
    font: 500 var(--step-14) var(--font-text); cursor: pointer;
  }
  .tools button:hover { border-color: var(--paper-500); }
  .hover { pointer-events: none; position: absolute; left: var(--s-4); bottom: var(--s-3); margin: 0; font-size: var(--step-14); color: var(--paper-500); }
  .key { display: flex; flex-wrap: wrap; gap: var(--s-1) var(--s-4); padding: var(--s-2) var(--s-4); border-top: 1px solid var(--paper-100); font-size: var(--step-14); color: var(--paper-500); }
  .key span { display: inline-flex; align-items: center; gap: var(--s-2); }
  .swatch { display: inline-block; width: 22px; height: 0; border-top: 3px solid var(--edge-invite); filter: brightness(0.75); }
  .swatch.connected { border-top-width: 1.5px; }
  .ring { display: inline-block; width: 12px; height: 12px; border: 1.5px solid var(--paper-ink); border-radius: 3px; }

  .side { display: grid; gap: var(--s-6); align-content: start; }
  .intro { display: grid; gap: var(--s-2); }
  h2 { font-size: var(--step-28); }
  .status { min-height: 1.4em; margin: calc(-1 * var(--s-4)) 0 0; font-size: var(--step-14); color: var(--sage-400); }
  .group { display: grid; gap: var(--s-2); }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-1); }
  li { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; gap: var(--s-3); align-items: center; min-height: 44px; }
  li.far { color: var(--sage-400); }
  li a { color: inherit; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-decoration: none; }
  li a:hover { text-decoration: underline; text-underline-offset: 0.2em; }
  .tag { font-size: var(--step-14); color: var(--sage-400); }
  .toggle {
    min-height: 36px; padding: 0 var(--s-3); border-radius: 8px; cursor: pointer;
    font: 500 var(--step-14) var(--font-text);
    border: 1px solid var(--saddle); background: transparent; color: var(--saddle);
  }
  .toggle:hover { background: var(--saddle); color: var(--loden-950); }
  .toggle[aria-pressed='true'] { border-color: var(--loden-600); color: var(--sage-400); }
  .toggle[aria-pressed='true']:hover { background: var(--loden-800); color: var(--sage-200); }
  .more { justify-self: start; }
</style>
