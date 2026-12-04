<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  $effect(() => setBackdrop({ ink: role('beta') }));
</script>

<main class="beta">
  <h1>Thanks for testing.</h1>
  <p class="sub">A handful of people are trying this before everyone else. Use it on your phone if you can; that's how most people will meet it.</p>

  <ol class="steps">
    <li>
      <h2>Join</h2>
      <p>Open the invite link you were sent, enter your email, and open the sign-in email on the same phone. Pick a handle.</p>
    </li>
    <li>
      <h2>Make your list</h2>
      <p>Name your top 5 artists, songs or albums of the year (up to 10 each; one list is enough). Use the tabs to switch. If something isn't there, use "Can't find it? Add it yourself." Reorder by dragging, then publish.</p>
    </li>
    <li>
      <h2>Share the poster</h2>
      <p>Tap Invite at the top of any page, build your poster (pick its columns and header), then share it to an Instagram story or save it. Does it look right once it's posted?</p>
    </li>
    <li>
      <h2>Send your invite link</h2>
      <p>Paste your invite link into a group chat. Does the preview show your name and poster?</p>
    </li>
    <li>
      <h2>Add people you know</h2>
      <p>On your page, open the People tab and tap the people you know. Does the map light up the right friends of friends?</p>
    </li>
    <li>
      <h2>Poke at the graph</h2>
      <p>Open "Graph". People who invited or know each other sit together, and with "Pull by taste too" on, similar taste pulls them closer. Does that match what you know about your friends?</p>
    </li>
  </ol>

  <p class="sub">Anything odd, slow, or confusing: use the Feedback button in the corner of any page. Errors are also logged automatically, so "it broke on the poster" is enough.</p>
</main>

<style>
  .beta {
    max-width: 44rem;
    margin: 0 auto;
    padding: var(--s-8) var(--gutter) 0;
    display: grid; gap: var(--s-6);
  }
  h1 { font-size: clamp(var(--step-44), 9vw, var(--step-72)); }
  .sub { font-size: var(--step-20); color: var(--sage-400); }
  .steps { margin: 0; padding: 0; list-style: none; counter-reset: step; display: grid; gap: var(--s-6); }
  .steps li {
    counter-increment: step;
    display: grid; grid-template-columns: 3rem minmax(0, 1fr); column-gap: var(--s-4);
    padding: var(--s-4); background: oklch(0.25 0.03 118 / 0.85); border-radius: var(--radius-sheet);
  }
  .steps li::before {
    content: counter(step);
    grid-row: span 2;
    font-family: var(--font-display); font-size: var(--step-44); line-height: 1; color: var(--saddle);
  }
  h2 { font-size: var(--step-28); }
  .steps p { color: var(--sage-400); }
</style>
