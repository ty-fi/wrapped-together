<script lang="ts">
  import Icon from './Icon.svelte';
  import InviteEmail from './InviteEmail.svelte';
  import { inviteUrl } from './session.svelte';

  let { code }: { code: string } = $props();
  const url = $derived(inviteUrl(code));
  let copied = $state(false);
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  async function share() {
    try {
      await navigator.share({ title: 'Wrapped Together', text: 'Name your top albums, songs or artists of the year with me:', url });
    } catch {
      /* dismissed */
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
      setTimeout(() => (copied = false), 1800);
    } catch {
      /* clipboard blocked: the URL stays selectable */
    }
  }
</script>

<div class="invite">
  <p class="field-label" id="invite-label">Your invite link</p>
  <div class="row">
    <output class="url" aria-labelledby="invite-label">{url.replace(/^https?:\/\//, '')}</output>
    <button type="button" class="btn btn-quiet" onclick={copy} aria-live="polite">
      <Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? 'Copied' : 'Copy'}
    </button>
    {#if canShare}<button type="button" class="btn btn-quiet" onclick={share}><Icon name="share" size={18} />Share</button>{/if}
  </div>
  <p class="help-text">Anyone who joins through it shows up under you in the graph.</p>
  <div class="more"><InviteEmail /></div>
</div>

<style>
  .invite { display: grid; gap: var(--s-2); }
  .more { display: grid; justify-items: start; margin-top: var(--s-2); }
  .more > :global(form) { justify-self: stretch; }
  .row { display: flex; gap: var(--s-2); align-items: stretch; flex-wrap: wrap; }
  .url {
    flex: 1 1 14rem; min-width: 0;
    display: flex; align-items: center;
    padding: 0 var(--s-4); min-height: 48px;
    background: var(--loden-800); border-radius: var(--radius-sheet);
    /* Proportional figures: tabular ones open gaps inside codes like G1S1A1VG. */
    font-variant-numeric: proportional-nums; letter-spacing: 0; user-select: all;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  /* Phones: the link gets its own line, Copy and Share split the one below. */
  @media (max-width: 559px) {
    .url { flex-basis: 100%; }
    .row > .btn { flex: 1 1 0; }
  }
</style>
