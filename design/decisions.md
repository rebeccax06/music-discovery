# Design decisions

Significant changes made while building the MVP, why they were made, and how each was
checked. The [product brief](../final-proj-deliverables/mvp-product-and-implementation-brief.md)
proposed most of them; this log records what was actually built. [F3](../final-proj-deliverables/sound-it-out-f3.md)
is the submitted snapshot of the earlier design; the files under `design/` are the
current specification.

Each entry names the difficulty, the decision, what was rejected, and the check. Test
names refer to files under `tests/`; results are in [verification](verification/README.md).

## Start here: three refinements that made the app simpler

Each one replaced a harder design with a smaller one that still does the job. Each is
visible in the code and checked by tests.

| Refinement | Before | After | Where to see it |
| --- | --- | --- | --- |
| **The description is computed, not stored** ([D1](#d1-the-draft-description-is-computed-never-stored)) | A stored draft needs four mechanisms: a generated-or-edited flag, a revision number against stale writes, a refresh rule, and a rule keeping private songs out of a public draft. Each can fail. | One pure function, `draft()`, applied to whatever songs the reader may see. Nothing is stored, so nothing goes stale, nothing overwrites an edit, and a visitor's draft cannot mention a private song. | [shared/draft.ts](../shared/draft.ts); [tests/shared/draft.test.ts](../tests/shared/draft.test.ts) (500 random cases) |
| **One wall view for every reader but the owner** ([D8](#d8-friends-and-a-third-audience-for-a-word)) | Adding friends seemed to need a second projection for friends, one for the Friends page, and one for the owner's preview, each of which could leak or drift. | One former, `VisibleWall(user, levels)`. Strangers get `PUBLIC`, friends get `LIMITED` and `PUBLIC`. The visited wall, the Friends page, and the preview all use it. Friendship is read on each request, so ending one closes access at once. | [src/compositions/SoundWall.ts](../src/compositions/SoundWall.ts) (`VisibleWall`); [privacy.test.ts](../tests/integration/privacy.test.ts) covers friends with no new projection code |
| **Owner constraints instead of transactions** ([D3](#d3-no-cross-concept-transactions), [D9](#d9-an-add-that-loses-the-race-to-a-removal-says-so)) | F3 required every multi-concept request to be atomic. The engine provides no cross-concept transactions, and a database transaction would couple the concepts' storage and need a replica set. | Every rule that must not race sits in the concept that owns it, behind a unique index or conditional write. The one cross-concept relation has a repair reaction, an honest answer after a race, and a startup sweep. | [Case study](verification/case-study/README.md): failure before the fix, success after, and a regression test that was itself fixed |

## How the work progressed, and how each step was checked

The brief's [increments](../final-proj-deliverables/mvp-product-and-implementation-brief.md#14-increments)
were built in order. Most of increments 1 to 6 and the friends feature landed in **one
commit, `c69f4a0`**, because they were built in a single working session with a coding
agent and committed together. That commit is larger than it should have been. It is
kept as is, because teammates' work is built on top of it. This table records the order
the work inside it was done and what was checked before the next step started.

| Step | What changed | Checked before going on |
| --- | --- | --- |
| 1. Words without descriptions | Associating: description optional | Concept tests updated; spec grammar check |
| 2. Songs | `Track` type; Annotating qualities and optional note; Pitching concept; `/wall/examples/*` routes; checked catalog | 28 concept and draft tests; then the Sound Wall HTTP tests, rewritten to set up through requests only (4 tests, 77 assertions) |
| 3. Draft description | `shared/draft.ts` | Pattern tests and 500 random cases |
| 4. Suggestions and review | `Suggestions` composition; repair reactions | Suggestion, privacy-sweep, and race tests: 47 passing |
| 5. Tests that bite | — | Two deliberate mutations, each reverted: exposing unshared songs, and dropping a repair while accepting suggestions for private words. Each failed three tests. |
| 6. Interface | Composables, components, stylesheet | Browser journeys. The first runs found four defects that the other tests had passed (see "How generated code was checked"). |
| 7. Friends | Friending concept; `LIMITED` audience; `Friends` composition; Friends page | Friending concept tests, including two races; friends HTTP tests; the privacy sweep extended to a friend and to a stranger with a pending request (56 passing) |

Every later change is its own commit, and each message says what was checked:

| Commit | Change |
| --- | --- |
| `085c57b` | Decision log, verification results, README |
| `00af7cd` | Deployment settings and the updated development plan |
| `bb09f35` | The forced-race test (failing before the fix, passing after); the startup sweep; recovery journeys, which found two more defects; and the advisory review |
| `1c71a5f` | Stress test of the unanswered-request window: 0 of 500 |
| `ea11c8c` | Merge with teammates' work on `main`; what was superseded, and why |
| `38ecbd6` | (Bhadra) Song privacy kept when a sharing change fails |

## D1. The draft description is computed, never stored

**Difficulty.** People can recognize what they hear far more easily than they can
write it. The brief's first idea was to generate a description and store it on the
word, which needs a generated-or-edited flag, a revision number so a late write cannot
overwrite a newer one, a refresh rule, and a rule stopping private songs from feeding
a public description. That is four mechanisms guarding one sentence.

**Decision.** Associating stores only what the owner wrote, which may be empty. The
interface computes the draft with `draft()` in [shared/draft.ts](../shared/draft.ts)
from whatever songs it is showing. An empty description means "show the draft".

**What this removed.** Stale drafts (nothing is stored), overwritten edits (the draft
never writes), and leaks (a visitor's draft is computed from the visitor's view, which
holds only shared songs).

**Rejected.** Storing the draft with a flag and revision. Generating a second "public
draft" on the server.

**Checked by.** `tests/shared/draft.test.ts`: each sentence pattern, plus 500 random
cases asserting that the draft is silent exactly when nothing was picked, never names
an unpicked quality, and does not depend on song order. `sound-wall.test.ts` asserts
that adding, editing, sharing, and removing songs leaves a written description
byte-for-byte unchanged. The browser journey edits the description and then removes a
song.

## D2. Qualities belong to the annotation

**Difficulty.** Picked qualities are new state; a separate tagging concept looks more
modular.

**Decision.** `qualities` is a field of an annotation in [Annotating](concepts/Annotating.md),
and the note became optional. Annotating stores qualities as opaque text; the list of
qualities on offer is application vocabulary in [shared/qualities.ts](../shared/qualities.ts),
checked when a request arrives.

**Why.** Qualities have the same author, lifecycle, and visibility as the annotation
they describe. A separate concept would need two more cascades and a rule tying its
visibility to the annotation's, with nothing reused.

**Spec change.** Annotating's purpose changed from "preserve an explanation" to
"record how an item relates to a context, with whatever explanation its author
chooses to give". The `INVALID_NOTE` refusal was removed. Signatures use an opaque
`Qualities` type because the spec grammar has no list type for parameters.

## D3. No cross-concept transactions

**Difficulty.** F3 required every multi-concept request to be atomic. The sync engine
commits each action separately and does not transact across actions
(`node_modules/@mit-sdg/sync-engine/docs/user/reference/operations.md`).

**Decision.** Each decision that must not race lives inside the concept that owns the
state, backed by a unique index or a conditional write:

| Rule | Owner | Mechanism |
| --- | --- | --- |
| One word per person and label | Associating | Unique index |
| One annotation per word and song (so promoting twice adds once) | Annotating | Unique index |
| One suggestion per word and song | Pitching | Unique index |
| A suggestion cannot be both withdrawn and reviewed | Pitching | Withdraw deletes only where still pending |
| A friend request is answered once | Friending | Accept, decline, and cancel each claim the request by deleting it |

The one relation no concept owns, that every example and suggestion refers to a word
that exists, is recorded in the [Sound Wall](compositions/SoundWall.md#an-example-refers-to-a-word-that-exists)
and [Suggestions](compositions/Suggestions.md#a-suggestion-refers-to-a-word-that-exists)
documents in the form the engine's design guide asks for: owners, what breaks it,
what preserves it, how long it can be false, and what happens if repair fails.

**Rejected.** MongoDB multi-document transactions (would need a replica set on the
host and would couple the concepts' storage). Soft-deleting words. A lock per word
(does not hold across server processes).

**Checked by.** `tests/integration/removal-race.test.ts`, described in D9.

## D4. Whole tracks now; Excerpting later

**Difficulty.** F3 binds an example to a millisecond interval. Exact start and stop
through the embedded player is unverified.

**Decision.** An example points at a whole catalog track (`Track` in
[types.md](types.md)). Excerpting is not implemented. Annotating and Pitching never
interpret the item, so adding it later changes `types.md` and the code that builds the
item, and no concept.

## D5. One Share panel over two stored facts, changed in fail-closed order

**Difficulty.** Someone else sees a song only when they may open the word and the song
is shown. Two switches in two places is the easiest thing to build and the hardest to
understand.

**Decision.** One Share panel on the word page holds both choices and shows the view
the server actually returns, from `/wall/preview`, never a simulation in the browser.
When one action broadens access and shares songs, the song settings are saved before
the word opens to the new audience. Switching a public word to friends while sharing
songs narrows access first. A failure to save the narrower audience therefore leaves
each song's prior sharing setting in place.

**Bug found and fixed.** The browser journey chose "Your friends", cancelled the "no
songs are shown" question, and then could not choose it again: the radio stayed
selected although the word was still private. The panel now keeps its own selection
that resets to the saved audience on cancel or failure. The journey asserts the reset.

Two follow-up browser tests forced failures while hiding a song and while switching a
public word to friends. The song checkbox now returns to its last confirmed setting
when a change fails. The audience test opens the public address as a signed-out visitor
and checks that they cannot read the private song note after the failed change or the
successful retry.

## D6. A suggestion never reveals a private example

Suggesting a song that is already a private example is accepted. Refusing would tell
the contributor the example exists. The owner learns of the overlap when adding the
match, where the answer is "This song is already one of your examples." A word the
sender may not open and a word that does not exist give the same answer.

**Checked by.** `suggestions.test.ts` compares the two answers field by field.

## D7. A word's link is the wall plus the word

`/?wall=alex&word=dreamy` opens a word without a separate endpoint. The cost is that
renaming a word changes its link; the rename form says so.

## D8. Friends, and a third audience for a word

**Difficulty.** Public links let strangers in, and private words help nobody. The
product is about friends showing each other what they mean, so there was no way to see
a friend's words, find where to suggest songs, or share with friends only.

**Decision.** A new [Friending](concepts/Friending.md) concept: one person asks, the
other accepts or declines, and either can end it. Associating's visibility gained a
middle value, `LIMITED`. Associating does not know what the limited audience is;
binding it to "the owner's friends" is the application's decision in the
[Friends composition](compositions/Friends.md).

The refinement that kept this simple: every reader other than the owner reads a wall
through **one** former, `VisibleWall(user, levels)`. A signed-out visitor gets
`["PUBLIC"]`, a friend `["LIMITED", "PUBLIC"]`. The Friends page, the visited wall,
and the owner's preview all use it, so the views cannot drift apart, and the existing
privacy sweep covers friends without new projection code. Friendship is read at the
moment of each request; nothing about it is copied into a word, so ending a
friendship closes the friends' words immediately.

**Rejected.** Sharing with a list of named people per word (more state, more choices
for the owner). Making friendship a property of the wall rather than of two people.

**Interface.** A Friends page holds the social side in one place: requests waiting,
friends with the words each has opened to you, and the songs you suggested with
whether each was reviewed. A visited wall shows where you stand with its owner and the
one next step. Signing in on someone's wall keeps you there. What friends do from their
own devices now appears without leaving the page ([D15](#d15-friends-see-each-other-act-without-reloading)).

**Checked by.** `tests/concepts/Friending.test.ts` (principle, every refusal, an
accept racing a cancel, two people asking each other at once). `friends.test.ts` over
HTTP. The privacy sweep now includes a friend, a stranger with an unanswered request,
and a contributor who is not a friend. Journey B in the browser.

## D9. An add that loses the race to a removal says so

**Difficulty.** Racing an add against its word's removal showed that the add could
store the song after the word was gone and still answer "added". The repair reaction
cleared the song, but the person had been told it was saved.

**Decision.** Every endpoint that writes into a word (adding a song, sending a
suggestion, adding a match) answers with
[the word as read after the write](compositions/SoundWall.md#examples). A missing word
comes back as `{ label: null }`, and the interface says "This word was just removed,
so the song was not kept." A label means the word still existed after the write, so a
later removal clears the song as part of that removal.

**Rejected.** Answering `WORD_NOT_FOUND` from a branch after the write. The engine does
not allow a branch inside a branch, which this needs, because ownership is checked
before the write.

**Recovery if the repair fails.** A row the repair missed cannot be reached, but it
should not be left to argument. The server sweeps at every start (`src/maintenance.ts`).
Using only Annotating's and Pitching's queries (`_contexts`, `_targets`, added for this)
and Associating's `_get`, it finds songs and suggestions whose word no longer exists,
clears them through the concepts' own actions, and logs what it cleared. Clearing is
always safe, because word identities are never reused.

**Checked by.**
- A forced-race test over HTTP removes the word at the exact moment the song is
  written. It fails on the code before this decision and passes after; both outputs
  are saved in the [case study](verification/case-study/README.md), which also records
  that the first version of this test could not fail and how that was discovered.
- Two deterministic tests write after a word's removal through the engine and assert
  that the repair clears the write.
- `orphans.test.ts` reproduces the state a failed repair leaves, and asserts that the
  sweep clears it and nothing else.
- Two race tests run 60 trials each and print how many interleavings took each path.

## D10. The draft and the rest of the page use the same vocabulary

Quality labels are stored as shown on the chips, for example "driving beat". The draft
uses a noun phrase for each, such as "a driving beat", kept beside the label in
`shared/qualities.ts`. A quality later removed from the offer still displays and can
be unpicked.

## D11. Recovering from an ended session keeps the person's place

The browser journeys exercise recovery as well as success: a track that will not load,
a failed save, a session that ends mid-task, a duplicate suggestion, and a word removed
while someone is suggesting for it. Two defects surfaced:

- **Lost work after signing in again.** The interface said "What you entered on this
  page is still here", but signing in reloaded the wall with a full loading screen,
  which discarded the song, qualities, and note being added. Re-authentication now
  reloads quietly in place.
- **Losing one's place.** The sign-in form appeared at the top of a long page while
  the person was far down at their song. The form now scrolls into view and takes
  focus. After signing in, focus returns to the control the person last used, which
  is remembered from focus events because a button loses focus while it is disabled
  during a request.

A track that fails to load now hides its empty player instead of leaving a blank gap
above the message. Journey D asserts each of these.

## D12. A player that stalls says so

**Evidence.** In one run of the playback check, Blue Boi became ready, played half a
second, and then did not advance for 24 seconds. The check failed. The run before it,
and every run since, passed.

**Diagnosis.** The check now records when each player became ready and when sound
started. Blue Boi was played 12 more times: ready after 0.6 to 0.9 s, sound after 1.1
to 1.4 s, every time. Across all saved runs, that one stall happened once in about 55
plays, mid-play, after the track was ready. That points to a passing network delay, not
to the track or to the app. A probe also confirmed that, under Chrome's normal autoplay
rules, a person's click on play does start the sound, so silence after a click is not
expected.

**Correction.** The app showed nothing in that situation. A person would sit in front
of a silent player with no way forward. The player now waits 8 seconds after becoming
ready (normal start is about 1.3 s). If no sound has played by then, it shows "Not
playing? Press play in the player, or open it on SoundCloud."

**Checked by, and how a recurrence is detected.**
- Journey D blocks only the audio host, `playback.media-streaming.soundcloud.cloud`,
  so the player is ready but silent, and asserts the hint and its link.
- Journey A asserts that the hint does **not** appear while sound is playing.
- `bun run check:tracks` reports, for each track, when it became ready and when sound
  started. `--only "<title>" --repeat N` replays one track to diagnose it.

## D13. The music is quieter than the word

**Difficulty.** The densest screen, the song library, put 14 near-black play circles
and 14 outlined "Choose" buttons beside each other. They were the heaviest marks on
the page, louder than the word and its description, and "LAKEY INSPIRED" was printed
nine times. Every song card on a word repeated the same black circle. "Remove word"
looked exactly as weighty as "Share…" and "Rename", although it is the one action that
destroys data. A confirmation message could also cover the last row of buttons.

**Decision.**
- **Play buttons are light:** a violet glyph on a pale violet circle, filling with
  violet on hover. The accent now marks one thing everywhere: sound, choices, and the
  primary action.
- **The library is grouped by artist.** Each artist is named once, as a small label,
  with that artist's songs beneath it, the way a record shelf is organized.
- **"Choose" is a quiet text action**, so the only filled button in the library is the
  one that commits ("Add to Dreamy").
- **"Remove word" is red text**, set apart on the right, away from the everyday
  actions.
- **The page leaves room at the bottom** so a confirmation never covers a button.

**Before and after.** [Library before](verification/visual/library-before.png) ·
[after](verification/visual/library-after.png) ·
[word page before](verification/visual/word-before.png) ·
[after](verification/visual/word-after.png). In the after screens, the record and the
word are the strongest elements, and the eye goes from the word, to its songs, to the
one primary action.

**Checked by.** Contrast of the new pairs: the play glyph on its circle is 5.24:1 (icons
need 3:1), and red text on the page is 7.78:1. Both are now part of
`bun scripts/contrast.ts`. The browser journeys pass unchanged, which confirms that every
control kept its accessible name. Grouping first listed the whole library under each
artist; the journeys caught it.

## D14. Put listening notes next to the song and sharing next to the word

The November 23 mentor meeting flagged that notes were easy to miss and sharing
made a word page longer. The song picker and editor now ask why the song fits, and
song cards label the saved answer as a listening note. Each listening tag shows a
short description on hover or keyboard focus. Tapping a tag also shows its
description.

The Share button is beside the word's audience status. It opens a dialog that
scrolls independently and returns focus to Share when dismissed. The dialog uses
the existing audience, song visibility, and preview actions. If the session ends
mid-save, the dialog gives focus to sign-in and reopens afterward with the saved
settings.

Journey A checks keyboard and touch access, the sharing preview, and session
recovery inside the dialog. Journey B checks that a friend can read the shared
listening note while private notes stay hidden.

## D15. Friends see each other act without reloading

**Difficulty.** The November 23 mentor meeting asked us to finish adding friends before
the beta, and the user study's second task has a participant send a request that the
facilitator accepts on another device. The circle was read again only when a tab came
back into view, so the participant would keep reading "Waiting for them to accept"
after it had been accepted. Three smaller gaps showed when we walked the journey with
two accounts. Nothing on the Friends page told a person their own username, which is
what a friend needs to add them. "Reviewed" looked the same whether the song had joined
the word or been turned down. Asking someone who had already asked you showed an error
pointing "below" when their request was above.

**Decision.**
- **A background check every ten seconds** while a signed-in tab is in view reads the
  circle, and on the Friends page the sent suggestions too. When friendship with the
  owner of a visited wall begins or ends, the wall is read again, so the friends' words
  appear or disappear in place. A background check that fails leaves the screen as it
  was. It never reports an ended session, which would take focus from what the person is
  doing; their next action reports it the usual way
  ([D11](#d11-recovering-from-an-ended-session-keeps-the-persons-place)). A check never
  replaces a reload that an action started after it.
- **"Added to Dreamy"** replaces "Reviewed" when the suggested song is among the
  examples the owner shows this person. They could already see the song there, so this
  reveals nothing the review kept private. A song added but kept private still reads as
  reviewed ([D6](#d6-a-suggestion-never-reveals-a-private-example)).
- **The Friends page shows your username** and copies a link to your wall. A signed-in
  visitor to that link is offered "Add … as a friend".
- **Asking someone who already asked you** points to their request and moves focus to
  its Accept button, so there is one place to answer it. Asking a friend, or someone
  you already asked, says so beside the field instead of at the top of the page.

**Rejected.** A push channel (server-sent events or a WebSocket). The sync engine has no
subscriptions, so the server would need a second path that every friends action
notifies. Its benefit at this scale is seconds. A second Accept button in the notice,
which gave screen-reader users two identically named controls.

**Checked by.** Journey B: asking someone who asked first offers exactly one Accept and
focuses it. A visitor who followed a friends' word's link and asked to be friends sees
that word open in place once the owner accepts, without reloading. The Friends page
names the visitor's username and explains asking an existing friend. Journey C: once the
owner shows an added suggestion, the contributor reads "Added to Dreamy" on the Friends
page and on the word. After the owner hides the song again, the reload check reads
"Reviewed". The new status pair, ink on mint, is in `bun scripts/contrast.ts` (13.44:1).
The first run of the new Journey B check failed because it looked for the word on the
wall, when the word had already opened: the address named it.

## D16. The Friends page says little and explains on hover

**Difficulty.** Walking the Friends page as a newcomer, the team found it wordy: a lead
paragraph, a hint under the field, a sentence about your username, "Open daniel's
wall" beside every name, the audience on every word, and a dashed card per suggestion
with a label, a note, and two links. The purple box for incoming requests was the one
part that read at a glance.

**Decision.** Keep the purple request box and give everything else the same weight.
- **Two sides.** On a wide screen, inviting people (requests waiting on you, asking
  someone, requests you sent) is on the left. Confirmed friends are on the right, on a
  deeper purple (`--lilac`) than the request box, so accepting someone visibly moves them
  across. On a phone the friends panel stacks between the two.
- **Explanations move into tips** that appear on hover or keyboard focus and on a tap:
  a "?" beside the heading, the Send request and Copy link buttons, and each
  suggestion's status. One `Tip` component does this the way the word page's help
  button already did. Escape or a press elsewhere closes it.
- **One short line per thing.** The field's label becomes its placeholder (the label is
  still there for screen readers), your username is one line, and a sent request reads
  "sam · request sent".
- **A friend is a name and their words.** The name opens their wall. Each word shows its
  song count only.
- **A suggestion is a song row** with a one-word status (Waiting, Reviewed, Added) and
  one link to the word it was for. The note stays on the word page.

**Rejected.** Hiding Remove behind a menu: it is already quiet text, and a menu adds a
step. Dropping the purple box in favour of a list: it is the clearest thing on the page.

**Merged with Rebecca's redesign (`ffc164b`).** Rebecca redesigned the same page at the
same time, from the earlier version. The merge adopts her initial avatar for each friend,
a Friends or Public pill on each word, loading states, the dashed empty state, the error
bubble under the username field, and her check that the page never scrolls sideways.
It keeps three things she changed, because the team had asked for them on this page:
confirmed friends on the right (hers put them on the left), the purple request box (hers
was white), and explanations in tips rather than on the page. Merging also found a tip
covering the field's error after a click, so a tip now hides when its control is
pressed.

**Checked by.** Journey B checks that the page has no instruction paragraph and that
the heading's tip appears on hover and goes away after. Journey C checks that tapping
a status explains it and tapping again hides it. The waiting status, dark violet on pale
violet, is in `bun scripts/contrast.ts` (6.92:1), and so is text on the friends
panel: ink at 10.80:1 and dark violet at 5.63:1. Grey text would fall to 4.05:1 there,
so the panel uses none.

## D17. Suggest a song from a friend's card

**Difficulty.** The Friends page listed a friend's words, but suggesting a song meant
opening one, finding "Suggest a song" lower on the word page, and coming back. The page
that gathers your friends was not where you could act for them.

**Decision.** Each friend gets a small **Suggest** button on their card (at first only
friends who had shared words; see [D18](#d18-a-song-for-any-word-and-suggestions-in-both-directions)). It opens a popup, not a new page. The popup's heading and Done stay at the top.
Below them are one chip per word (the first is chosen), a line saying what the chosen
word means to the friend (their description, or the draft from what they shared), and
the same song picker the word page uses. Songs already on the word, and songs you
already suggested for it, are marked and cannot be chosen. A song kept private is not
marked, as on the word page ([D6](#d6-a-suggestion-never-reveals-a-private-example)).
Sending closes the popup, confirms in a toast, returns focus to Suggest, and lists the
song under "Your suggestions" as Waiting. Escape or Done closes it without sending. If
the session ends, the popup steps aside for signing in and comes back as it was, like
the Share dialog. The Friends page and the word page call the same send.

**Rejected.** Opening the picker inside the card: the right-hand column is narrow, and a
14-song list would push the other friends off screen. Asking for the word after the
song: the word decides which songs are taken, and what the word means guides the choice.

**Checked by.** Journey B sends a suggestion from the popup and withdraws it from the
Friends page. It also checks the meaning line, the taken marks, focus returning to
Suggest, and Escape. Switching words with the arrow keys keeps focus on the chips,
and the heading stays in view while the list scrolls.

## D18. A song for any word, and suggestions in both directions

**Difficulty.** A suggestion needed a word the sender could see, so a friend who had
shared nothing could not be sent a song at all. The Friends page also showed only what
you had sent. What friends sent you was spread across your words' pages, so the page
about friends told half the story.

**Decision.**
- **Any word.** The suggest popup offers "Any word" beside a friend's words, and a
  friend with no shared words gets only that. The song goes to the friend for no
  particular word. Pitching's target is opaque, so the application uses the friend's own
  identity as the target ([Suggestions: Sending to a friend](compositions/Suggestions.md#sending-to-a-friend)).
  Only friends may send one, and anyone else gets the same answer as a username nobody
  has.
- **The owner places it.** A song sent for any word waits on the recipient's Friends
  page. **Approve** adds it to the word they pick, as a private example, in one step that
  also marks it reviewed. **Deny** is an ordinary private review as a miss.
- **Both directions, two colors.** "Suggestions" has two panels. **Sent to you**, warm
  apricot, lists everything friends sent you. **Sent by you**, cool blue, is the list
  from before, where a song for any word reads "For maya, any word". Both stay apart
  from the purples used for requests and friends.
- **Answer where it is listed.** Every suggestion sent to you has **Approve** and
  **Deny** on the Friends page. For one of your words, Approve does the word page's two
  steps at once: it marks a match and adds the song to that word, private until you share
  it. If adding fails, the match is kept and the row offers "Add to Dreamy". Deny saves a
  miss. The word page keeps the fuller review, with partial matches and a private note,
  and each row links to it. The nav badge counts every suggestion still waiting for an
  answer, plus friend requests. The sender only ever sees "Reviewed", or the song itself
  once it is shared.
- **Nothing becomes an orphan by mistake.** The repair after each pitch and the startup
  sweep both cleared any target that was not a word. They now leave targets that are
  people alone. Without that, every song for any word would have been deleted the
  moment it was sent.

**Rejected.** Making the sender type a word for the recipient. It adds a step, and it
cannot route to a private word without revealing whether that word exists. A new
concept for person-to-person recommendations: Pitching already says what is needed
(a proposal, a private judgment, withdrawal until judged) and is target-agnostic.

**Checked by.** `suggestions.test.ts`: only friends can send one, and a stranger, an
unknown username, and oneself get the same answer. A repeat is refused. The song
survives the repair, the startup sweep, and the end of the friendship. The received
list holds both kinds and nobody else's. Filing works only for the recipient, only for
a song sent for any word, and only into their own word, and filing twice adds once.
Passing is a miss. The privacy sweep covers the three new routes and a new marker in a
song's note. Journey C sends two songs for any word, adds one to Dreamy and passes the
other, checks the badge, and checks that the sender sees "Reviewed" and never
"Passed". Contrast for both new panels is in `bun scripts/contrast.ts` (all at least
4.92:1). Two new planted bugs each remove one cleanup guard, and the tests catch both
([mutations](verification/mutations.md), 15 of 15). Journey C has the owner approve one
and deny one of each kind on the Friends page, and checks the badge falls to zero.

**A failure along the way.** The mutation check was run while `bun run dev` was watching
the code against a local demo database. Each planted bug restarted that server, and its
startup sweep ran with the bug in place, clearing every song and one suggestion in the
demo database. No other database was touched. The mutation script now refuses to start
while a watching dev server is running.

## D19. A new suggestion is announced, and its word's album shows the count

**Difficulty.** A suggestion arrived silently. The album on your wall had a small
purple count that matched every other badge, and it changed only when you left the page
and came back. Nothing said that someone had just sent you a song.

**Decision.**
- **A yellow bubble on the album.** Each word's cover carries a yellow bubble at its
  corner with the number of suggestions waiting on that word. It pops in when it
  appears, unless reduced motion is set. Yellow now means "a suggestion is waiting for
  you" everywhere: the "New" status on the Friends page uses it too. The sleeve's
  accessible name already said "1 suggestion to review" and still does.
- **Announced once.** When a suggestion arrives, a notice says who sent what for which
  word ("daniel suggested a song for Hype"), with **Review** to open the word. Several
  at once read "4 new song suggestions", with **See them** to open the Friends page. A
  song for any word reads "maya sent you a song". Which suggestions have been announced
  is remembered in the browser, per person. A suggestion that came while you were away
  is announced when you return, and nothing is announced twice.
- **Live.** The 10-second background check already read what was sent to you. When the
  set of suggestions waiting on your words changes, the wall is read again, so the
  bubbles change in place.

**Rejected.** Push or email notifications: they need a service the course platform does
not provide, and they reach people outside the app. Counting reviewed suggestions in the
bubble: the bubble asks for attention, so it counts only what needs an answer.

**Checked by.** Journey C: the owner's first look at the wall shows the yellow 1 on
Dreamy. A second browser that had announced nothing signs in, is told "4 new song
suggestions", sees a yellow 2 on Dreamy, follows "See them" to the Friends page, and
after a reload is told nothing again. A scripted browser check: a suggestion made while
the owner looks at the wall shows the notice and the bubble within 10 seconds without a
reload, and **Review** opens the word with the suggestion in its list. Contrast of the
count on yellow is 9.80:1.

## D20. Answered suggestions move to an archive

**Difficulty.** Approving or denying a suggestion on the Friends page left it in the
list, now marked Added or Denied. Over time, what still needed an answer was buried
under what had already been settled, in both "Sent to you" and "Sent by you".

**Decision.**
- **The lists hold only what is waiting.** "Sent to you" lists new suggestions, plus a
  match that is not yet added, since that still has a step left. "Sent by you" lists
  what friends have not answered, which is also what can still be withdrawn. An answer
  takes the row off the page at once.
- **A small gray Archive button at the very bottom.** Below a thin gray line, under
  both columns, a small gray "Archive" shows how many are archived. Pressing it opens
  everything answered as compact one-line rows, all small and gray: song and artist,
  who it came from or went to, the word, and the answer (Added, Partial, Denied for
  what was sent to you; Reviewed, Added for what you sent). The two directions stay in
  separate groups. No actions, no colors and no players, so the archive reads as
  history. It is closed whenever the page opens.
- **The focus stays in the list.** When an answer takes away the row that had the
  focus, the focus moves to the row now in its place, or to the "Sent to you" heading
  when none is left. Withdrawing works the same way.
- Nothing changes in what the sender learns: only that a suggestion was reviewed, and
  that it was added once the owner shares the song.

**Rejected.** Deleting answered suggestions: the history is the only record of what was
sent and what came of it. Hiding them after a delay: a row that disappears on its own
looks like a lost answer. Keeping the panel colors in the archive (an earlier version):
it competed with the open lists for attention.

**Checked by.** Journey C: Warm Nights, answered on the word page earlier, is not in
Alex's list but is in the archive as Added with Open Dreamy. Each of four approvals and
denials removes its row and shows it in the archive as Added or Denied. The focus moves
to the next row, and to the heading after the last one. The list then reads "All
answered." Daniel's four reviewed suggestions are in the archive as Reviewed, not in
"Sent by you". Journey C also checks that the archive starts closed and opens on a
press.

## D21. The Share panel says almost nothing until asked

**Difficulty.** The Share panel ran to about 200 words: a sentence under each audience,
a paragraph about notes and qualities, two sentences about the link, a sentence about
people who aren't friends, and a full preview of the word. It took 1,300 pixels on a
laptop.

**Decision.**
- **Audiences are one line each.** "Only you", "Your friends", and "Anyone with the
  link" carry no sentence. What each means is a tip on hover or keyboard focus, and the
  radio's description for screen readers.
- **One short legend for the songs:** "Songs shown, with your notes and qualities".
- **The link has no label line or paragraph.** Who can open it, and that renaming the
  word changes it, is a tip on Copy link.
- **The preview is folded away.** A small gray "What your friends see" (or "What
  everyone sees") opens it. The name comes from what the server returns for people who
  aren't friends, so it still says who can really see the word. It replaces the
  sentence that said so.
- The confirmation when no song is shown reads "Friends would see only the word."

The panel is now 43 words and about 500 pixels tall.

**Rejected.** Dropping the preview: seeing exactly what others see is the point of the
panel (D5). Leaving it open: it was most of the length.

**Checked by.** Journey A: each audience reads as its label alone, the tip shows on
hover, and the radio is described by it. The preview starts closed, opens on a press,
and shows exactly the shared song and note. Journey C checks the toggle reads "What
everyone sees" once the word is public, and "What your friends see" again after.

## D22. Each library song starts with what a listener is likely to hear

**Difficulty.** Choosing a song opened 24 empty quality chips. New users did not know
where to start, and many added songs with no qualities, which left the draft
description empty.

**Decision.** Each library song carries four starting picks, one from each group:
vocals, rhythm, sound and feel. For example, Chill Day starts with no vocals, steady
groove, lo-fi texture and calm mood. Choosing a song selects them, with "Picked to
start, change any · Clear" above the chips. Any can be unpicked, and one more fits
under the five-quality limit. Leaving with only the starting picks does not warn about
unsaved work, because nothing was the person's own. Approving a suggestion on the
Friends page adds the song with its starting picks, editable on the word page. A song
added from a link has no starting picks, since the app knows nothing about it.

The picks were chosen from each artist's style, not from a careful listen. They should
be corrected after listening; they live in `shared/catalog.ts`.

**Checked by.** `tests/shared/catalog.test.ts`: every pick is an offered quality,
exactly one per group, under the limit. Journey A: Chill Day starts with its four, the
line disappears once a pick changes and returns when it is restored, and Clear empties
them.

## D23. Any SoundCloud song can be added by pasting its link

**Difficulty.** Only the 14 checked library songs could be added, so people could not
use the music they actually meant.

**Decision.**
- **A "Paste a SoundCloud link" box** sits above the library in every song picker. The
  browser asks SoundCloud's public oEmbed endpoint about the link (it allows requests
  from browsers). SoundCloud's answer gives the track number, title and artist. The
  song is listed under "From your links" and chosen, then continues exactly as a
  library song does: qualities, note, Add (or Send suggestion).
- **The server accepts any SoundCloud track number** (`soundcloud:` and up to twelve
  digits) where it accepted only library songs. The player address is still built only
  from those digits, so no text a person typed reaches it. Nothing new is stored, and
  no endpoint was added.
- **Anyone who sees the song looks it up by number.** Its title and artist come from
  SoundCloud by track number, and are remembered in that browser. Looked up by number,
  SoundCloud names the artist's page but not the song's, so the "SoundCloud" link opens
  the artist's page there.
- Refused with a reason beside the box: text that isn't a link, links outside
  soundcloud.com, playlists, and links SoundCloud doesn't know.

**Rejected.** Storing each added song on the server with a new concept: more state and
endpoints for a title SoundCloud already serves. Fetching SoundCloud from the server:
it adds an outbound request the browser can make itself.

**Limitation.** The song's title depends on SoundCloud answering; until it does, the
song reads "Looking up this song…". A song SoundCloud removes reads "This track is no
longer available", and what the person saved about it stays.

**Checked by.** `sound-wall.test.ts`: a song outside the library is kept and shared like
any other, and malformed identities (no digits, letters, a leading zero, thirteen
digits, links) are refused. Journey E (SoundCloud answered by a fixed reply): four kinds
of bad link are refused beside the box. A link with tracking parameters is listed,
chosen with no starting picks, and added with a quality and a note, and the draft
follows it. It plays from its track number only. A second browser that never saw the
link names it on the public word. A scripted check against the real SoundCloud added
Forss's "Soulhack" from its link.

## D24. The song picker explains what typing filters

Both study participants expected the track-or-artist field to search SoundCloud.
One needed help after a title returned no results. The picker now labels the field
**Filter the song library**. **Paste a SoundCloud track link** is a separate control
above it, and songs added that way stay above the library filter. When the library
has no match, the message names the library and suggests pasting a track link.
[Study findings](../final-proj-deliverables/user-testing/flawsandimprovements.md#flaw-3-variety-of-ui-annoyances)

Journey E checks that an artist query narrows the library, an absent title gets
the library-specific message, and the person can paste and add a song while the
filter is active. Clearing the filter restores the library list.

## How generated code was checked

Most code in this increment was written with a coding agent. Before building on it:

1. Specifications were changed first; `bun run check` fails when the generated
   contract and the code disagree.
2. The tests were made to fail on purpose. Two mutations were run and reverted:
   - Returning unshared songs from the public wall failed three tests, including the
     privacy sweep.
   - Removing the example repair reaction and accepting suggestions for private words
     failed three tests, including the deterministic repair test.
3. The browser journeys found six real defects that unit and HTTP tests had passed:
   - Creating a word did not open it, because the add screen unmounted before it
     could navigate.
   - The share panel radio did not reset after cancel (D5).
   - The phone header broke words mid-word.
   - Track status text squeezed track titles on phones.
   - Signing in after a session ended discarded the person's unsaved song (D11).
   - Focus was not returned after signing in again (D11).
4. A test was made to fail on purpose by running it against the pre-fix code. That
   run is what exposed a regression test that could not fail
   ([case study](verification/case-study/README.md)).
5. Screens from each journey were reviewed at desktop and phone widths
   ([screens](verification/screens/)).
6. The 30 advisories from the engine's checker were each reviewed and explained
   ([advisories](verification/advisories.md)). `bun run check` fails on any new one.
7. `bun run check:mutations` plants 13 specific bugs one at a time, such as a missing
   access check, a leak, or a dropped repair. For each, it runs the tests that should
   notice, and fails if any planted bug goes unnoticed. All 13 are caught
   ([mutations](verification/mutations.md)). This replaces the two one-off mutations
   above with a check anyone can rerun.
