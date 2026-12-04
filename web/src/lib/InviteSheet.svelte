<script lang="ts">
  // Invite friends, from anywhere: the invite link (copy, share, email) and the poster.
  import Icon from './Icon.svelte';
  import InviteLink from './InviteLink.svelte';
  import PosterBuilder from './PosterBuilder.svelte';
  import type { PosterSection } from './poster';
  import { inviteSheet } from './invite.svelte';
  import { session } from './session.svelte';
  import { loadWorld, type World } from './world';
  import { allMemberStyles } from './styles';
  import { TAB_ORDER } from '../../../supabase/functions/_shared/itunes';

  let dialog = $state<HTMLDialogElement | null>(null);
  let world = $state<World | null>(null);

  // Open and close the native modal with the shared state (Esc and the backdrop close it too).
  $effect(() => {
    if (!dialog) return;
    if (inviteSheet.open && !dialog.open) {
      dialog.showModal();
      // Fresh data each time: a list may have just been published.
      world = null;
      loadWorld().then((w) => (world = w), () => (world = null));
    } else if (!inviteSheet.open && dialog.open) dialog.close();
  });

  const me = $derived(session.profile);
  /** This member's posted lists, artists first, for the poster. */
  const lists = $derived<PosterSection[]>(
    world && me
      ? TAB_ORDER.map((kind) => ({
          kind,
          entries: (world!.byKind[kind].listsByUser.get(me.id) ?? []).map((id) => world!.byKind[kind].entries.get(id)!).filter(Boolean),
        })).filter((l) => l.entries.length >= 5)
      : [],
  );
  const styles = $derived(world && me ? (allMemberStyles(world).get(me.id)?.styles.slice(0, 3).map((s) => s.style) ?? []) : []);
  const published = $derived(inviteSheet.reason === 'published');
</script>

<dialog
  bind:this={dialog}
  class="sheet"
  aria-labelledby="invite-sheet-h"
  onclose={() => (inviteSheet.open = false)}
  onclick={(e) => e.target === dialog && (inviteSheet.open = false)}
>
  {#if inviteSheet.open && me}
    <div class="body">
      <header>
        <h2 id="invite-sheet-h">{published ? "You're in the chart. Bring someone in." : 'Invite friends'}</h2>
        <button class="close" type="button" aria-label="Close" onclick={() => (inviteSheet.open = false)}><Icon name="close" size={20} /></button>
      </header>
      <p class="sub">The more friends post lists, the more the charts, styles and graph have to say.</p>
      {#if session.inviteCode}<InviteLink code={session.inviteCode} />{/if}
      {#if !world}
        <p class="help-text" role="status">Loading your poster…</p>
      {:else if lists.length}
        <PosterBuilder member={{ id: me.id, handle: me.handle }} {lists} {styles} />
      {:else}
        <p class="help-text">Publish a list and your poster appears here, with your invite link on it as a QR code.</p>
      {/if}
    </div>
  {/if}
</dialog>

<style>
  .sheet {
    width: min(100vw - 2 * var(--gutter), 1040px);
    max-height: min(92vh, 1100px);
    padding: 0; border: 0; border-radius: var(--radius-sheet);
    background: var(--loden-900); color: var(--sage-200);
    box-shadow: 0 24px 60px -20px oklch(0.12 0.02 118 / 0.9);
  }
  .sheet::backdrop { background: oklch(0.15 0.02 118 / 0.7); }
  .body { display: grid; gap: var(--s-6); padding: var(--s-6) var(--gutter) var(--s-8); }
  @media (min-width: 700px) { .body { padding: var(--s-8) var(--s-12) var(--s-12); } }
  header { display: flex; align-items: start; justify-content: space-between; gap: var(--s-4); }
  h2 { font-size: clamp(var(--step-28), 5vw, var(--step-44)); text-wrap: balance; }
  .sub { color: var(--sage-400); max-width: 52ch; }
  .body > :global(.invite) { max-width: 40rem; }
  .close {
    flex: none; display: grid; place-items: center; width: 44px; height: 44px;
    border: 0; border-radius: 999px; background: var(--loden-800); color: var(--sage-200); cursor: pointer;
  }
  .close:hover { background: var(--loden-600); }
</style>
