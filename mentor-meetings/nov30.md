# November 30 Mentor Meeting

## Agenda

- Walk through the beta changes on `main` and review progress since alpha (10 minutes).
- Confirm beta scope and agree on the deployment, testing, and recording schedule (10 minutes).
- Review the user-testing tasks and confirm what to finish before the final demo (10 minutes).

## Progress and design changes

Song cards now make listening notes easier to find. The word page has a help button, explanations for listening tags, and a Share dialog that keeps audience, song visibility, and the visitor preview together. Sign-in now offers Commons alongside password accounts. These changes are on `main` and have passed local tests. The public app is still serving the alpha build.

## Issues to discuss

- Are any parts of the two-account journey still rough? Walk through adding a friend, accepting the request, opening a shared word, and suggesting a song.
- Should beta keep whole tracks? Confirm the decision on timestamped excerpts and make sure the F5 design and user journeys reflect it.
- Who will deploy and record the integrated build before F5 is due on Wednesday, December 2 at 11:59 p.m. ET? Confirm time to check Commons sign-in and sharing on the live app. [F5 handout](https://61040.github.io/fa26/assignments/f5/)
- Do our testing tasks show whether a friend can understand what the creator meant by a word? Check recruitment and session timing before the December 7 deadline. [Team testing plan](../final-proj-deliverables/f4-development-plan.md#44-user-testing-after-beta)

## Plans and decisions
theres a current uniqueness constraint where multiple people cant pitch the same thing, need to remove this from the design and update the behavior if it needs to be