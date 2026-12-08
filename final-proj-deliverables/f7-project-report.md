# Sound It Out project report

*Draft for team review, December 7, 2026.*

## When “dreamy” means two different sounds

Asking a friend for dreamy music sounds straightforward until one person sends quiet acoustic songs and the other wanted layered synths with a steady beat. Even sending an example leaves room for guesswork. The friend might hear the slow tempo while the person who sent it cares about the distant vocals. A few messages can settle the question, but that explanation is hard to reuse when someone asks again weeks later. [Original problem framing](f2.md)

Sound It Out gives that explanation a place to live. A listener’s Sound Wall holds words such as *dreamy* and *hype*. Under each word, the listener can add songs and explain what to listen for. A friend can open a shared word, hear the examples, and try a recommendation of their own. The question behind the project was whether saving and sharing that context would make it easier for friends to understand each other’s taste.

## How the design changed

Our early design started with writing a definition and picking exact start and end times for song excerpts. We switched to whole tracks because we hadn’t verified that the embedded SoundCloud player could start and stop at precise times reliably. Keeping whole tracks gave us a playable workflow and let us focus on how people explain a song. Listeners can now start with an example, pick qualities such as *airy vocals* or *layered synths*, and optionally leave a note about what stood out. The app assembles a draft description from those choices. Listeners can write their own description whenever they want more precision. [Early concept design](sound-it-out-f3.md) · [Whole-track decision](../design/decisions.md#d4-whole-tracks-now-excerpting-later)

We originally imagined sharing words privately or publicly. Friends became a third audience so listeners could ask for recommendations without opening a word to anyone who received its link. The Share dialog puts the word’s audience, individual songs, and a preview together. A listener can share the word and one example while keeping another song and its note private. We also moved listening notes onto the song cards, where a friend can read them while listening. [Sharing and listening notes](../design/decisions.md#d14-put-listening-notes-next-to-the-song-and-sharing-next-to-the-word)

## What we built

A listener can create a word, choose a song from the checked library or paste a SoundCloud track link, and add up to five listening qualities and an optional note. The app plays whole tracks in SoundCloud’s embedded player. After sharing a word, listeners can take a friend’s suggestion and add it to their examples. The Friends page also lets friends send each other tracks without picking a specific word. A listener can review suggestions privately, and answered suggestions move into an archive so the active list shows what still needs attention. [Sound Wall](../design/compositions/SoundWall.md) · [Suggestions](../design/compositions/Suggestions.md)

The interface is built in Vue, with a Bun server and MongoDB. The server separates account access, words, annotations, suggestions, and friendships into modules that own their own records and rules. Application reactions connect those modules. For example, sending a suggestion involves checking that the sender can see the word, identifying its owner, and passing the track to the module that manages suggestions. The same server logic supplies the visitor’s wall, the Friends page, and the owner’s sharing preview. A visitor’s draft is built only from the songs that visitor may see, so it cannot reveal a quality picked for a private song. [Architecture and decisions](../design/decisions.md#start-here-three-refinements-that-made-the-app-simpler) · [Test instructions](../README.md#test-it)

## What we learned from user testing

Two participants familiar with streaming music worked through seven tasks, including listening to an example, adding a song, explaining a word, sharing it, and exchanging suggestions. Both mistook the field labeled **Find a track or artist** for a search across SoundCloud. One realized from the list below that it filtered the built-in library. The other needed a nudge after the search failed and also thought the preloaded results had been chosen to match that particular word. Placing the field next to the SoundCloud link input gave both participants a reasonable expectation that the app couldn’t fulfill. [Task list](user-testing/tasklist.md) · [Study 1](user-testing/Report1.md) · [Study 2](user-testing/Report2.md)

The studies also raised questions about the draft description. One participant saw it combine *powerful vocals* and *no vocals* and was unsure how editing a song’s qualities affected the result. Both participants questioned when they would use a Sound Wall in place of sending a track link. With two sessions, these observations give us specific behaviors to investigate. Whether people would reuse a saved description in a later conversation is still open. [Findings and priorities](user-testing/flawsandimprovements.md)

## The improvement we made

We prioritized the song picker because finding an example is one of the first steps in building a word. The two controls now have separate labels, **Paste a SoundCloud track link** and **Filter the song library**. The filter sits directly above the library. Tracks added from links appear above the filter in their own section. When a title doesn’t match the library, the message explains the scope and points back to the link field. A person bringing a particular song now has a visible way to continue. [Updated picker screenshot](visual-design/f7-song-picker.png) · [Design decision](../design/decisions.md#d24-the-song-picker-explains-what-typing-filters)

All 35 local browser checks passed on the updated build. The song-picker check filters by artist, tries a title outside the library, adds that song by its link while the filter is still active, and clears the filter to restore the library. The December 7 public check found the previous picker, so the updated picker still awaits deployment. A follow-up session could give someone a track outside the library and observe whether they choose the link field without prompting. [Change and regression check](https://github.com/rebeccax06/music-discovery/commit/b6f5ddaedf9bea11c0c6cec1bc3a07f043d455ed) · [Live app](https://sound-it-out.mit-sdg.dev/)
