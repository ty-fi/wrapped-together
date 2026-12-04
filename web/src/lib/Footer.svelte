<script lang="ts">
  import { openFeedback } from './feedback.svelte';
  import { PALETTES } from './palette';
  import { GROUNDS, setGround, setPalette, theme } from './theme.svelte';
</script>

<footer class="site-credit">
  <p>
    made by <a href="/u/tyfi">@tyfi</a>.
    it's on <a href="https://github.com/ty-fi/wrapped-together" target="_blank" rel="noopener">github</a>.
    it's in beta: <a href="/about">how it works</a>, <a href="/beta">what to try</a>, or
    <button class="link" type="button" onclick={openFeedback}>send feedback</button>.
  </p>
  <div class="palettes" role="radiogroup" aria-label="Color palette">
    <span>colors from <a href="https://github.com/kevinsblake/NatParksPalettes" target="_blank" rel="noopener">natparkspalettes</a>:</span>
    {#each PALETTES as p (p.id)}
      <button type="button" role="radio" aria-checked={theme.id === p.id} title={p.park} onclick={() => setPalette(p.id)}>
        <span class="swatch" aria-hidden="true">{#each p.colors as c (c)}<i style:background={c}></i>{/each}</span>
        {p.label.toLowerCase()}
      </button>
    {/each}
  </div>
  <div class="palettes" role="radiogroup" aria-label="Background">
    <span>ground:</span>
    {#each GROUNDS as g (g.id)}
      <button type="button" role="radio" aria-checked={theme.ground === g.id} onclick={() => setGround(g.id)}>{g.label}</button>
    {/each}
  </div>
  <p>
    related artists from <a href="https://listenbrainz.org" target="_blank" rel="noopener">listenbrainz</a> and <a href="https://www.discogs.com" target="_blank" rel="noopener">discogs</a> data.
  </p>

</footer>

<style>
  /* After the triangle-shows.net credit line: small, italic, centred, muted, accent links. */
  .site-credit {
    max-width: calc(var(--content-max) + 2 * var(--gutter));
    margin: 1in auto 0;
    padding: 0 var(--gutter) var(--s-6);
    display: grid; gap: var(--s-1); justify-items: center;
    font-size: 0.75rem;
    font-style: italic;
    color: var(--sage-400);
    text-align: center;
  }
  .site-credit p { max-width: 72ch; }
  .site-credit a, .link { color: var(--saddle); text-decoration: none; }
  .site-credit a:hover, .link:hover { color: oklch(0.78 0.11 62); text-decoration: underline; text-underline-offset: 0.2em; }
  .link { background: none; border: 0; padding: 0; cursor: pointer; font: inherit; }
  .palettes { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: var(--s-1) var(--s-3); }
  .palettes button {
    display: inline-flex; align-items: center; gap: var(--s-2);
    background: none; border: 1px solid transparent; border-radius: 999px;
    padding: var(--s-1) var(--s-2); cursor: pointer; font: inherit; color: var(--sage-400);
  }
  .palettes button:hover { color: var(--sage-200); }
  .palettes button[aria-checked='true'] { color: var(--sage-200); border-color: var(--loden-600); }
  .swatch { display: inline-flex; }
  .swatch i { width: 6px; height: 12px; display: block; }
</style>
