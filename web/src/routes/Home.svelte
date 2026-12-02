<script lang="ts">
  import DevelopTitle from '../lib/DevelopTitle.svelte';
</script>

<main class="home">
  <section class="field">
    <DevelopTitle text="Our Top Ten" />
    <p class="lede">Ten albums each. One chart for all of us. Invite only, so you'll need a friend's link.</p>
  </section>
</main>

<style>
  .home {
    min-height: 100dvh;
    display: grid;
    align-items: end;
    background: var(--loden-950);
  }
  .field {
    background: var(--loden-600);
    padding: var(--s-18) var(--gutter) var(--s-12);
    display: grid;
    gap: var(--s-6);
  }
  .field :global(h1) {
    font-size: clamp(var(--step-72), 18vw, 12rem);
    line-height: 0.9;
    color: var(--sage-200);
    margin-left: -0.04em;
  }
  .lede {
    font-size: var(--step-20);
    color: var(--loden-950);
    font-weight: 500;
    max-width: 34ch;
  }
</style>
