<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  import { coverSeed } from '../lib/customCover';
  import { session, signOut } from '../lib/session.svelte';
  import { draft, add, customPick, filled, isDirty, loadDraft, persist, save, MIN_ALBUMS, SLOTS, type Pick } from '../lib/draft.svelte';
  import { LIST_YEAR } from '../lib/supabase';
  import EmailForm from '../lib/EmailForm.svelte';
  import ClaimHandle from '../lib/ClaimHandle.svelte';
  import AlbumSearch from '../lib/AlbumSearch.svelte';
  import RankList from '../lib/RankList.svelte';
  import InviteLink from '../lib/InviteLink.svelte';
  import LinksForm from '../lib/LinksForm.svelte';
  import type { SearchAlbum } from '../lib/itunes';

  let searchInput = $state<HTMLInputElement | null>(null);
  let target = $state(-1);
  let fresh = $state(new Set<number>());

  const uid = $derived(session.profile?.id);
  const count = $derived(filled());
  const dirty = $derived(draft.loaded && isDirty());
  const pickedIds = $derived(new Set(draft.slots.filter((s): s is Pick => !!s).map((s) => s.id)));
  const nextEmpty = $derived(draft.slots.findIndex((s) => s === null));
  const slotForSearch = $derived(target >= 0 && !draft.slots[target] ? target : nextEmpty);

  $effect(() => {
    if (uid) void loadDraft(uid);
  });

  // Keep an unsaved draft locally so a reload or sign-in round trip doesn't lose it.
  $effect(() => {
    if (!uid || !draft.loaded) return;
    JSON.stringify(draft.slots);
    if (isDirty()) persist(uid);
  });

  function onpick(a: SearchAlbum) {
    const pick: Pick = { id: a.id, title: a.title, artist: a.artist, artwork_base: a.artwork_base, mbid: a.mbid };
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
    if (dirty && count >= MIN_ALBUMS) e.preventDefault();
  }

  // Background: your #1, once your list has loaded (so it builds in once, gradually).
  $effect(() => {
    if (session.ready && session.profile && !draft.loaded) return;
    const one = draft.slots.find((s) => !!s);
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
      <p class="sub">Members sign in with a link sent by email. New here? You'll need an invite link from someone already in.</p>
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
      <h1>@{session.profile.handle}</h1>
      <p class="sub">Name your top {MIN_ALBUMS} albums of {LIST_YEAR} (up to {SLOTS}). <a href={`/u/${session.profile.handle}`}>See your public page</a></p>
    </header>

    <div class="editor">
      <section class="list" aria-labelledby="list-h">
        <h2 id="list-h" class="visually-hidden">Your ranking</h2>
        {#if !draft.loaded}
          <p class="help-text" role="status">Loading your list…</p>
        {:else}
          <RankList {onpickslot} {fresh} {target} />
        {/if}
      </section>

      <!-- One sticky column on desktop; on phones its two parts sit above and below the list. -->
      <div class="side">
      <section class="picker" aria-label="Add albums and save">
        {#if count < SLOTS}
          <AlbumSearch {onpick} {oncustom} {pickedIds} bind:input={searchInput} targetLabel={`Find #${slotForSearch + 1}`} />
        {:else}
          <p class="full">That's the most a list can hold. Drag to reorder, or remove one to swap it out.</p>
        {/if}

        <div class="savebar" aria-live="polite">
          <button class="btn btn-primary" type="button" disabled={count < MIN_ALBUMS || !dirty || draft.saving} onclick={() => uid && save(uid)}>
            {draft.saving ? 'Publishing…' : count < MIN_ALBUMS ? `${count} of ${MIN_ALBUMS} needed` : dirty ? (draft.savedIds.length ? 'Update list' : `Publish ${count} albums`) : 'Published'}
          </button>
          {#if draft.error}
            <p class="error-text" role="alert">{draft.error}</p>
          {:else if draft.savedAt && !dirty}
            <p class="help-text">Published. It's in the chart now.</p>
          {:else if dirty && draft.savedIds.length}
            <p class="help-text">Unsaved changes.</p>
          {/if}
        </div>
      </section>

      <section class="extras" aria-label="Invite and account">
        {#if session.inviteCode}<InviteLink code={session.inviteCode} />{/if}
        <LinksForm />
        <button class="signout" type="button" onclick={signOut}>Sign out</button>
      </section>
      </div>
    </div>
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
  .head { display: grid; gap: var(--s-2); margin-bottom: var(--s-8); }
  .head .sub { font-size: var(--step-16); }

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
  .full { color: var(--sage-400); }
  .savebar { display: grid; gap: var(--s-2); justify-items: start; }
  .savebar .btn { min-width: 12rem; }
  .signout {
    justify-self: start; background: none; border: 0; padding: var(--s-2) 0; cursor: pointer;
    color: var(--sage-400); font-size: var(--step-14); text-decoration: underline; text-decoration-color: var(--loden-400); text-underline-offset: 0.2em;
  }
  .signout:hover { color: var(--sage-200); }
</style>
