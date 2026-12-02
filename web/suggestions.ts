import { computed, ref } from "vue/dist/vue.esm-bundler.js";
import { api } from "./api.ts";
import { explain, type Action } from "./messages.ts";
import type { Failure, Received, SentSuggestion } from "./types.ts";

const nothingReceived: Received = { forWords: [], withoutWord: [] };

/**
 * Every suggestion the signed-in person has sent, with whether each has been reviewed, and
 * everything suggested to them: for one of their words, or for no particular word.
 */
export function useSuggestions(sessionEnded: () => void) {
  const sent = ref<SentSuggestion[]>([]);
  const sentError = ref("");
  // Which sent suggestions went to a friend for no particular word, by pitch.
  const withoutWord = ref(new Set<string>());
  const received = ref<Received>(nothingReceived);
  const receivedError = ref("");
  // Everything sent to this person and not yet answered; the Friends page answers both kinds.
  const receivedWaiting = computed(() =>
    [...received.value.forWords, ...received.value.withoutWord].filter(entry => entry.fit === "PENDING").length);
  // A background check can overlap an action's reload. It never supersedes a reload, and lands only
  // if no reload started after it.
  let latest = 0;
  let latestReceived = 0;

  /**
   * Reads the sent suggestions again. A quiet load keeps what is on screen if it fails and leaves an
   * ended session for the person's next action to report.
   */
  async function loadSent(options: { quiet?: boolean } = {}) {
    const turn = options.quiet ? latest : ++latest;
    if (!options.quiet) sentError.value = "";
    try {
      const result = await api.suggestions.sent({});
      if (turn !== latest) return;
      if ("error" in result) {
        if (options.quiet) return;
        if (result.error === "UNAUTHORIZED") sessionEnded();
        sentError.value = explain("loadSent", result.error);
      } else {
        sent.value = result.suggestions;
        withoutWord.value = new Set(result.withoutWord.map(entry => entry.pitch));
        sentError.value = "";
      }
    } catch {
      if (turn === latest && !options.quiet) sentError.value = explain("loadSent", "NETWORK_ERROR");
    }
  }

  /** Reads what friends suggested to this person. A quiet load keeps what is on screen if it fails. */
  async function loadReceived(options: { quiet?: boolean } = {}) {
    const turn = options.quiet ? latestReceived : ++latestReceived;
    if (!options.quiet) receivedError.value = "";
    try {
      const result = await api.suggestions.received({});
      if (turn !== latestReceived) return;
      if ("error" in result) {
        if (options.quiet) return;
        if (result.error === "UNAUTHORIZED") sessionEnded();
        receivedError.value = explain("loadReceived", result.error);
      } else {
        received.value = result.received;
        receivedError.value = "";
      }
    } catch {
      if (turn === latestReceived && !options.quiet) receivedError.value = explain("loadReceived", "NETWORK_ERROR");
    }
  }

  function clear() {
    latest++;
    latestReceived++;
    sent.value = [];
    withoutWord.value = new Set();
    received.value = nothingReceived;
    sentError.value = "";
    receivedError.value = "";
  }

  /** Runs a request and reloads `reload` either way: a refusal usually means the screen was out of date. */
  async function change(action: Action, request: () => Promise<object>, reload: () => Promise<void>): Promise<Failure> {
    let failure: Failure;
    try {
      const result = await request();
      if ("error" in result) {
        if (result.error === "UNAUTHORIZED") sessionEnded();
        failure = explain(action, String(result.error));
      }
    } catch {
      return explain(action, "NETWORK_ERROR");
    }
    await reload();
    return failure;
  }

  /** Sends a friend a song for no particular word. */
  const sendToFriend = (username: string, item: string, note: string) =>
    change("sendToFriend", () => api.suggestions["send-to-friend"]({ username, item, note }), () => loadSent());
  /** Puts a song sent for no word into one of this person's words, as a private example. */
  const file = (pitch: string, association: string, qualities: string[] = []) =>
    change("file", () => api.suggestions.file({ pitch, association, note: "", qualities }), () => loadReceived());
  /** Passes on a song sent for no word: an ordinary review, as a miss, with nothing written. */
  const pass = (pitch: string) =>
    change("review", () => api.suggestions.review({ pitch, fit: "MISS", response: "" }), () => loadReceived());

  async function send(association: string, item: string, note: string): Promise<Failure> {
    let failure: Failure;
    try {
      const result = await api.suggestions.send({ association, item, note });
      if ("error" in result) {
        if (result.error === "UNAUTHORIZED") sessionEnded();
        return explain("suggest", result.error);
      }
      if (result.word.label === null) failure = explain("suggest", "WORD_REMOVED");
    } catch {
      return explain("suggest", "NETWORK_ERROR");
    }
    await loadSent();
    return failure;
  }

  async function withdraw(pitch: string): Promise<Failure> {
    let failure: Failure;
    try {
      const result = await api.suggestions.withdraw({ pitch });
      if ("error" in result) {
        if (result.error === "UNAUTHORIZED") sessionEnded();
        failure = explain("withdraw", result.error);
      }
    } catch {
      return explain("withdraw", "NETWORK_ERROR");
    }
    // Reload either way: a refusal usually means the list on screen was out of date.
    await loadSent();
    return failure;
  }

  return {
    sent, sentError, withoutWord, received, receivedError, receivedWaiting,
    loadSent, loadReceived, clear, send, sendToFriend, withdraw, file, pass,
  };
}

export type Suggestions = ReturnType<typeof useSuggestions>;

/**
 * What the contributor can tell about a suggestion they sent. Reviews stay private, so "added" is
 * said only when the song is among the examples the owner shows this person, where they could
 * already see it; a song added but kept private still reads as reviewed.
 */
export function progress(suggestion: SentSuggestion, owner: string, word: { label: string; examples: { item: string }[] } | null) {
  if (!suggestion.reviewed) return { state: "waiting", added: false, label: `Waiting for ${owner}` } as const;
  if (word?.examples.some(example => example.item === suggestion.item)) {
    return { state: "added", added: true, label: `Added to ${word.label}` } as const;
  }
  return { state: "reviewed", added: false, label: "Reviewed" } as const;
}
