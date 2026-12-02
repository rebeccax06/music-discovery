# Suggestions

A signed-in person can suggest a song for a word they are able to open: anyone's
public word, or a friend's word that is limited to friends. They can also send a friend
a song for no particular word, and the friend decides which of their words, if any, it
belongs in. The owner reviews the
suggestion privately and may, as a separate step, add a match to their examples. A
suggestion never changes a word's examples by itself.

## Sending

[Sending a suggestion](reaction:Suggestions.Sending.Send) requires a session, a word
the sender may open, a SoundCloud [track identity](../types.md), and a note of at most 280
characters, which may be empty. Pitching accepts any target, so this reaction
decides who may suggest and passes the word's owner as the recipient. A word is open
to the sender when it is public, or when
[it is limited and Friending says the sender is the owner's friend](view:Suggestions.Sending.friendsWord).
A word the sender may not open and a word that does not exist receive the same
`WORD_NOT_FOUND` answer. Pitching itself refuses a suggestion to one's own word and a
second suggestion of the same track for the same word.

The reaction does not check whether the track is already one of the owner's
examples. If the example is private, refusing would reveal it.

A contributor can [list what they have sent](reaction:Suggestions.Sending.ListSent).
The answer also lists [which of those were sent for no particular word](former:Suggestions.Sending.SentWithoutWord),
by pitch identity, so the interface can say "for daniel" instead of naming a word.
[That list](former:Suggestions.Sending.SuggestionsSent) carries, for each suggestion,
the recipient's username, the word's identity, the track, the note, and whether it
has been reviewed, in pitch-identity order. It never carries the fit or the owner's
response, and it does not carry the word's label, which the owner may since have
changed or hidden. A contributor can [withdraw](reaction:Suggestions.Sending.Withdraw)
a suggestion until it is reviewed; Pitching enforces both the contributor and the
timing.

```endpoints
Suggestions.Sending.Send at /suggestions/send
Suggestions.Sending.ListSent at /suggestions/sent
Suggestions.Sending.Withdraw at /suggestions/withdraw
```

Sending a suggestion and adding a match to one's examples answer with the word as read
after the write, as adding a song does in the [Sound Wall](SoundWall.md#examples). If
the word was removed in between, its label is `null` and the interface reports that
nothing was kept.

## Sending to a friend

A person can [send a friend a song for no particular word](reaction:Suggestions.ToFriends.SendToFriend),
naming the friend by username and sending the same track and note fields. The friend
need not have shared any words. The pitch's
target is the friend: Pitching treats targets as opaque, and this application reads a
pitch whose target is its recipient as "for you, no word". Only
[a friend](view:Suggestions.ToFriends.friendNamed) may send one. A username that belongs
to nobody, and one that belongs to someone who is not a friend, receive the same
`PERSON_NOT_FOUND`. Pitching refuses a second suggestion of the same track to the same
person this way, as it does for a word. Ending the friendship leaves sent songs with
their recipient, like suggestions for words.

A person can [list everything suggested to them](reaction:Suggestions.ToFriends.ListReceived):
[two lists](former:Suggestions.ToFriends.SuggestionsReceived), one of suggestions for
their words (with the word's identity and label) and one of songs sent for no word. Each
entry carries the contributor's username, the track, the note, and the person's own fit.
Nobody else's review is in it, and the owner's private response is left to the personal
wall.

```endpoints
Suggestions.ToFriends.SendToFriend at /suggestions/send-to-friend
Suggestions.ToFriends.ListReceived at /suggestions/received
```

### A suggestion refers to a word that exists

A suggestion sent for no particular word refers to a person instead; it is never
cleared by the steps below.

1. **Owners.** Associating owns words. Pitching owns suggestions.
2. **What can violate it.** A suggestion reads its word, the owner removes the word
   and its suggestions, and then the suggestion writes.
3. **What preserves it.** Removing a word clears its suggestions. In addition, after
   every successful pitch, [a repair reaction](reaction:Suggestions.Sending.ClearSuggestionsOfMissingWord)
   clears the target again when it is neither a word nor a person. Clearing is
   idempotent.
4. **How long it can be false.** From the late write until the repair runs, within the
   same request flow.
5. **If the repair refuses or faults.** The suggestion stays in storage and cannot be
   reached through a word; its contributor can still withdraw it. The server sweeps
   for such rows at every start, using Pitching's `_targets` query and its
   `clearTarget` action, skips targets that are people, and logs what it clears.
6. **Automatic.** Yes.

## Reviewing

The word's owner [reviews a suggestion](reaction:Suggestions.Reviewing.Review) as a
match, a partial match, or a miss, with a response of at most 280 characters, and can
review it again later. Pitching enforces that only the recipient may review. The
owner reads the fit and response on their personal wall. Their received list on the
Friends page includes the fit. Contributors see whether a suggestion has been reviewed.

The owner can [add a reviewed match to their examples](reaction:Suggestions.Reviewing.Promote).
The reaction requires the pitch to have the session's user as its recipient and a
saved `MATCH`; anything else receives `NOT_A_MATCH`. It creates a private example
with the supplied note and qualities. Annotating allows one annotation per word and
track, so repeating the request, or sending it twice at once, adds one example and
answers the other with `ANNOTATION_EXISTS`. The pitch is left as it was: whether a
suggested track is among the examples is read from the examples.

A song sent for no particular word has no word to be a match for. Its recipient can
[add it to one of their words](reaction:Suggestions.Reviewing.File) in one step: the
reaction requires [the pitch to be theirs, sent for no word, and the word to be
theirs](view:Suggestions.Reviewing.fileable), creates a private example with the
supplied note and qualities, and then records the pitch as a `MATCH` with an empty
response, so the contributor sees it was reviewed. Anything else receives
`UNKNOWN_PITCH`. If the track is already an example of that word, Annotating refuses
with `ANNOTATION_EXISTS` and the pitch stays unreviewed. To pass on it, the recipient
reviews it as a miss.

On Friends, the recipient can approve a suggestion and add it privately in one
interaction, or deny it. The word page offers a separate review, with a partial
match and a private note. Answered suggestions move to a collapsible archive.
A match that still needs to be added stays in the recipient's active list.

```endpoints
Suggestions.Reviewing.Review at /suggestions/review
Suggestions.Reviewing.Promote at /suggestions/promote
Suggestions.Reviewing.File at /suggestions/file
```
