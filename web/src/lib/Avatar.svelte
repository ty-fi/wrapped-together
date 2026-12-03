<script lang="ts">
  // 6×6 block avatar in the active palette (see avatar.ts). Decorative: the handle
  // is always written next to it.
  import { avatarPattern, AVATAR_SIZE } from './avatar';
  import { mute } from './colors';
  import { activePalette, groundColor } from './theme.svelte';

  let { handle, size = 32 }: { handle: string; size?: number } = $props();

  const palette = $derived(activePalette());
  const pattern = $derived(avatarPattern(handle, palette.colors.length));
  // Palette colours softened like the rest of the site (less chroma, lightness eased to the middle).
  const inks = $derived(pattern.colors.map((c) => mute(palette.colors[c]!, 0.6)));
  const fill = (i: number) => (i === 0 ? groundColor('loden-800') : inks[i - 1]!);
</script>

<svg class="avatar" width={size} height={size} viewBox="0 0 {AVATAR_SIZE} {AVATAR_SIZE}" shape-rendering="crispEdges" aria-hidden="true">
  {#each pattern.cells as c, i (i)}
    <rect x={i % AVATAR_SIZE} y={Math.floor(i / AVATAR_SIZE)} width="1" height="1" fill={fill(c)} />
  {/each}
</svg>

<style>
  .avatar { display: block; flex: none; border-radius: 12.5%; } /* 1/8 of the size, as in the graph */
</style>
