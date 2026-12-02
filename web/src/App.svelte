<script lang="ts">
  import { router } from './lib/router.svelte';
  import Home from './routes/Home.svelte';
  import NotFound from './routes/NotFound.svelte';
</script>

{#if router.route.name === 'home'}
  <Home />
{:else}
  <NotFound />
{/if}
