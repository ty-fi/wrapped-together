<script lang="ts">
  import { router } from './lib/router.svelte';
  import { startSession } from './lib/session.svelte';
  import { configured } from './lib/supabase';
  import Masthead from './lib/Masthead.svelte';
  import DitherField from './lib/DitherField.svelte';
  import Home from './routes/Home.svelte';
  import Invite from './routes/Invite.svelte';
  import Callback from './routes/Callback.svelte';
  import Me from './routes/Me.svelte';
  import Person from './routes/Person.svelte';
  import Graph from './routes/Graph.svelte';
  import Beta from './routes/Beta.svelte';
  import About from './routes/About.svelte';
  import Admin from './routes/Admin.svelte';
  import Footer from './lib/Footer.svelte';
  import FeedbackButton from './lib/FeedbackButton.svelte';
  import InviteSheet from './lib/InviteSheet.svelte';
  import NotFound from './routes/NotFound.svelte';

  if (configured) void startSession();
</script>

{#if !configured}
  <main class="unconfigured">
    <p>Missing Supabase settings. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</p>
  </main>
{:else}
  <DitherField />
  <Masthead />
  {#if router.route.name === 'home'}
    <Home />
  {:else if router.route.name === 'invite'}
    <Invite code={router.route.code} />
  {:else if router.route.name === 'callback'}
    <Callback invite={router.route.invite} />
  {:else if router.route.name === 'me'}
    <Me />
  {:else if router.route.name === 'person'}
    {#key router.route.handle}<Person handle={router.route.handle} />{/key}
  {:else if router.route.name === 'graph'}
    <Graph params={router.route.params} />
  {:else if router.route.name === 'beta'}
    <Beta />
  {:else if router.route.name === 'about'}
    <About />
  {:else if router.route.name === 'admin'}
    <Admin />
  {:else}
    <NotFound />
  {/if}
  <Footer />
  <FeedbackButton />
  <InviteSheet />
{/if}

<style>
  .unconfigured { padding: var(--s-8) var(--gutter); color: var(--sage-400); }
</style>
