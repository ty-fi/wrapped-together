<script lang="ts">
  import { setBackdrop } from '../lib/backdrop.svelte';
  import { role } from '../lib/theme.svelte';
  import { LIST_YEAR } from '../lib/supabase';

  const REPO = 'https://github.com/ty-fi/wrapped-together';
  $effect(() => setBackdrop({ ink: role('about') }));
</script>

<main class="about">
  <h1>How it works</h1>
  <p class="sub">A year-end list swap for a group of friends, and friends of friends. Everyone's lists get wrapped together into one chart.</p>

  <section>
    <h2>Invites</h2>
    <p>During the beta, you can only join through someone's invite link (it may open up later), and everyone gets their own link once they're in. The graph remembers who brought in whom, so the group grows as a tree from the first member.</p>
  </section>

  <section>
    <h2>Your lists</h2>
    <p>Name your top 5 of {LIST_YEAR}, up to 10, in any of three lists: artists, songs or albums. One list is enough to be in; post all three if you like. Entries come from Apple Music, plus <a href="https://musicbrainz.org">MusicBrainz</a> for what Apple doesn't carry and anything other members already added, so everyone is pointing at the same record. If something isn't in either (a tape, a Bandcamp-only release, your friend's band), add it by hand; it gets a generated cover, and anyone else who types the same thing lands on the same entry.</p>
  </section>

  <section>
    <h2>The chart</h2>
    <p>There's a chart for each kind of list. Each list hands out points: your #1 gets 10, your #2 gets 9, down to 1 point for a #10. Points add up across everyone. Ties go to whatever is on more lists, then to the one with more #1s. A list of five counts just as much per entry as a list of ten; it simply covers fewer.</p>
    <p>Signed in, you can narrow the charts on the home page to the people within a few steps of you: by invites and connections, or by those plus shared taste.</p>
  </section>

  <section>
    <h2>Taste and the graph</h2>
    <p>The graph pulls together people who know each other. Whoever invited you is always connected to you, and that tie counts the same as any connection you add. Add the other people you know from the People tab on your list page; either of you can undo a connection. Taste pulls too, unless you switch it off.</p>
    <p>Two people are close when their lists overlap (albums, songs or artists), and closer still when they ranked what they share high. On top of that, the graph can count <em>related</em> artists, so two lists can be close without sharing a single album.</p>
    <p>Related artists come from two open sources: <a href="https://listenbrainz.org">ListenBrainz</a>, which knows which artists people listen to in the same sessions, and <a href="https://www.discogs.com">Discogs</a>, whose catalogue records each release's styles, label and collaborators. Two artists count as related when listeners pair them, their styles match, or they share a label or a producer. It's refreshed daily, and you can switch it off on the graph.</p>
    <p>"Top artists, songs, albums or styles within n steps" re-runs the chart for just the people near someone: by invites and connections, or by those plus shared taste.</p>
  </section>

  <section>
    <h2>What's public</h2>
    <p>Handles, lists, connections, the chart and the graph can be seen by anyone with the link. Your email is used to sign you in and is never shown on the site. If you email someone an invite and tick "Let them reply to my email address", they'll see it. Addresses you send invites to aren't stored. Posters you share are stored so link previews can show them.</p>
  </section>

  <section id="feedback">
    <h2>Feedback and code</h2>
    <p>This is in beta. The quickest way to report anything is the Feedback button in the corner of every page; it needs no account. If you're on GitHub, you can also <a href={`${REPO}/issues/new?template=feedback.yml`}>open a quick feedback issue</a>.</p>
    <p>The code is at <a href={REPO}>github.com/ty-fi/wrapped-together</a>. Colors come from <a href="https://github.com/kevinsblake/NatParksPalettes">NatParksPalettes</a>: Olympic by default, or Chamonix, Acadia or Arches from the bottom of any page; album data and artwork come from Apple Music and from MusicBrainz with the Cover Art Archive.</p>
  </section>
</main>

<style>
  .about {
    max-width: 44rem;
    margin: 0 auto;
    padding: var(--s-8) var(--gutter) 0;
    display: grid; gap: var(--s-8);
  }
  h1 { font-size: clamp(var(--step-44), 9vw, var(--step-72)); }
  .sub { font-size: var(--step-20); color: var(--sage-400); }
  section {
    display: grid; gap: var(--s-3);
    padding: var(--s-6); border-radius: var(--radius-sheet);
    background: oklch(0.25 0.03 118 / 0.88);
  }
  h2 { font-size: var(--step-28); }
  section p { color: var(--sage-400); }
  em { color: var(--sage-200); font-style: italic; }
</style>
