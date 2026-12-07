<script lang="ts">
  // /admin: connect any two members (admins only; the database checks too). Pick a person,
  // then connect or remove the people they know. Same rules as the People tab: invites are
  // always connected, and the last tap wins. Changes go out one at a time, in tap order.
  import Avatar from '../lib/Avatar.svelte';
  import { session } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { applyOps, inviteTies } from '../lib/social';
  import { loadWorld, refreshWorld, type Member } from '../lib/world';

  type Link = { a: string; b: string; added_by: string | null; created_at: string };

  let members = $state<Member[]>([]);
  let linkRows = $state<Link[]>([]);
  let loadError = $state('');
  let loaded = $state(false);
  let error = $state('');
  let pending = $state(0);
  let selected = $state<string | null>(null);
  let pickQuery = $state('');
  let findQuery = $state('');
  let showAllLog = $state(false);
  let detail = $state<HTMLElement | null>(null);

  const isAdmin = $derived(!!session.profile?.is_admin);

  async function load() {
    try {
      const [w, { data, error: e }] = await Promise.all([loadWorld(), supabase.rpc('admin_connections')]);
      if (e) throw e;
      members = [...w.members].sort(byHandle);
      linkRows = (data ?? []) as Link[];
      loaded = true;
      loadError = '';
    } catch (e) {
      loadError = e instanceof Error ? e.message : String(e);
    }
  }

  $effect(() => {
    if (isAdmin && !loaded) void load();
  });

  const byId = $derived(new Map(members.map((m) => [m.id, m])));
  const pairs = $derived(linkRows.map((r) => [r.a, r.b] as [string, string]));
  const person = $derived(selected ? byId.get(selected) : undefined);
  const ties = $derived(person ? inviteTies({ members, connections: pairs }, person.id) : new Set<string>());
  const theirs = $derived(
    new Set(person ? pairs.flatMap(([a, b]) => (a === person.id ? [b] : b === person.id ? [a] : [])) : []),
  );
  const pickList = $derived(members.filter((m) => matches(m, pickQuery)));
  const connected = $derived(members.filter((m) => theirs.has(m.id) && !ties.has(m.id)));
  const candidates = $derived(
    person ? members.filter((m) => m.id !== person.id && !ties.has(m.id) && !theirs.has(m.id) && matches(m, findQuery)) : [],
  );
  const log = $derived(showAllLog ? linkRows : linkRows.slice(0, 20));
  const countFor = (id: string) => pairs.reduce((n, [a, b]) => n + (a === id || b === id ? 1 : 0), 0);

  /** Select someone; on phones the details sit below the list, so bring them into view. */
  function pick(id: string) {
    selected = id;
    findQuery = '';
    if (matchMedia('(max-width: 899px)').matches) requestAnimationFrame(() => detail?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }

  function byHandle(a: Member, b: Member) {
    return a.handle.localeCompare(b.handle);
  }
  function matches(m: Member, q: string) {
    const s = q.trim().replace(/^@/, '').toLowerCase();
    return !s || m.handle.includes(s);
  }
  const handle = (id: string | null) => (id ? `@${byId.get(id)?.handle ?? 'removed'}` : 'someone removed');
  const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  let chain: Promise<void> = Promise.resolve();
  let failed = false;

  function set(a: string, b: string, on: boolean) {
    // Update the screen at once; the database follows in tap order.
    const next = new Set(applyOps(pairs, [{ a, b, on }]).map(([x, y]) => `${x}|${y}`));
    const kept = linkRows.filter((r) => next.has(`${r.a}|${r.b}`));
    const [x, y] = a < b ? [a, b] : [b, a];
    if (on && !kept.some((r) => r.a === x && r.b === y)) {
      kept.unshift({ a: x, b: y, added_by: session.profile?.id ?? null, created_at: new Date().toISOString() });
    }
    linkRows = kept;
    error = '';
    pending++;
    chain = chain
      .then(async () => {
        const { error: e } = await supabase.rpc('admin_set_connection', { p_a: a, p_b: b, p_on: on });
        if (e) throw e;
      })
      .catch((e) => {
        failed = true;
        error = `Couldn't save that: ${e?.message ?? e}. The list below is reloaded from the database.`;
      })
      .finally(async () => {
        pending--;
        if (pending) return;
        refreshWorld();
        if (!failed) return;
        failed = false;
        const { data } = await supabase.rpc('admin_connections');
        if (data && !pending) linkRows = data as Link[];
      });
  }
</script>

<main class="admin">
  {#if !session.ready}
    <p class="help-text" role="status">Loading…</p>
  {:else if !isAdmin}
    <h1>Admins only.</h1>
    <p class="sub">This page is for the site's admins. <a href="/">Back to the charts</a>.</p>
  {:else}
    <header class="intro">
      <h1>Connect people</h1>
      <p class="sub">Pick someone, then connect them to the people they know. Their posters, the graph and the People tab pick it up on the next load.</p>
      <p class="status" aria-live="polite">
        {#if error}<span class="error-text">{error}</span>{:else if pending}Saving…{:else if loaded}{members.length} members, {linkRows.length} connections.{/if}
      </p>
    </header>

    {#if loadError}
      <p class="error-text">Couldn't load members: {loadError}</p>
    {:else if !loaded}
      <p class="help-text" role="status">Loading…</p>
    {:else}
      <div class="cols">
        <section class="pick" aria-labelledby="pick-h">
          <h2 id="pick-h" class="field-label">Person</h2>
          <input class="input" type="search" placeholder="@handle" autocomplete="off" aria-label="Find a person" bind:value={pickQuery} />
          <ul class="scroll">
            {#each pickList as m (m.id)}
              <li>
                <button type="button" class="row" aria-pressed={selected === m.id} onclick={() => pick(m.id)}>
                  <Avatar handle={m.handle} size={28} /><span class="h">@{m.handle}</span><span class="n">{countFor(m.id) || ''}</span>
                </button>
              </li>
            {:else}
              <li class="help-text">No one called @{pickQuery.trim().replace(/^@/, '')}.</li>
            {/each}
          </ul>
        </section>

        <section class="detail" bind:this={detail}>
          {#if !person}
            <p class="help-text">Pick someone on the left.</p>
          {:else}
            <div class="who"><Avatar handle={person.handle} size={48} /><h2><a href={`/u/${person.handle}`}>@{person.handle}</a></h2></div>

            {#if ties.size}
              <div class="group">
                <h3 class="field-label">Invites (always connected)</h3>
                <ul>
                  {#each [...ties] as id (id)}
                    {@const m = byId.get(id)}
                    {#if m}
                      <li><Avatar handle={m.handle} size={32} /><a href={`/u/${m.handle}`}>@{m.handle}</a><span class="tag">{m.referred_by === person.id ? 'they invited' : 'invited them'}</span></li>
                    {/if}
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
                      <button type="button" class="toggle" aria-pressed="true" aria-label={`Disconnect @${person.handle} and @${m.handle}`} onclick={() => set(person.id, m.id, false)}>Remove</button>
                    </li>
                  {/each}
                </ul>
              {:else}
                <p class="help-text">No one yet.</p>
              {/if}
            </div>

            <div class="group">
              <label class="field-label" for="admin-find">Connect @{person.handle} with</label>
              <input id="admin-find" class="input" type="search" placeholder="@handle" autocomplete="off" bind:value={findQuery} />
              {#if candidates.length}
                <ul class="scroll">
                  {#each candidates as m (m.id)}
                    <li>
                      <Avatar handle={m.handle} size={32} /><a href={`/u/${m.handle}`}>@{m.handle}</a>
                      <button type="button" class="toggle" aria-pressed="false" aria-label={`Connect @${person.handle} and @${m.handle}`} onclick={() => set(person.id, m.id, true)}>Connect</button>
                    </li>
                  {/each}
                </ul>
              {:else}
                <p class="help-text">{findQuery.trim() ? `No one called @${findQuery.trim().replace(/^@/, '')}.` : `@${person.handle} is connected to everyone.`}</p>
              {/if}
            </div>
          {/if}
        </section>
      </div>

      <section class="log" aria-labelledby="log-h">
        <h2 id="log-h">Recent connections</h2>
        {#if linkRows.length}
          <ul>
            {#each log as r (`${r.a}|${r.b}`)}
              <li>
                <span class="pair"><button type="button" class="link" onclick={() => pick(r.a)}>{handle(r.a)}</button> and <button type="button" class="link" onclick={() => pick(r.b)}>{handle(r.b)}</button></span>
                <span class="tag">{r.added_by === r.a || r.added_by === r.b ? 'by one of them' : `by ${handle(r.added_by)}`}, {when(r.created_at)}</span>
                <button type="button" class="toggle" aria-pressed="true" aria-label={`Disconnect ${handle(r.a)} and ${handle(r.b)}`} onclick={() => set(r.a, r.b, false)}>Remove</button>
              </li>
            {/each}
          </ul>
          {#if !showAllLog && linkRows.length > log.length}
            <button type="button" class="btn btn-quiet more" onclick={() => (showAllLog = true)}>Show all {linkRows.length}</button>
          {/if}
        {:else}
          <p class="help-text">No connections yet.</p>
        {/if}
      </section>
    {/if}
  {/if}
</main>

<style>
  .admin { max-width: var(--content-max); margin: 0 auto; padding: var(--s-8) var(--gutter) 0; display: grid; gap: var(--s-8); }
  .intro { display: grid; gap: var(--s-2); }
  h1 { font-size: clamp(var(--step-44), 9vw, var(--step-72)); }
  .sub { font-size: var(--step-20); color: var(--sage-400); max-width: 44rem; }
  .status { min-height: 1.4em; margin: 0; font-size: var(--step-14); color: var(--sage-400); }
  .cols { display: grid; gap: var(--s-8); }
  @media (min-width: 900px) { .cols { grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr); column-gap: var(--s-12); align-items: start; } }
  .pick, .detail, .group { display: grid; gap: var(--s-2); align-content: start; }
  .detail { gap: var(--s-6); }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-1); }
  .scroll { max-height: min(60vh, 560px); overflow-y: auto; overscroll-behavior: contain; }
  .row {
    display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; gap: var(--s-3); align-items: center;
    width: 100%; min-height: 44px; padding: 0 var(--s-2); border-radius: 8px; cursor: pointer;
    border: 1px solid transparent; background: transparent; color: inherit; font: inherit; text-align: left;
  }
  .row:hover { background: var(--loden-800); }
  .row[aria-pressed='true'] { border-color: var(--saddle); background: var(--loden-800); }
  .row .h { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row .n { font-size: var(--step-14); color: var(--sage-400); }
  .who { display: flex; align-items: center; gap: var(--s-3); }
  .who h2 { font-size: var(--step-28); }
  .who a { text-decoration: none; }
  .group li, .log li { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; gap: var(--s-3); align-items: center; min-height: 44px; }
  .group li a { color: inherit; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-decoration: none; }
  .group li a:hover { text-decoration: underline; text-underline-offset: 0.2em; }
  .log { display: grid; gap: var(--s-3); padding-bottom: var(--s-8); }
  .log h2 { font-size: var(--step-28); }
  .log li { grid-template-columns: minmax(0, 1fr) auto auto; border-top: 1px solid var(--loden-800); }
  @media (max-width: 599px) { .log li { grid-template-columns: minmax(0, 1fr) auto; } .log .tag { grid-row: 2; } }
  .pair { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .link { border: 0; padding: 0; background: none; color: inherit; font: inherit; font-weight: 500; cursor: pointer; }
  .link:hover { text-decoration: underline; text-underline-offset: 0.2em; }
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
