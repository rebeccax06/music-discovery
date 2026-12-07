#### Flaw 1: App's value-add is unclear

**level** Conceptual, because it's a gap between the app's intentions and a user's evaluation

**severity** Minor in terms of task completion, as users were able to achieve intended goals and recovered fine.

**problem description**
During a debrief, both participants expressed confusion as to why they would use this app to describe music taste. P2 stated that they would just send a spotify link to their friends, and P1 made a similar statement. 
**Why it's occurring**
As of the deployed version during testing, the app is essentially a glorified playlist maker, and a limited one at that due to the inability to make a soundcloud search.
#### Bandaid Fixes
Injecting more pizzazz into the word meaning generation by adding a scrambling sort of animation, adding more pizzazz in general by having the song quality tags play an example of that quality when you hover over them.
#### UI Overhauls
Part of the issue is that much of the user's interaction with the app involves scrolling and clicking a bunch of buttons and not much listening to music. The app could inject some sort of music auto player to add a suggestion. Another option is to crank up the collaboraitve aspect by having a more single-page view where it's nothing but you and your friends' sound words on the page, and you have the ability to superimpose another friend's wall onto your own.
#### Flaw 2: Emotion description is opaque

**level** Conceptual

**severity** Moderate. Participants recovered and successfully finisehd the song editing task, but didn't leave with a clear sense of what each choice would do to the description.

**problem description**
P1 got a bit lucky and ran into no issues while editing songs to change the word description, while P2 ran into a bug where the description said hpye was both powerful and no vocals, as well as stated unsuredness on the effect a given song's quality would have on the description.
**Why it's occurring**
There is no information given to the user on *how* their song choices affecets the word description, only that the description will reflect them. P2 made the assumption that which quality was chosen was done by 3/4ths majority.
#### Bandaid Fixes
We could add a slider to the right of the screen that displays how many of which quality is contributing to the current emotional description. This could also be done via a hint text that would open an explanation model for the underlying algorithm.
#### UI Overhauls
We could add another way for users to descirbe songs in relation to other songs by allowing them to place songs along a spectrum for a specific quality, with the top and bottom of the spectrum decided by the user. Description generation could be decided by a weighted average of songs to the left and right of the midpoint of the spectrum.
#### Flaw 3: Variety of UI annoyances

**level** Physical, because it's a collection of problems that make the app ever so slighly less ergonomic.

**severity** Minor, because participants were able to recover from these errors by ignoring them.

**problem description**
During the pitching task, both P1 and P2 noticed the suggest a song button having misaligned text; P2 noted that all of the apps hint popups appear very quickly, which can be annoying as a user gets more used to the app. P2 macgyver'd a solution to de-select songs to share instead of clicking on the checkboxes.
Both participants also assumed the collection filter was a search through soundcloud due to its positioning and there not being as clear a delineation between selected songs and songs up for consideration.
**Why it's occurring**
The more interesting of these errors is expressed annoyance at the speed of and ubiquity of the hint popups, which occurs because there's nothing in the app that tries to tune the experience for less and more experienced users. The other error of note is the lack of clarity on song de-selection, which uses checkboxes instead of the buttons the user is used to in the rest of the UI.
**potential fixes**
#### Bandaid Fixes
Text misalignment and moving from checkboxes to buttons can be patched quite quickly, and the hint text can be changed to occur on a longer hover.
#### UI Overhauls
We could take this opportunity to break out of the typical website flow. Could switch to a similar wall-first approach as in Flaw 1's overhaul.
#### Priority List
With the time remaining, current priority should be toward increasing the clarity behind the emotional description generation as well as fixing the minor UI/UX problems. The first flaw would require a complete reworking of the application, and may be an extrapolation from the specific study participants. The second and third flaws are more objective problems that could improve the user experience for all participants.
