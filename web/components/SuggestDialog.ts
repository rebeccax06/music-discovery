import { computed, defineComponent, nextTick, onMounted, ref, watch, type PropType } from "vue/dist/vue.esm-bundler.js";
import { draft } from "../../shared/draft.ts";
import type { Suggestions } from "../suggestions.ts";
import { notify } from "../toast.ts";
import type { Friend } from "../types.ts";
import SongPicker from "./SongPicker.ts";

/** The choice that sends a song for no particular word; the friend decides where it belongs. */
const ANY_WORD = "any-word";

/**
 * Suggesting a song to a friend without leaving the Friends page: pick one of the words they have
 * opened to you, or "Any word" to let them decide, choose a song, and send. A friend who has shared
 * no words gets only "Any word". Sending closes the popup.
 * If the session ends, the popup steps aside for signing in and comes back as it was, the way the
 * Share dialog does.
 */
export default defineComponent({
  components: { SongPicker },
  props: {
    friend: { type: Object as PropType<Friend>, required: true },
    suggestions: { type: Object as PropType<Suggestions>, required: true },
    sessionExpired: Boolean,
  },
  emits: ["close"],
  setup(props, { emit }) {
    const dialog = ref<HTMLDialogElement | null>(null);
    const owner = computed(() => props.friend.username);
    const words = computed(() => props.friend.wall.words);
    const options = computed(() => [
      ...words.value.map(entry => ({ value: entry.association, label: entry.label })),
      { value: ANY_WORD, label: "Any word" },
    ]);
    const chosen = ref(words.value[0]?.association ?? ANY_WORD);
    const word = computed(() => words.value.find(entry => entry.association === chosen.value) ?? null);
    // A word can disappear while the popup is open (the owner hid or removed it); fall back to another.
    watch(words, now => {
      if (chosen.value !== ANY_WORD && !now.some(entry => entry.association === chosen.value)) chosen.value = now[0]?.association ?? ANY_WORD;
    });

    // Switching words starts the picker afresh (a song chosen for one word may be taken on another),
    // which replaces the word chips too, so keep keyboard focus on the chip just chosen.
    watch(chosen, async () => {
      const onChip = !!document.activeElement?.matches(".word-option input");
      await nextTick();
      if (onChip) dialog.value?.querySelector<HTMLElement>(`.word-option input[value="${CSS.escape(chosen.value)}"]`)?.focus();
    });

    const meaning = computed(() => {
      if (!word.value) return `${owner.value} decides which of their words it fits.`;
      return word.value.description || draft(word.value.label, word.value.examples, { owner: false, name: owner.value }) || "";
    });
    const taken = computed(() => {
      if (!word.value) {
        const loose = props.suggestions.sent.value.filter(suggestion =>
          suggestion.to === owner.value && props.suggestions.withoutWord.value.has(suggestion.pitch));
        return Object.fromEntries(loose.map(suggestion => [suggestion.item, "You suggested this"]));
      }
      const sent = props.suggestions.sent.value.filter(suggestion => suggestion.word === word.value!.association);
      return {
        ...Object.fromEntries(word.value.examples.map(example => [example.item, "Already on this word"])),
        ...Object.fromEntries(sent.map(suggestion => [suggestion.item, "You suggested this"])),
      };
    });

    function syncDialog() {
      if (props.sessionExpired) dialog.value?.close();
      else if (!dialog.value?.open) dialog.value?.showModal();
    }
    onMounted(syncDialog);
    watch(() => props.sessionExpired, syncDialog, { flush: "post" });

    function close() {
      dialog.value?.close();
      emit("close");
    }

    async function send(track: string, _qualities: string[], note: string) {
      const target = word.value;
      const failure = target
        ? await props.suggestions.send(target.association, track, note)
        : await props.suggestions.sendToFriend(owner.value, track, note);
      if (!failure) {
        notify(target ? `Sent to ${owner.value} for ${target.label}` : `Sent to ${owner.value}`);
        // Let the picker finish its own bookkeeping before the popup goes away.
        void nextTick(close);
      }
      return failure;
    }

    return { dialog, owner, options, chosen, word, meaning, taken, close, send };
  },
  template: `
    <dialog ref="dialog" class="suggest-dialog" :aria-label="'Suggest a song to ' + owner" @cancel.prevent="close">
      <div class="suggest">
        <SongPicker :key="chosen" :heading="'Suggest a song to ' + owner"
          commit="Send suggestion" committing="Sending…" note-label="Why this song?" :with-qualities="false"
          :taken="taken" :submit="send" @close="close">
          <template #intro>
            <fieldset class="word-choice">
              <legend class="visually-hidden">{{ owner }}’s words</legend>
              <label v-for="option in options" :key="option.value" class="word-option"
                :class="{ 'is-chosen': chosen === option.value, 'is-any': option.value === 'any-word' }">
                <input v-model="chosen" type="radio" name="suggest-word" :value="option.value">
                <span>{{ option.label }}</span>
              </label>
            </fieldset>
            <p v-if="meaning" class="suggest-meaning">{{ meaning }}</p>
          </template>
        </SongPicker>
      </div>
    </dialog>
  `,
});
