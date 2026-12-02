# Application types

The server derives the user identity for protected requests from the session cookie.
Other concepts receive that opaque user identity through application reactions.
Associating owns each word. Annotating receives the word as an opaque context.
Pitching receives either the word or the recipient as an opaque target. Both receive
the song as an opaque item. Friending connects two users, and the
application reads it to decide who is in the limited audience of a word.

An item is a whole SoundCloud track. The browser can select one from the checked
library or resolve a pasted SoundCloud link to its track number. Annotating and Pitching never
interpret it, so when Excerpting joins the assembly, rebinding `Item` to an excerpt
identity changes the application binding and the code that builds the item.

```types
concrete Track
  A track identity such as soundcloud:293. The number has one to twelve digits and no leading zero.
concrete SuggestionTarget
  A word identity, or the recipient's user identity for a song sent for no word.
```

```instances
instantiate UserAuthenticating

instantiate Associating with
  User is UserAuthenticating.User

instantiate Annotating with
  Author is UserAuthenticating.User
  Item is Track
  Context is Associating.Association

instantiate Pitching with
  Person is UserAuthenticating.User
  Target is SuggestionTarget
  Item is Track

instantiate Friending with
  Person is UserAuthenticating.User
```
