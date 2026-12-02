import type { assembleApplication } from "./assembly.ts";

type Concepts = ReturnType<typeof assembleApplication>["concepts"];

/**
 * Finds songs and suggestions whose word no longer exists and clears them. A suggestion sent to a
 * friend for no particular word targets that person and is left alone.
 *
 * Removing a word clears what refers to it, and a repair reaction clears anything written just
 * after. If that repair itself fails, a row is left that no read can reach. This sweep is the
 * recovery for that case. It uses only the concepts' own queries and actions, and clearing is safe
 * at any time: word identities are never reused, so a context with no word can never gain one.
 */
export async function clearOrphans(concepts: Concepts) {
  const missing = async (association: string) => (await concepts.Associating._get({ association })).length === 0;
  let songs = 0;
  let suggestions = 0;
  for (const { context } of await concepts.Annotating._contexts({})) {
    if (!await missing(context)) continue;
    await concepts.Annotating.clearContext({ context });
    songs += 1;
  }
  // A suggestion sent to a friend for no particular word targets the friend; it is not an orphan.
  const person = async (user: string) => (await concepts.UserAuthenticating._username({ user })).length > 0;
  for (const { target } of await concepts.Pitching._targets({})) {
    if (!await missing(target) || await person(target)) continue;
    await concepts.Pitching.clearTarget({ target });
    suggestions += 1;
  }
  return { songs, suggestions };
}
