<script lang="ts">
  import Avatar from '../lib/Avatar.svelte';
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { inkFor } from '../lib/theme.svelte';
  import Cover from '../lib/Cover.svelte';
  import { coverSeed } from '../lib/customCover';
  import { dyeGradient } from '../lib/colors';
  import { affinities } from '../lib/ranking';
  import { allItems, decodeEntry, loadWorld, type Entry, type World } from '../lib/world';
  import { LIST_KINDS, type ListKind } from '../../../supabase/functions/_shared/itunes';
  import { session } from '../lib/session.svelte';
  import { LIST_YEAR } from '../lib/supabase';
  import PosterBuilder from '../lib/PosterBuilder.svelte';
  import { LINK_FIELDS, isValidLink, websiteLabel } from '../lib/links';

  let { handle }: { handle: string } = $props();

  let world = $state<World | null>(null);
  let failed = $state(false);

  $effect(() => {
    void handle;
    loadWorld().then((w) => (world = w), () => (failed = true));
  });

  const member = $derived(world?.byHandle.get(handle) ?? null);
  const HEADING: Record<ListKind, string> = { albums: 'Albums', songs: 'Songs', artists: 'Artists' };
  /** Each list this person has posted, albums first. */
  const lists = $derived(
    member && world
      ? LIST_KINDS.map((kind) => ({
          kind,
          entries: (world!.byKind[kind].listsByUser.get(member.id) ?? []).map((id) => world!.byKind[kind].entries.get(id)!).filter(Boolean) as Entry[],
        })).filter((l) => l.entries.length > 0)
      : [],
  );
  /** The headline list: their first posted one. Its #1 leads the page. */
  const list = $derived(lists[0]?.entries ?? []);
  const inviter = $derived(member?.referred_by && world ? world.byId.get(member.referred_by) : null);
  const invited = $derived(member && world ? world.members.filter((m) => m.referred_by === member.id) : []);
  const isMe = $derived(!!member && session.profile?.id === member.id);
  // Only links that pass validation become hrefs (the database validates too).
  const links = $derived(
    member
      ? LINK_FIELDS.filter((f) => member!.links?.[f.key] && isValidLink(f.key, member!.links[f.key]!)).map((f) => ({
          key: f.key,
          href: f.url(member!.links[f.key]!),
          label: f.key === 'website' ? websiteLabel(member!.links[f.key]!) : f.label,
        }))
      : [],
  );
  const gradient = $derived(dyeGradient(list.slice(0, 3).map((a) => a.colors?.[0]).filter((c) => !!c)));

  // Closest taste across albums, songs and artists (shared entries of any kind).
  const matches = $derived.by(() => {
    if (!member || !world) return [];
    return affinities(allItems(world), 1)
      .filter((p) => p.a === member.id || p.b === member.id)
      .slice(0, 3)
      .map((p) => {
        const other = world!.byId.get(p.a === member.id ? p.b : p.a)!;
        const shared = p.albums
          .map((code) => {
            const { kind, id } = decodeEntry(code);
            const k = world!.byKind[kind];
            return {
              key: code,
              album: k.entries.get(id)!,
              kind,
              mine: (k.listsByUser.get(member.id) ?? []).indexOf(id) + 1,
              theirs: (k.listsByUser.get(other.id) ?? []).indexOf(id) + 1,
            };
          })
          .filter((x) => x.album)
          .sort((x, y) => x.mine - y.mine);
        return { other, shared, score: p.score };
      });
  });

  // Background: this person's #1, in a palette colour that's theirs.
  $effect(() => {
    if (!world) return;
    const one = list[0];
    setBackdrop({ base: one?.artwork_base ?? null, seed: one ? coverSeed(one) : '', ink: inkFor(handle) });
  });

</script>

{#if failed}
  <main class="pad"><h1>Couldn't load this page.</h1><p class="help-text">Reload in a minute.</p></main>
{:else if !world}
  <main class="pad"><p class="help-text" role="status">Loading…</p></main>
{:else if !member}
  <main class="pad">
    <h1>No one goes by @{handle}.</h1>
    <p class="sub">Check the spelling, or <a href="/chart">browse the chart</a>.</p>
  </main>
{:else}
  <main>
    <section class="field" style:background={gradient}>
      {#if list[0]}
        <figure class="one">
          <Cover base={list[0].artwork_base} seed={coverSeed(list[0])} px={1200} develop alt={`${list[0].title} by ${list[0].artist}`} />
        </figure>
      {/if}
      <div class="band">
        <div class="ident"><Avatar handle={member.handle} size={96} /><h1>@{member.handle}</h1></div>
        <p class="meta">
          {#if inviter}Invited by <a href={`/u/${inviter.handle}`}>@{inviter.handle}</a>{:else}Started this{/if}
          {#if invited.length} · brought in {invited.length}{/if}
        </p>
        {#if links.length}
          <ul class="socials" aria-label={`@${member.handle} elsewhere`}>
            {#each links as l (l.key)}
              <li><a href={l.href} target="_blank" rel="me noopener noreferrer">{l.label}</a></li>
            {/each}
          </ul>
        {/if}
        {#if isMe}<p class="meta"><a href="/me">{links.length ? 'Edit your list or links' : 'Edit your list, or add your links'}</a></p>{/if}
      </div>
    </section>

    {#if !list.length}
      <section class="pad">
        <p class="sub">{isMe ? "You haven't posted a list yet." : `@${member.handle} hasn't posted a list yet.`}</p>
        {#if isMe}<a class="btn btn-primary" href="/me">Make your first list</a>{/if}
      </section>
    {:else}
      <div class="body">
      <div class="lists">
      <section class="list" aria-label={`@${member.handle}'s ${HEADING[lists[0]!.kind].toLowerCase()} of ${LIST_YEAR}`}>
        {#if lists.length > 1}<h2 class="kind">{HEADING[lists[0]!.kind]}</h2>{/if}
        <div class="first">
          <span class="bignum" aria-hidden="true">1</span>
          <div>
            <p class="t1">{list[0]!.title}</p>
            {#if list[0]!.artist}<p class="a1">{list[0]!.artist}</p>{/if}
          </div>
        </div>
        <ol start="2">
          {#each list.slice(1) as a, i (a.id)}
            <li>
              <span class="num tabular" aria-hidden="true">{i + 2}</span>
              <div class="art"><Cover base={a.artwork_base} seed={coverSeed(a)} px={200} alt="" /></div>
              <div class="m">
                <span class="title">{a.title}</span>
                {#if a.artist}<span class="artist">{a.artist}</span>{/if}
              </div>
            </li>
          {/each}
        </ol>
      </section>
      {#each lists.slice(1) as l (l.kind)}
        <section class="list more" aria-label={`@${member.handle}'s ${HEADING[l.kind].toLowerCase()} of ${LIST_YEAR}`}>
          <h2 class="kind">{HEADING[l.kind]}</h2>
          <ol>
            {#each l.entries as a, i (a.id)}
              <li>
                <span class="num tabular" class:first-num={i === 0} aria-hidden="true">{i + 1}</span>
                <div class="art"><Cover base={a.artwork_base} seed={coverSeed(a)} px={200} alt="" /></div>
                <div class="m">
                  <span class="title">{a.title}</span>
                  {#if a.artist}<span class="artist">{a.artist}</span>{/if}
                </div>
              </li>
            {/each}
          </ol>
        </section>
      {/each}
      </div>

      <div class="side">
      {#if matches.length}
        <section class="taste" aria-labelledby="taste-h">
          <h2 id="taste-h">Closest taste</h2>
          <ul>
            {#each matches as m (m.other.id)}
              <li>
                <p class="who"><Avatar handle={m.other.handle} size={28} /><a href={`/u/${m.other.handle}`}>@{m.other.handle}</a> <span>shares {m.shared.length}</span></p>
                <div class="shared">
                  {#each m.shared as s (s.key)}
                    <figure>
                      <Cover base={s.album.artwork_base} seed={coverSeed(s.album)} px={200} dither hoverDevelop alt={s.album.artist ? `${s.album.title} by ${s.album.artist}` : s.album.title} />
                      <figcaption class="tabular">#{s.mine} · #{s.theirs}</figcaption>
                    </figure>
                  {/each}
                </div>
              </li>
            {/each}
          </ul>
          <p class="help-text">Numbers are @{member.handle}'s rank, then theirs.</p>
        </section>
      {/if}
      {#if invited.length}
        <section class="invited" aria-labelledby="inv-h">
          <h2 id="inv-h">Brought in</h2>
          <p>{#each invited as m, i (m.id)}{i ? ', ' : ''}<a href={`/u/${m.handle}`}>@{m.handle}</a>{/each}</p>
        </section>
      {/if}
      </div>
      </div>

      {#if isMe}
        <section class="pad"><PosterBuilder {member} {lists} /></section>
      {/if}
    {/if}
  </main>
{/if}

<style>
  .pad {
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 0 auto;
    padding: var(--s-12) var(--gutter) 0;
    display: grid; gap: var(--s-6);
  }
  main { padding-bottom: var(--s-18); }
  .sub { font-size: var(--step-20); color: var(--sage-400); }
  h1 { font-size: clamp(var(--step-44), 10vw, 8rem); overflow-wrap: anywhere; }
  h2 { font-size: var(--step-28); }

  .field {
    position: relative;
    min-height: min(78vh, 760px);
    display: grid; align-items: end;
    overflow: hidden;
  }
  .one {
    position: absolute; margin: 0;
    width: min(92vw, 640px);
    top: -6%; right: -8%;
    transform: rotate(-3deg);
  }
  @media (min-width: 900px) { .one { right: 6%; top: -10%; } }
  .band {
    position: relative;
    background: var(--loden-950);
    padding: var(--s-6) var(--gutter);
    display: grid; gap: var(--s-2);
    width: fit-content; max-width: 100%;
    margin-left: max(0px, calc((100vw - var(--content-max)) / 2 - var(--gutter)));
  }
  .meta { color: var(--sage-400); }
  .socials { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--s-1) var(--s-4); font-size: var(--step-14); }
  .socials a { color: var(--sage-200); text-decoration-color: var(--saddle); text-underline-offset: 0.2em; }

  .body {
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 0 auto;
    padding: var(--s-12) var(--gutter) 0;
    display: grid; gap: var(--s-12);
  }
  @media (min-width: 960px) { .body { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); align-items: start; } }
  .list, .side, .taste, .invited, .lists { display: grid; gap: var(--s-6); align-content: start; }
  .lists { gap: var(--s-12); }
  .kind { font-size: var(--step-28); }
  .first-num { color: var(--saddle); }
  .side { gap: var(--s-12); }
  .first { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--s-4); align-items: end; }
  .bignum { font-family: var(--font-display); font-size: var(--step-120); line-height: 0.75; color: var(--saddle); }
  .t1 { font-family: var(--font-display); font-size: clamp(var(--step-28), 5vw, var(--step-44)); line-height: 1.05; }
  .a1 { color: var(--sage-400); font-size: var(--step-20); }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-3); }
  ol li { display: grid; grid-template-columns: 3rem 72px minmax(0, 1fr); gap: var(--s-4); align-items: center; }
  .num { font-family: var(--font-display); font-size: var(--step-44); line-height: 1; text-align: right; color: var(--sage-400); }
  .m { display: grid; min-width: 0; }
  .title { font-weight: 500; }
  .artist { color: var(--sage-400); font-size: var(--step-14); }

  .taste ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-8); }
  .who { font-size: var(--step-20); display: flex; align-items: center; gap: var(--s-2) var(--s-3); flex-wrap: wrap; }
  .ident { display: flex; align-items: center; gap: var(--s-4); min-width: 0; }
  .ident :global(.avatar) { width: clamp(44px, 7vw, 96px); height: auto; }
  .ident h1 { min-width: 0; }
  .who span { color: var(--sage-400); font-size: var(--step-16); }
  .shared { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: var(--s-2); margin-top: var(--s-3); }
  .shared figure { margin: 0; display: grid; gap: var(--s-1); }
  .shared figcaption { font-size: var(--step-14); color: var(--sage-400); }
  .invited p { color: var(--sage-400); }
</style>
