# New-user review: what's this, and what's the point?

A review pass from the point of view of someone who has just been invited, done on 2026-12-06. It walked the whole first visit at phone width (390 px) on the local stack: the invite link, sign-in, picking a handle, the empty list page, the home page and the new member's own profile. Nothing here has been changed yet; it's a list of what to change and why.

The short version: the site explains *what to do* but not *why it's worth doing*. The list page asks too much at once, and publishing a list doesn't pay off.

## 1. The invite page explains the steps, not the reason

`web/src/routes/Invite.svelte`

- **The pitch is all mechanics.** "Name your top 5… wrapped together into one chart, and you get a poster." It never says what's in it for the person reading: seeing what their friends loved this year, finding music through them, and finding out whose taste is closest to theirs.
- **The best line is buried on the How it works page:** "A year-end list swap for a group of friends, and friends of friends." The invite email's "a small, invite-only site where friends name…" (`supabase/functions/_shared/invite-email.ts`) is also clearer than the invite page. Use that line as the subhead on the invite page and the home page.
- **On a phone, the first screen is only the inviter's #1 cover.** "@bee invited you" and the email form sit below the fold, and the Feedback button covers the subhead. Shrink the cover, or put it beside the text, so the headline and the form are on the first screen.
- **Show the group, not one album.** For example, "8 friends are in. Here's what's leading so far" with three or four covers from the chart, or the inviter's whole list. People join because of the people, so show them.

## 2. The list page asks too much at once

`web/src/routes/Me.svelte`

From the top, a new member's page shows: search, "Can't find it?", a disabled "0 of 5 needed" button, **10** empty slots, **6** link fields, Sign out, then "Invite friends" with a link and an email button. All of that comes before they've picked anything.

- **Show 5 slots, not 10.** Ten empty boxes make the task look twice as long. Show "Add up to 5 more" once five are filled.
- **Fold "Your links" into one line,** "Add your links (optional)", that opens the form. That's six inputs fewer.
- **Hide the Invite friends section until they publish.** Asking someone to invite friends before they've done anything is backwards, and publishing already opens the invite sheet.
- **Say what Publish does,** right next to the button: "Publishing adds your picks to the group chart and makes your poster."
- **Move the People tab.** It sits next to Artists, Songs and Albums but isn't a list. Make it its own section or a link.

## 3. Members can't easily get back to their list

`web/src/lib/Masthead.svelte:21`

The masthead has Charts, Graph, How it works, Your profile and Invite, but no link to the list page (`/me`). To edit their list, a member opens their profile and then taps "Edit your list". Add a "Your list" link to the masthead. This is the clearest bug in the review.

## 4. Publishing doesn't pay off

Publishing a first list opens the invite sheet and leaves the member on the editor. They never see their picks next to everyone else's, which is the reason to be here. After a first publish, show something like:

> You're in. 2 of your picks are on the chart (Charm is #3). Closest taste: @cat.

Then link to the charts with their picks highlighted. That one screen is what makes the point of the site obvious.

## 5. Words that mean nothing to a newcomer

"Graph", "Styles", "Tastemakers", "Closest pairs", "within 2 steps" and "invites and connections" all need explaining to someone new. They're good features, but they come second.

- **Nav:** rename "Graph" to something like "Who's who" or "People map".
- **Home charts:** start with the music tabs, and give the people tabs (Tastemakers, Closest pairs) a one-line explanation when they're picked.
- **Default chart tab:** it's always Artists (`web/src/routes/Home.svelte:72`). Locally that tab said "No artist lists yet" while 8 people had posted lists. Open on the first tab that has entries.

## Smaller things

- **Feedback button:** at phone width it covers body text on several pages (the invite subhead, the second list slot, the home charts heading). It could sit lower or shrink after the first view.
- **Picking a handle:** the page just says "You're in. Pick a handle." Say what the handle is for before asking: "It's how friends find your list."

## Suggested order

1. Add the "Your list" link and rewrite the invite page's copy and layout. Both are small and high impact.
2. Trim the list page: 5 slots, links folded away, Invite friends shown after publishing, a line on what Publish does.
3. Build the after-publish screen. It's the biggest change, and the one that best answers "what's the point".
4. Rename and explain the jargon, and fix the default chart tab.
