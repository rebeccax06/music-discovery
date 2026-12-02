import { computed, defineComponent, nextTick, onMounted, ref, watch, type PropType } from "vue/dist/vue.esm-bundler.js";
import { startingQualities } from "../../shared/catalog.ts";
import type { Friends } from "../friends.ts";
import { address, go, wordKey } from "../route.ts";
import { progress, type Suggestions } from "../suggestions.ts";
import { notify } from "../toast.ts";
import type { Friend, ReceivedForWord, ReceivedSong, SentSuggestion } from "../types.ts";
import { trackName } from "../tracks.ts";
import type { Wall } from "../wall.ts";
import SuggestDialog from "./SuggestDialog.ts";
import Tip from "./Tip.ts";
import TrackPlayer from "./TrackPlayer.ts";

/**
 * The social side of the app in one place: who your friends are, the words they have opened to you
 * (the places you can suggest songs), requests waiting on either side, and how your suggestions went.
 * The page says as little as it can; explanations wait in tips until someone hovers, focuses, or taps.
 */
export default defineComponent({
  components: { SuggestDialog, Tip, TrackPlayer },
  props: {
    me: { type: String, required: true },
    friends: { type: Object as PropType<Friends>, required: true },
    suggestions: { type: Object as PropType<Suggestions>, required: true },
    wall: { type: Object as PropType<Wall>, required: true },
    sessionExpired: Boolean,
  },
  setup(props) {
    const heading = ref<HTMLElement | null>(null);
    const username = ref("");
    const pending = ref("");
    const error = ref("");
    // What went wrong with the add-a-friend form, shown beside it rather than at the top of the page.
    const askError = ref("");
    const removing = ref("");
    // The friend whose words the suggest popup is open for. Read from the circle each time, so the
    // popup follows what the friend shares, and closes if the friendship ends.
    const suggestingTo = ref("");
    const suggesting = computed(() => circle.value.friends.find(friend => friend.username === suggestingTo.value) ?? null);
    // Someone who already asked you, pointed out when you try to ask them, until their request is answered.
    const offer = ref("");
    const circle = computed(() => props.friends.circle.value);
    const sent = computed(() => props.suggestions.sent.value);
    const offered = computed(() => circle.value.received.some(person => person.username === offer.value) ? offer.value : "");
    watch(username, () => { offer.value = ""; askError.value = ""; });

    // Until the first read of each list answers, say it is loading rather than that it is empty.
    const loadingSent = ref(true);
    const loadingReceived = ref(true);
    onMounted(async () => {
      heading.value?.focus({ preventScroll: true });
      await Promise.all([
        props.friends.load(),
        props.suggestions.loadSent().finally(() => { loadingSent.value = false; }),
        props.suggestions.loadReceived().finally(() => { loadingReceived.value = false; }),
      ]);
    });

    async function run(key: string, action: () => Promise<string | undefined>, done: string, shown = error) {
      if (pending.value) return false;
      pending.value = key;
      error.value = "";
      askError.value = "";
      const failure = await action();
      pending.value = "";
      if (failure) {
        shown.value = failure;
        return false;
      }
      notify(done);
      return true;
    }

    /** The username as the circle spells it, when this person is in it. */
    function named(name: string) {
      const { friends, sent, received } = circle.value;
      return [...friends, ...sent, ...received].find(person => person.username.toLowerCase() === name.toLowerCase())?.username ?? name;
    }

    /**
     * Says why asking `name` would not help. When they asked first, points to their request and
     * moves to its Accept button, so there is one place to answer it. Returns whether it said anything.
     */
    async function explainStanding(name: string) {
      const standing = props.friends.standing(props.me, name);
      if (standing === "received") {
        askError.value = "";
        offer.value = named(name);
        await nextTick();
        const answer = document.querySelector<HTMLElement>(`.requests [data-person="${CSS.escape(offer.value)}"] .primary`);
        answer?.scrollIntoView({ block: "center", behavior: "smooth" });
        answer?.focus({ preventScroll: true });
      } else if (standing === "friend") {
        askError.value = `You and ${named(name)} are already friends.`;
      } else if (standing === "sent") {
        askError.value = `You already asked ${named(name)}.`;
      } else {
        return false;
      }
      return true;
    }

    async function ask() {
      const name = username.value.trim();
      offer.value = "";
      askError.value = "";
      if (!name) {
        askError.value = "Type a friend’s username.";
        return;
      }
      if (name.toLowerCase() === props.me.toLowerCase()) {
        askError.value = "That is your own username.";
        return;
      }
      if (await explainStanding(name)) return;
      if (await run("ask", () => props.friends.request(name), `Friend request sent to ${named(name)}`, askError)) username.value = "";
      // A refusal reloads the circle, which may show why: they asked first, or it already went through.
      else await explainStanding(name);
    }

    async function copyWallLink() {
      const link = address({ wall: props.me }).toString();
      try {
        await navigator.clipboard.writeText(link);
        notify("Link to your wall copied");
      } catch {
        notify(link);
      }
    }

    async function unfriend(friend: Friend) {
      if (await run(friend.username, () => props.friends.remove(friend.username), `You and ${friend.username} are no longer friends`)) {
        removing.value = "";
        await nextTick();
        heading.value?.focus();
      }
    }

    const songs = (count: number) => count === 1 ? "1 song" : `${count} songs`;
    const wallHref = (owner: string) => {
      const url = address({ wall: owner });
      return url.pathname + url.search;
    };

    function wordFor(suggestion: SentSuggestion) {
      const friend = circle.value.friends.find(entry => entry.username === suggestion.to);
      return friend?.wall.words.find(word => word.association === suggestion.word) ?? null;
    }

    /** A one-word status for a suggestion you sent, and the sentence that explains it on hover. */
    function status(suggestion: SentSuggestion) {
      const word = wordFor(suggestion);
      const { state } = progress(suggestion, suggestion.to, word);
      const to = suggestion.to;
      if (state === "added") return { state, label: "Added", tip: `${to} added it to ${word!.label}.` };
      if (state === "reviewed") return { state, label: "Reviewed", tip: `${to} listened and decided. What they thought stays private.` };
      return { state, label: "Waiting", tip: `${to} hasn’t looked at it yet. You can withdraw it until they do.` };
    }

    /** Where a suggestion you sent was for: a friend's word, or the friend themselves. */
    function sentFor(suggestion: SentSuggestion) {
      const word = wordFor(suggestion);
      if (word) return { word, label: `For ${suggestion.to}’s ${word.label}` };
      if (props.suggestions.withoutWord.value.has(suggestion.pitch)) return { word: null, label: `For ${suggestion.to}, any word` };
      return { word: null, label: `For ${suggestion.to}` };
    }

    /** Whether a suggested song is already among the examples of one of your words. */
    const inWord = (association: string, item: string) =>
      !!props.wall.words.value.find(word => word.association === association)?.examples.some(example => example.item === item);

    /**
     * Everything friends suggested to you: suggestions for one of your words, and songs for no
     * particular word, which you place here. The page lists only what still needs you: new ones, and
     * a match not yet added. Everything you answered moves to the archive.
     */
    type Incoming = { kind: "word"; entry: ReceivedForWord } | { kind: "loose"; entry: ReceivedSong };
    const allIncoming = computed<Incoming[]>(() => {
      const { forWords, withoutWord } = props.suggestions.received.value;
      return [
        ...forWords.map(entry => ({ kind: "word" as const, entry })),
        ...withoutWord.map(entry => ({ kind: "loose" as const, entry })),
      ];
    });
    const needsYou = (item: Incoming) =>
      item.entry.fit === "PENDING" || (item.kind === "word" && item.entry.fit === "MATCH" && !inWord(item.entry.word, item.entry.item));
    const incoming = computed(() => allIncoming.value.filter(needsYou)
      .sort((a, b) => Number(a.entry.fit !== "PENDING") - Number(b.entry.fit !== "PENDING")));
    const answeredIncoming = computed(() => allIncoming.value.filter(item => !needsYou(item)));
    // What you sent works the same way: the page lists what friends have yet to answer.
    const waitingSent = computed(() => sent.value.filter(suggestion => !suggestion.reviewed));
    const answeredSent = computed(() => sent.value.filter(suggestion => suggestion.reviewed));
    const archived = computed(() => answeredIncoming.value.length + answeredSent.value.length);
    const archiveOpen = ref(false);
    /** A song's title and artist on one line, for the archive's compact rows. */
    const songName = (item: string) => trackName(item, " · ");

    const myWords = computed(() => props.wall.words.value.map(word => ({ association: word.association, label: word.label })));
    // The word chosen for each song sent for no word, by pitch; the first of your words until changed.
    const fileTo = ref<Record<string, string>>({});
    const targetFor = (pitch: string) => fileTo.value[pitch] ?? myWords.value[0]?.association ?? "";

    /**
     * Answering or withdrawing a suggestion takes its row off the page. If that took the focus with
     * it, the focus moves to the row now in its place, or to the list's heading when none is left.
     */
    const toYouHeading = ref<HTMLElement | null>(null);
    const byYouHeading = ref<HTMLElement | null>(null);
    async function keepPlace(list: "to-you" | "by-you", index: number) {
      await nextTick();
      if (document.activeElement && document.activeElement !== document.body) return;
      const rows = document.querySelectorAll<HTMLElement>(`.inbox.is-${list} .sent-list > .suggestion`);
      const heading = list === "to-you" ? toYouHeading.value : byYouHeading.value;
      (rows[Math.min(index, rows.length - 1)] ?? heading)?.focus({ preventScroll: true });
    }
    async function answering(pitch: string, work: () => Promise<unknown>) {
      const index = incoming.value.findIndex(item => item.entry.pitch === pitch);
      await work();
      await keepPlace("to-you", index);
    }

    /**
     * A one-word status for something sent to you, and its explanation on hover. Your answers are
     * yours alone: the sender only ever learns that it was reviewed, or sees the song if you share it.
     */
    function incomingStatus(item: Incoming) {
      const { fit } = item.entry;
      if (fit === "PENDING") {
        return { state: "new", label: "New", tip: "Approve adds it to your word, kept private until you share it. Only you see whether you approved or denied it." };
      }
      if (item.kind === "loose") {
        return fit === "MATCH"
          ? { state: "added", label: "Added", tip: "You approved it into one of your words." }
          : { state: "reviewed", label: "Denied", tip: "Only you can see that you denied it." };
      }
      const { label } = item.entry;
      if (fit === "MATCH" && inWord(item.entry.word, item.entry.item)) return { state: "added", label: "Added", tip: `It’s in your ${label}.` };
      if (fit === "MATCH") return { state: "reviewed", label: "Match", tip: `You marked it a match. Add it to keep it in ${label}.` };
      if (fit === "PARTIAL") return { state: "reviewed", label: "Partial", tip: `You marked it a partial match for ${label}. Only you can see that.` };
      return { state: "reviewed", label: "Denied", tip: "Only you can see that you denied it." };
    }

    const added = (label: string) => `Added to ${label} · only you can see it until you share it`;
    const denied = "Denied · only you can see that";

    /**
     * Approving a suggestion for one of your words marks it a match and adds it to that word with the
     * song's starting picks, the two steps the word page offers separately. The picks can be changed
     * on the word page. If adding fails, the match is kept and "Add" retries.
     */
    const approveForWord = (entry: ReceivedForWord) => answering(entry.pitch, async () => {
      await run(entry.pitch, async () => {
        if (entry.fit !== "MATCH") {
          const failure = await props.wall.review(entry.pitch, "MATCH", "");
          if (failure) return failure;
        }
        return props.wall.promote(entry.pitch, startingQualities(entry.item), "");
      }, added(entry.label));
      await props.suggestions.loadReceived();
    });
    const denyForWord = (entry: ReceivedForWord) => answering(entry.pitch, async () => {
      await run(entry.pitch, () => props.wall.review(entry.pitch, "MISS", ""), denied);
      await props.suggestions.loadReceived();
    });

    /** Approving a song sent for any word adds it to the word you pick. */
    async function approveSong(song: ReceivedSong) {
      const association = targetFor(song.pitch);
      const label = myWords.value.find(word => word.association === association)?.label ?? "your word";
      let filed = false;
      await answering(song.pitch, async () => {
        filed = await run(song.pitch, () => props.suggestions.file(song.pitch, association, startingQualities(song.item)), added(label));
      });
      // The word gained a song; read the wall after the focus has found its place.
      if (filed) await props.wall.load({ quiet: true });
    }
    const denySong = (song: ReceivedSong) => answering(song.pitch, () => run(song.pitch, () => props.suggestions.pass(song.pitch), denied));
    const openOwnWord = (label: string) => go({ word: wordKey(label) });

    async function closeSuggest() {
      const owner = suggestingTo.value;
      suggestingTo.value = "";
      await nextTick();
      document.querySelector<HTMLElement>(`.friend-card[data-friend="${CSS.escape(owner)}"] .suggest-button`)?.focus();
    }

    const openWord = (owner: string, label: string) => go({ wall: owner, word: wordKey(label) });
    async function withdraw(suggestion: SentSuggestion) {
      const index = waitingSent.value.findIndex(entry => entry.pitch === suggestion.pitch);
      await run(suggestion.pitch, () => props.suggestions.withdraw(suggestion.pitch), "Suggestion withdrawn");
      await keepPlace("by-you", index);
    }

    return {
      heading, username, pending, error, askError, removing, offered, circle, sent, suggestingTo, suggesting, loadingSent, loadingReceived,
      incoming, answeredIncoming, waitingSent, answeredSent, archived, archiveOpen, songName, toYouHeading, byYouHeading, myWords, fileTo, targetFor,
      ask, copyWallLink, closeSuggest, run, unfriend, songs, wallHref, wordFor, status, sentFor, incomingStatus,
      approveForWord, denyForWord, approveSong, denySong, inWord, openOwnWord, openWord, withdraw, go,
    };
  },
  template: `
    <section class="friends-page">
      <div class="friends-head">
        <div class="page-head">
          <h1 ref="heading" tabindex="-1">Friends</h1>
          <Tip text="Friends can open the words you share with friends, and you can open theirs. Add someone by their username, then suggest songs for their words." v-slot="tip">
            <button class="help-dot" type="button" aria-label="About friends" :aria-describedby="tip.describedby"
              :aria-expanded="tip.shown" @click="tip.toggle"><span aria-hidden="true">?</span></button>
          </Tip>
        </div>
        <p v-if="friends.loadError.value" class="error" role="alert">{{ friends.loadError.value }}</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </div>

      <!-- Inviting people, on the left: requests waiting on you, then asking someone yourself. -->
      <div class="friends-invite">
        <section v-if="circle.received.length" class="requests" aria-labelledby="received-heading">
          <h2 id="received-heading" class="section-heading">Friend requests</h2>
          <ul class="people">
            <li v-for="person in circle.received" :key="person.username" class="person" :data-person="person.username">
              <span class="person-name">{{ person.username }}</span>
              <div class="form-actions">
                <button class="primary" type="button" :disabled="!!pending"
                  @click="run(person.username, () => friends.accept(person.username), 'You and ' + person.username + ' are now friends')">
                  Accept<span class="visually-hidden"> {{ person.username }}</span>
                </button>
                <button class="action" type="button" :disabled="!!pending"
                  @click="run(person.username, () => friends.decline(person.username), 'Request declined')">
                  Decline<span class="visually-hidden"> {{ person.username }}</span>
                </button>
              </div>
            </li>
          </ul>
        </section>

        <form class="add-friend-form" @submit.prevent="ask" :aria-busy="pending === 'ask'">
          <label for="friend-username" class="visually-hidden">Add a friend by username</label>
          <div class="link-row">
            <input id="friend-username" v-model="username" placeholder="Add a friend by username" autocomplete="off" autocapitalize="none" spellcheck="false"
              :readonly="pending === 'ask'" aria-describedby="friend-username-error" :aria-invalid="askError ? 'true' : undefined">
            <Tip text="They’ll see your request on their Friends page and can accept or decline it." align="end" v-slot="tip">
              <button class="primary" :disabled="!!pending" :aria-describedby="tip.describedby">{{ pending === 'ask' ? 'Sending…' : 'Send request' }}</button>
            </Tip>
          </div>
          <p v-if="askError" id="friend-username-error" class="error friend-field-error" role="alert">{{ askError }}</p>
          <p v-if="offered" class="notice" role="status">{{ offered }} already asked you. Answer their request above.</p>
          <div class="add-friend-meta">
            <p class="your-name">
              <span>Your username: <strong>{{ me }}</strong></span>
              <Tip text="Copies a link to your wall. Friends who open it can add you." v-slot="tip">
                <button class="text-button" type="button" :aria-describedby="tip.describedby" @click="copyWallLink">Copy link<span class="visually-hidden"> to your wall</span></button>
              </Tip>
            </p>
            <p v-for="person in circle.sent" :key="person.username" class="sent-request">
              <span><span class="person-name">{{ person.username }}</span> <span class="meta">· request sent</span></span>
              <button class="text-button is-quiet" type="button" :disabled="!!pending"
                @click="run(person.username, () => friends.cancel(person.username), 'Request cancelled')">
                Cancel<span class="visually-hidden"> request to {{ person.username }}</span>
              </button>
            </p>
          </div>
        </form>
      </div>

      <!-- Confirmed friends, on the right in their own shade. -->
      <section class="friends-circle" aria-labelledby="circle-heading">
        <h2 id="circle-heading" class="section-heading">Your friends<span v-if="circle.friends.length" class="count">{{ circle.friends.length }}</span></h2>
        <p v-if="!friends.loaded.value && !friends.loadError.value" class="circle-empty" role="status">Loading friends…</p>
        <div v-else-if="friends.loaded.value && !circle.friends.length" class="friends-empty">
          <p><strong>No friends yet</strong></p>
        </div>
        <ul v-else-if="circle.friends.length" class="friend-cards">
          <li v-for="friend in circle.friends" :key="friend.username" class="friend-card" :data-friend="friend.username">
            <div class="friend-head">
              <div class="friend-identity">
                <span class="friend-avatar" aria-hidden="true">{{ friend.username.slice(0, 1).toUpperCase() }}</span>
                <h3 class="friend-name">
                  <a :href="wallHref(friend.username)" @click.prevent="go({ wall: friend.username })">{{ friend.username }}<span class="visually-hidden">’s wall</span></a>
                </h3>
              </div>
              <div class="friend-actions">
                <button class="suggest-button" type="button" @click="suggestingTo = friend.username">
                  <span aria-hidden="true">+</span> Suggest<span class="visually-hidden"> a song to {{ friend.username }}</span>
                </button>
                <button v-if="removing !== friend.username" class="text-button is-quiet" type="button" @click="removing = friend.username">
                  Remove<span class="visually-hidden"> {{ friend.username }} as a friend</span>
                </button>
              </div>
            </div>
            <p v-if="!friend.wall.words.length" class="meta">No shared words yet</p>
            <ul v-else class="friend-words" :aria-label="friend.username + '’s words'">
              <li v-for="word in friend.wall.words" :key="word.association">
                <button class="friend-word" type="button" @click="openWord(friend.username, word.label)">
                  <span class="friend-word-label">{{ word.label }}</span>
                  <span class="meta">{{ songs(word.examples.length) }}</span>
                  <span class="friend-word-audience">{{ word.visibility === 'LIMITED' ? 'Friends' : 'Public' }}</span>
                </button>
              </li>
            </ul>
            <div v-if="removing === friend.username" class="confirm is-start" role="group" :aria-label="'Remove ' + friend.username + '?'">
              <p>Remove {{ friend.username }}? You’ll stop seeing each other’s friends-only words.</p>
              <div class="form-actions">
                <button class="primary danger" type="button" :disabled="!!pending" @click="unfriend(friend)">Remove friend</button>
                <button class="action" type="button" :disabled="!!pending" @click="removing = ''">Keep</button>
              </div>
            </div>
          </li>
        </ul>
      </section>

      <SuggestDialog v-if="suggesting" :friend="suggesting" :suggestions="suggestions" :session-expired="sessionExpired" @close="closeSuggest" />

      <section class="friends-section friends-sent" aria-labelledby="sent-heading">
        <h2 id="sent-heading" class="section-heading">Suggestions</h2>

        <!-- What friends sent you, in a warm color. -->
        <section class="inbox is-to-you" aria-labelledby="to-you-heading">
          <h3 id="to-you-heading" ref="toYouHeading" tabindex="-1" class="inbox-heading">Sent to you<span v-if="incoming.length" class="count">{{ incoming.length }}</span></h3>
          <p v-if="suggestions.receivedError.value" class="error" role="alert">{{ suggestions.receivedError.value }}</p>
          <p v-if="loadingReceived && !incoming.length" class="inbox-empty" role="status">Loading…</p>
          <p v-else-if="!incoming.length" class="inbox-empty">{{ answeredIncoming.length ? 'All answered.' : 'Songs friends send you show up here.' }}</p>
          <ul v-else class="sent-list">
            <li v-for="item in incoming" :key="item.entry.pitch" class="suggestion" tabindex="-1">
              <TrackPlayer :track="item.entry.item">
                <Tip :text="incomingStatus(item).tip" align="end" v-slot="tip">
                  <button class="sent-status" :class="'is-' + incomingStatus(item).state" type="button"
                    :aria-describedby="tip.describedby" :aria-expanded="tip.shown" @click="tip.toggle">{{ incomingStatus(item).label }}</button>
                </Tip>
              </TrackPlayer>
              <div class="sent-for">
                <span class="from">From <strong>{{ item.entry.from }}</strong><template v-if="item.kind === 'word'"> · for your {{ item.entry.label }}</template></span>
              </div>
              <p v-if="item.entry.note" class="sent-note">“{{ item.entry.note }}”</p>
              <div class="sent-for answer">
                <template v-if="item.kind === 'word'">
                  <template v-if="item.entry.fit === 'PENDING'">
                    <button class="approve-button" type="button" :disabled="!!pending" @click="approveForWord(item.entry)">
                      Approve<span class="visually-hidden"> and add this song to {{ item.entry.label }}</span>
                    </button>
                    <button class="deny-button" type="button" :disabled="!!pending" @click="denyForWord(item.entry)">
                      Deny<span class="visually-hidden"> this song for {{ item.entry.label }}</span>
                    </button>
                  </template>
                  <button v-else-if="item.entry.fit === 'MATCH' && !inWord(item.entry.word, item.entry.item)" class="approve-button" type="button"
                    :disabled="!!pending" @click="approveForWord(item.entry)">
                    Add to {{ item.entry.label }}
                  </button>
                  <button class="text-button is-quiet" type="button" @click="openOwnWord(item.entry.label)">
                    Open {{ item.entry.label }}
                  </button>
                </template>
                <template v-else-if="item.entry.fit === 'PENDING'">
                  <template v-if="myWords.length">
                    <label class="visually-hidden" :for="'file-' + item.entry.pitch">Word to add it to</label>
                    <select :id="'file-' + item.entry.pitch" class="file-select" :value="targetFor(item.entry.pitch)" :disabled="!!pending"
                      @change="fileTo[item.entry.pitch] = $event.target.value">
                      <option v-for="word in myWords" :key="word.association" :value="word.association">{{ word.label }}</option>
                    </select>
                    <button class="approve-button" type="button" :disabled="!!pending" @click="approveSong(item.entry)">
                      Approve<span class="visually-hidden"> and add this song to the chosen word</span>
                    </button>
                  </template>
                  <span v-else class="meta">Make a word to approve it into.</span>
                  <button class="deny-button" type="button" :disabled="!!pending" @click="denySong(item.entry)">
                    Deny<span class="visually-hidden"> this song</span>
                  </button>
                </template>
              </div>
            </li>
          </ul>
        </section>

        <!-- What you sent, in a cool color. -->
        <section class="inbox is-by-you" aria-labelledby="by-you-heading">
          <h3 id="by-you-heading" ref="byYouHeading" tabindex="-1" class="inbox-heading">Sent by you<span v-if="waitingSent.length" class="count">{{ waitingSent.length }}</span></h3>
          <p v-if="suggestions.sentError.value" class="error" role="alert">{{ suggestions.sentError.value }}</p>
          <p v-if="loadingSent && !waitingSent.length" class="inbox-empty" role="status">Loading…</p>
          <p v-else-if="!waitingSent.length" class="inbox-empty">{{ answeredSent.length ? 'Nothing waiting on friends.' : 'Songs you suggest to friends show up here.' }}</p>
          <ul v-else class="sent-list">
            <li v-for="suggestion in waitingSent" :key="suggestion.pitch" class="suggestion" tabindex="-1">
              <TrackPlayer :track="suggestion.item">
                <Tip :text="status(suggestion).tip" align="end" v-slot="tip">
                  <button class="sent-status" :class="'is-' + status(suggestion).state" type="button"
                    :aria-describedby="tip.describedby" :aria-expanded="tip.shown" @click="tip.toggle">{{ status(suggestion).label }}</button>
                </Tip>
              </TrackPlayer>
              <div class="sent-for">
                <button v-if="sentFor(suggestion).word" class="text-button" type="button" @click="openWord(suggestion.to, sentFor(suggestion).word.label)">
                  {{ sentFor(suggestion).label }}
                </button>
                <span v-else class="from">{{ sentFor(suggestion).label }}</span>
                <button class="text-button is-quiet" type="button" :disabled="!!pending" @click="withdraw(suggestion)">
                  Withdraw<span class="visually-hidden"> this suggestion</span>
                </button>
              </div>
            </li>
          </ul>
        </section>
      </section>

      <!-- Answered suggestions, at the very bottom, small and gray until asked for. -->
      <section class="friends-archive" aria-labelledby="archive-heading">
        <h2 id="archive-heading" class="archive-heading">
          <Tip text="Suggestions already answered, by you or by your friends." v-slot="tip">
            <button class="quiet-toggle" type="button" :aria-expanded="archiveOpen ? 'true' : 'false'" aria-controls="archive-panel"
              :aria-describedby="tip.describedby" @click="archiveOpen = !archiveOpen">
              Archive<span v-if="archived" class="count"><span class="visually-hidden">, </span>{{ archived }}<span class="visually-hidden"> answered</span></span>
              <span class="toggle-chevron" aria-hidden="true"></span>
            </button>
          </Tip>
        </h2>
        <div v-show="archiveOpen" id="archive-panel" class="archive-panel">
          <p v-if="!archived">Nothing answered yet.</p>
          <section v-if="answeredIncoming.length" class="archive-group is-to-you" aria-labelledby="archive-to-you-heading">
            <h3 id="archive-to-you-heading" class="archive-group-heading"><span class="visually-hidden">Archive: </span>Sent to you</h3>
            <ul class="archive-list">
              <li v-for="item in answeredIncoming" :key="item.entry.pitch" class="archive-row">
                <span class="archive-song">{{ songName(item.entry.item) }}</span>
                <span>from {{ item.entry.from }}</span>
                <button v-if="item.kind === 'word'" class="archive-link" type="button" @click="openOwnWord(item.entry.label)">
                  <span class="visually-hidden">Open </span>{{ item.entry.label }}
                </button>
                <Tip :text="incomingStatus(item).tip" align="end" v-slot="tip">
                  <button class="archive-status" type="button" :aria-describedby="tip.describedby" :aria-expanded="tip.shown"
                    @click="tip.toggle">{{ incomingStatus(item).label }}</button>
                </Tip>
              </li>
            </ul>
          </section>
          <section v-if="answeredSent.length" class="archive-group is-by-you" aria-labelledby="archive-by-you-heading">
            <h3 id="archive-by-you-heading" class="archive-group-heading"><span class="visually-hidden">Archive: </span>Sent by you</h3>
            <ul class="archive-list">
              <li v-for="suggestion in answeredSent" :key="suggestion.pitch" class="archive-row">
                <span class="archive-song">{{ songName(suggestion.item) }}</span>
                <button v-if="sentFor(suggestion).word" class="archive-link" type="button" @click="openWord(suggestion.to, sentFor(suggestion).word.label)">
                  {{ sentFor(suggestion).label }}
                </button>
                <span v-else>{{ sentFor(suggestion).label }}</span>
                <Tip :text="status(suggestion).tip" align="end" v-slot="tip">
                  <button class="archive-status" type="button" :aria-describedby="tip.describedby" :aria-expanded="tip.shown"
                    @click="tip.toggle">{{ status(suggestion).label }}</button>
                </Tip>
              </li>
            </ul>
          </section>
        </div>
      </section>
    </section>
  `,
});
