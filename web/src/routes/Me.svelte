<script lang="ts">
  import Avatar from '../lib/Avatar.svelte';
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  import { coverSeed } from '../lib/customCover';
  import { session, signOut } from '../lib/session.svelte';
  import { draft, cur, add, customPick, filled, isDirty, loadDraft, persist, save, LIST_KINDS, TAB_ORDER, MIN_ALBUMS, SLOTS, type ListKind, type Pick } from '../lib/draft.svelte';
  import { LIST_YEAR } from '../lib/supabase';
  import EmailForm from '../lib/EmailForm.svelte';
  import ClaimHandle from '../lib/ClaimHandle.svelte';
  import AlbumSearch from '../lib/AlbumSearch.svelte';
  import RankList from '../lib/RankList.svelte';
  import InviteLink from '../lib/InviteLink.svelte';
  import PosterBuilder from '../lib/PosterBuilder.svelte';
  import type { PosterSection } from '../lib/poster';
  import LinksForm from '../lib/LinksForm.svelte';
  import PeoplePanel from '../lib/PeoplePanel.svelte';
  import Icon from '../lib/Icon.svelte';
  import { openInvite } from '../lib/invite.svelte';
  import type { SearchAlbum } from '../lib/itunes';

  const LABEL: Record<ListKind, string> = { albums: 'Albums', songs: 'Songs', artists: 'Artists' };
  const NOUN: Record<ListKind, string> = { albums: 'albums', songs: 'songs', artists: 'artists' };

  let searchInput = $state<HTMLInputElement | null>(null);
  let target = $state(-1);
  let fresh = $state(new Set<number>());
  // The fourth tab: who you know (connections). /me?tab=people opens it.
  let people = $state(new URLSearchParams(location.search).get('tab') === 'people');

  const uid = $derived(session.profile?.id);
  const list = $derived(cur());
  const count = $derived(filled());
  const dirty = $derived(draft.loaded && isDirty());
  const pickedIds = $derived(new Set<number>(list.slots.filter((s): s is Pick => !!s).map((s) => s.id)));
  const nextEmpty = $derived(list.slots.findIndex((s) => s === null));
  /** Published lists, in their published order, for the poster. */
  const posterLists = $derived<PosterSection[]>(
    LIST_KINDS.flatMap((kind) => {
      const l = draft.lists[kind];
      const byId = new Map(l.slots.filter((s): s is Pick => !!s).map((s) => [s.id, s]));
      const entries = l.savedIds.map((id) => byId.get(id)).filter((p): p is Pick => !!p);
      return entries.length >= MIN_ALBUMS ? [{ kind, entries }] : [];
    }),
  );
  const slotForSearch = $derived(target >= 0 && !list.slots[target] ? target : nextEmpty);

  $effect(() => {
    if (uid) void loadDraft(uid);
  });

  // Keep unsaved drafts locally so a reload or sign-in round trip doesn't lose them.
  $effect(() => {
    if (!uid || !draft.loaded) return;
    for (const kind of LIST_KINDS) {
      JSON.stringify(draft.lists[kind].slots);
      if (isDirty(kind)) persist(uid, kind);
    }
  });

  /** Publish; the first time a list goes up, open the invite sheet (that's when people most want to share). */
  async function publish() {
    if (!uid) return;
    const first = !list.savedIds.length;
    await save(uid);
    if (first && list.savedAt && !list.error) openInvite('published');
  }

  function selectKind(kind: ListKind) {
    draft.kind = kind;
    people = false;
    target = -1;
  }

  $effect(() => {
    const next = people ? '/me?tab=people' : '/me';
    if (location.pathname + location.search !== next) history.replaceState(null, '', next);
  });

  function onpick(a: SearchAlbum) {
    const pick: Pick = { id: a.id, title: a.title, artist: draft.kind === 'artists' ? '' : a.artist, artwork_base: a.artwork_base, mbid: a.mbid };
    if (add(pick, slotForSearch >= 0 ? slotForSearch : undefined)) {
      fresh = new Set(fresh).add(a.id);
      target = -1;
    }
  }

  function oncustom(artist: string, title: string) {
    const pick = customPick(artist, title);
    if (add(pick, slotForSearch >= 0 ? slotForSearch : undefined)) target = -1;
  }

  function onpickslot(i: number) {
    target = i;
    searchInput?.focus();
    searchInput?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function onbeforeunload(e: BeforeUnloadEvent) {
    if (LIST_KINDS.some((k) => isDirty(k) && filled(k) >= MIN_ALBUMS)) e.preventDefault();
  }

  // Background: your #1 (from the first list that has one), once your lists have loaded.
  $effect(() => {
    if (session.ready && session.profile && !draft.loaded) return;
    const one = TAB_ORDER.map((k) => draft.lists[k].slots.find((s) => !!s)).find((s) => !!s);
    setBackdrop({ base: one?.artwork_base ?? null, seed: one ? coverSeed(one) : '', ink: role('me') });
  });

</script>

<svelte:window {onbeforeunload} />

<main class="me">
  {#if !session.ready}
    <p class="help-text" role="status">Loading…</p>
  {:else if !session.auth}
    <section class="gate">
      <h1>Sign in</h1>
      <p class="sub">Members sign in with a link sent by email. New here? During the beta, you'll need an invite link from someone already in.</p>
      <EmailForm />
    </section>
  {:else if session.profileError}
    <section class="gate">
      <h1>Couldn't load your profile.</h1>
      <p class="sub">{session.profileError}. Reload to try again.</p>
    </section>
  {:else if !session.profile}
    <section class="gate">
      <h1>Pick a handle.</h1>
      <ClaimHandle />
    </section>
  {:else}
    <header class="head">
      <div class="ident"><Avatar handle={session.profile.handle} size={72} /><h1>@{session.profile.handle}</h1></div>
      <p class="sub">Name your top {MIN_ALBUMS} of {LIST_YEAR} (up to {SLOTS}): albums, songs, artists, or all three. One list is enough. <a href={`/u/${session.profile.handle}`}>See your public page</a></p>
    </header>

    <div class="tabs" role="tablist" aria-label="Your lists">
      {#each TAB_ORDER as k (k)}
        {@const n = filled(k)}
        {@const published = draft.lists[k].savedIds.length > 0}
        <button type="button" role="tab" id={`tab-${k}`} aria-selected={!people && draft.kind === k} aria-controls="editor-panel" onclick={() => selectKind(k)}>
          {LABEL[k]}
          <span class="tab-count tabular">
            {#if published && !isDirty(k)}<Icon name="check" size={16} /><span class="visually-hidden">published</span>{:else if n}{n}/{SLOTS}{/if}
          </span>
        </button>
      {/each}
      <button type="button" role="tab" id="tab-people" aria-selected={people} aria-controls="people-panel" onclick={() => (people = true)}>People</button>
    </div>

    {#if people}
    <div id="people-panel" role="tabpanel" aria-labelledby="tab-people">
      <PeoplePanel me={session.profile.id} />
    </div>
    {:else}
    <div class="editor" id="editor-panel" role="tabpanel" aria-labelledby={`tab-${draft.kind}`}>
      <section class="list" aria-labelledby="list-h">
        <h2 id="list-h" class="visually-hidden">Your ranking</h2>
        {#if !draft.loaded}
          <p class="help-text" role="status">Loading your lists…</p>
        {:else}
          {#if draft.loadError}<p class="error-text" role="alert">{draft.loadError}</p>{/if}
          {#key draft.kind}<RankList {onpickslot} {fresh} {target} />{/key}
        {/if}
      </section>

      <!-- One sticky column on desktop; on phones its two parts sit above and below the list. -->
      <div class="side">
      <section class="picker" aria-label={`Add ${NOUN[draft.kind]} and publish`}>
        {#if count < SLOTS}
          {#key draft.kind}
            <AlbumSearch kind={draft.kind} {onpick} {oncustom} {pickedIds} bind:input={searchInput} targetLabel={`Find #${slotForSearch + 1}`} />
          {/key}
        {:else}
          <p class="full">That's the most a list can hold. Drag to reorder, or remove one to swap it out.</p>
        {/if}

        <div class="savebar" aria-live="polite">
          <button class="btn btn-primary" type="button" disabled={count < MIN_ALBUMS || !dirty || list.saving} onclick={publish}>
            {list.saving ? 'Publishing…' : count < MIN_ALBUMS ? `${count} of ${MIN_ALBUMS} needed` : dirty ? (list.savedIds.length ? `Update ${NOUN[draft.kind]}` : `Publish ${count} ${NOUN[draft.kind]}`) : 'Published'}
          </button>
          {#if list.error}
            <p class="error-text" role="alert">{list.error}</p>
          {:else if list.savedAt && !dirty}
            <p class="help-text">Published. It's in the chart now. <button class="linkish" type="button" onclick={() => openInvite('published')}>Invite friends</button></p>
          {:else if dirty && list.savedIds.length}
            <p class="help-text">Unsaved changes.</p>
          {/if}
        </div>
      </section>

      <section class="extras" aria-label="Invite and account">
        <LinksForm />
        <button class="signout" type="button" onclick={signOut}>Sign out</button>
      </section>
      </div>
    </div>
    {/if}

    <section class="share" aria-labelledby="share-h">
      <h2 id="share-h">Invite friends</h2>
      {#if session.inviteCode}<InviteLink code={session.inviteCode} />{/if}
      {#if !draft.loaded}
        <!-- the poster waits for your lists -->
      {:else if posterLists.length}
        <PosterBuilder member={{ id: session.profile.id, handle: session.profile.handle }} lists={posterLists} />
      {:else}
        <p class="help-text">Publish a list and your poster appears here, ready to share with your invite code on it.</p>
      {/if}
    </section>
  {/if}
</main>

<style>
  .me {
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 0 auto;
    padding: var(--s-6) var(--gutter) var(--s-18);
  }
  .gate { max-width: 40rem; display: grid; gap: var(--s-6); padding-top: var(--s-8); }
  h1 { font-size: clamp(var(--step-44), 9vw, var(--step-72)); overflow-wrap: anywhere; }
  .sub { font-size: var(--step-20); color: var(--sage-400); }
  .ident { display: flex; align-items: center; gap: var(--s-4); min-width: 0; }
  .ident :global(.avatar) { width: clamp(44px, 6vw, 72px); height: auto; }
  .ident h1 { min-width: 0; }
  .head { display: grid; gap: var(--s-2); margin-bottom: var(--s-8); }
  .head .sub { font-size: var(--step-16); }
  .tabs { display: flex; gap: var(--s-1); margin-bottom: var(--s-8); border-bottom: 1px solid var(--loden-800); }
  .tabs button {
    display: inline-flex; align-items: baseline; gap: var(--s-2);
    background: none; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px;
    padding: var(--s-3) var(--s-4); cursor: pointer;
    font-family: var(--font-display); font-size: var(--step-28); color: var(--sage-400);
  }
  .tabs button:hover { color: var(--sage-200); }
  .tabs button[aria-selected='true'] { color: var(--sage-200); border-bottom-color: var(--saddle); }
  .tab-count { font-family: var(--font-text); font-size: var(--step-14); color: var(--sage-400); min-width: 2ch; }
  @media (max-width: 480px) {
    .tabs { overflow-x: auto; scrollbar-width: none; }
    .tabs button { font-size: var(--step-20); padding: var(--s-3) var(--s-1); flex: none; }
  }

  .editor {
    display: grid; gap: var(--s-8);
    grid-template-areas: 'picker' 'list' 'extras';
  }
  .side { display: contents; }
  .picker { grid-area: picker; display: grid; gap: var(--s-6); }
  .list { grid-area: list; }
  .extras { grid-area: extras; display: grid; gap: var(--s-6); }
  @media (min-width: 900px) {
    .editor {
      grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
      grid-template-areas: 'list side';
      column-gap: var(--s-12); row-gap: var(--s-12);
      align-items: start;
    }
    .side {
      grid-area: side;
      display: grid; gap: var(--s-12); align-content: start;
      position: sticky; top: var(--s-6);
    }
    .side > .picker, .side > .extras { grid-area: auto; }
  }
  .share { display: grid; gap: var(--s-8); margin-top: var(--s-18); padding-top: var(--s-12); border-top: 1px solid var(--loden-800); }
  .share > h2 { font-size: var(--step-44); }
  .share > :global(.invite) { max-width: 40rem; }
  .full { color: var(--sage-400); }
  .savebar { display: grid; gap: var(--s-2); justify-items: start; }
  .savebar .btn { min-width: 12rem; }
  .signout {
    justify-self: start; background: none; border: 0; padding: var(--s-2) 0; cursor: pointer;
    color: var(--sage-400); font-size: var(--step-14); text-decoration: underline; text-decoration-color: var(--loden-400); text-underline-offset: 0.2em;
  }
  .signout:hover { color: var(--sage-200); }
  .linkish {
    background: none; border: 0; padding: 0; cursor: pointer; font: inherit; color: var(--saddle);
    text-decoration: underline; text-decoration-color: transparent; text-underline-offset: 0.2em;
    transition: text-decoration-color 150ms var(--ease-out);
  }
  .linkish:hover, .linkish:focus-visible { text-decoration-color: currentColor; }
</style>
