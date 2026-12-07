<script lang="ts">
  import Avatar from '../lib/Avatar.svelte';
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  import { supabase, LIST_YEAR } from '../lib/supabase';
  import { rememberInvite, session } from '../lib/session.svelte';
  import EmailForm from '../lib/EmailForm.svelte';
  import Cover from '../lib/Cover.svelte';
  import { coverSeed } from '../lib/customCover';
  import { firstPick, loadWorld, postedMembers, type World } from '../lib/world';

  let { code }: { code: string } = $props();

  // The inviter's #1 from their first posted list: artists, then songs, then albums.
  type Preview = { handle: string; kind?: 'albums' | 'songs' | 'artists' | null; album_id: number | null; title: string | null; artist: string | null; artwork_base: string | null };
  const NOUN = { albums: 'album', songs: 'song', artists: 'artist' } as const;
  let phase = $state<'loading' | 'ok' | 'bad' | 'error'>('loading');
  let preview = $state<Preview | null>(null);

  // Who's in already: everyone's #1, so a new person sees the group, not just one record.
  let world = $state<World | null>(null);
  loadWorld().then((w) => (world = w), () => {});
  const firsts = $derived.by(() => {
    if (!world) return [];
    return [...postedMembers(world)]
      .map((uid) => ({ handle: world!.byId.get(uid)?.handle ?? '', album: firstPick(world!, uid)! }))
      .filter((x) => x.album && x.handle);
  });

  $effect(() => {
    const c = code;
    phase = 'loading';
    supabase.rpc('invite_preview', { p_code: c, p_year: LIST_YEAR }).then(({ data, error }) => {
      if (error) return (phase = 'error');
      const row = (data as Preview[] | null)?.[0];
      if (!row) return (phase = 'bad');
      preview = row;
      phase = 'ok';
      rememberInvite(c);
    });
  });

  $effect(() => {
    if (phase === 'loading') return;
    setBackdrop({
      base: preview?.artwork_base ?? null,
      seed: preview?.title ? coverSeed({ artist: preview.artist ?? '', title: preview.title }) : '',
      ink: role('invite'),
    });
  });

</script>

<main class="invite">
  {#if phase === 'loading'}
    <p class="help-text" role="status">Checking the invite…</p>
  {:else if phase === 'bad'}
    <h1>This invite doesn't work.</h1>
    <p class="sub">The code may be mistyped. Ask whoever sent it for their link again.</p>
  {:else if phase === 'error'}
    <h1>Couldn't check the invite.</h1>
    <p class="sub">Something's off on our end. Reload in a minute.</p>
  {:else if preview}
    <section class="lead">
      {#if preview.title}
        <figure class="hero">
          <Cover base={preview.artwork_base} seed={coverSeed({ artist: preview.artist ?? '', title: preview.title })} px={1000} develop alt={preview.artist ? `${preview.title} by ${preview.artist}` : preview.title} />
          <figcaption>
            <span class="num">1</span>
            <span>@{preview.handle}'s #1{preview.kind ? ` ${NOUN[preview.kind]}` : ''}: <strong>{preview.title}</strong>{preview.artist ? `, ${preview.artist}` : ''}</span>
          </figcaption>
        </figure>
      {/if}
      <div class="copy">
        <Avatar handle={preview.handle} size={56} />
        <h1>@{preview.handle} invited you.</h1>
        <p class="sub">A year-end list swap for friends, and friends of friends. Name your top 5 albums, songs or artists of {LIST_YEAR}, then see what everyone else picked and whose taste is closest to yours.</p>
        {#if session.profile}
          <p class="sub">You're already in as @{session.profile.handle}. <a href="/me">Go to your list</a>.</p>
        {:else}
          <EmailForm cta="Join" />
        {/if}
        {#if firsts.length}
          <div class="ones">
            <p class="ones-label">{firsts.length} {firsts.length === 1 ? 'person is' : 'people are'} in so far. Their #1s:</p>
            <ul>
              {#each firsts.slice(0, 12) as f (f.handle)}
                <li>
                  <a href={`/u/${f.handle}`} title={`@${f.handle}: ${f.album.title}${f.album.artist ? `, ${f.album.artist}` : ''}`}>
                    <Cover base={f.album.artwork_base} seed={coverSeed(f.album)} px={100} alt={`@${f.handle}'s #1: ${f.album.title}${f.album.artist ? ` by ${f.album.artist}` : ''}`} />
                  </a>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    </section>
  {/if}
</main>

<style>
  .invite {
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 0 auto;
    padding: var(--s-8) var(--gutter) var(--s-18);
    display: grid; gap: var(--s-4);
  }
  .lead { display: grid; gap: var(--s-8); align-items: end; }
  /* Phones: the invite and the form come first; the inviter's #1 follows. */
  @media (max-width: 859px) { .copy { order: -1; } }
  @media (min-width: 860px) { .lead { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--s-12); } }
  .hero { margin: 0 calc(-1 * var(--gutter)); position: relative; }
  @media (min-width: 860px) { .hero { margin: 0; } }
  figcaption {
    display: flex; align-items: baseline; gap: var(--s-3);
    padding: var(--s-3) var(--gutter);
    background: var(--loden-900);
    font-size: var(--step-14); color: var(--sage-400);
  }
  figcaption strong { color: var(--sage-200); font-weight: 500; }
  .num { font-family: var(--font-display); font-size: var(--step-44); line-height: 1; color: var(--saddle); }
  .copy { display: grid; gap: var(--s-6); align-content: end; }
  h1 { font-size: clamp(var(--step-44), 8vw, var(--step-72)); }
  .sub { font-size: var(--step-20); color: var(--sage-400); max-width: 36ch; }
  .ones { display: grid; gap: var(--s-2); }
  .ones-label { font-size: var(--step-14); color: var(--sage-400); }
  .ones ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .ones li { width: 44px; }
  .ones a { display: block; outline-offset: 2px; }
  .ones a:hover :global(.cover) { outline: 2px solid var(--saddle); outline-offset: 2px; }
</style>
