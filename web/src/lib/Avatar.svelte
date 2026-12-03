<script lang="ts">
  // 6×6 block avatar in the active palette (see avatar.ts). Decorative: the handle
  // is always written next to it.
  import { avatarPattern, AVATAR_SIZE } from './avatar';
  import { activePalette, groundColor } from './theme.svelte';

  let { handle, size = 32 }: { handle: string; size?: number } = $props();

  const palette = $derived(activePalette());
  const pattern = $derived(avatarPattern(handle, palette.colors.length));
  const fill = (i: number) => (i === 0 ? groundColor('loden-800') : palette.colors[pattern.colors[i - 1]!]!);
</script>

<svg class="avatar" width={size} height={size} viewBox="0 0 {AVATAR_SIZE} {AVATAR_SIZE}" shape-rendering="crispEdges" aria-hidden="true">
  {#each pattern.cells as c, i (i)}
    <rect x={i % AVATAR_SIZE} y={Math.floor(i / AVATAR_SIZE)} width="1" height="1" fill={fill(c)} />
  {/each}
</svg>

<style>
  .avatar { display: block; flex: none; border-radius: 3px; }
</style>
