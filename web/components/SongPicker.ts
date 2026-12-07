import { computed, defineComponent, nextTick, ref, watch, type PropType } from "vue/dist/vue.esm-bundler.js";
import { catalog, startingQualities } from "../../shared/catalog.ts";
import { trackFromLink, trackInfo, type TrackInfo } from "../tracks.ts";
import { MAX_NOTE } from "../../shared/limits.ts";
import type { Failure } from "../types.ts";
import { warnBeforeLeaving } from "../unsaved.ts";
import QualityPicker from "./QualityPicker.ts";
import TrackPlayer from "./TrackPlayer.ts";

const FILTER_FROM = 9;
let instances = 0;

/**
 * Choosing a song and saying what you hear in it. Adding an example, sending a suggestion, and
 * adding a matched suggestion all use this, so the three behave alike. A failed submit keeps
 * everything the person picked and wrote.
 */
export default defineComponent({
  components: { QualityPicker, TrackPlayer },
  props: {
    heading: { type: String, required: true },
    commit: { type: String, required: true },
    committing: { type: String, required: true },
    /** Tracks that cannot be chosen, with the reason shown in place of the button. */
    taken: { type: Object as PropType<Record<string, string>>, default: () => ({}) },
    /** When set, the song is already decided and only what is heard in it is asked. */
    only: { type: String as PropType<string | null>, default: null },
    withQualities: { type: Boolean, default: true },
    noteLabel: { type: String, required: true },
    submit: { type: Function as PropType<(track: string, qualities: string[], note: string) => Promise<Failure>>, required: true },
  },
  emits: ["close"],
  setup(props, { emit }) {
    const id = `picker-${instances += 1}`;
    const query = ref("");
    const chosen = ref<string | null>(props.only);
    // A chosen song starts with what a listener is likely to hear in it; the person changes any of it.
    const starting = (track: string | null) => (track && props.withQualities ? startingQualities(track) : []);
    const picked = ref<string[]>(starting(props.only));
    const untouched = computed(() => {
      const preset = starting(chosen.value);
      return preset.length > 0 && picked.value.length === preset.length && preset.every(label => picked.value.includes(label));
    });
    const note = ref("");
    const pending = ref(false);
    const error = ref("");
    const root = ref<HTMLElement | null>(null);
    const showFilter = computed(() => !props.only && catalog.length >= FILTER_FROM);
    // Songs added from a pasted link in this picker, newest first. They are listed above the library.
    const linked = ref<TrackInfo[]>([]);
    const tracks = computed<ReadonlyArray<{ track: string; title: string; artist: string }>>(() => {
      if (props.only) {
        const info = trackInfo(props.only);
        return [{ track: props.only, title: info?.title ?? "", artist: info?.artist ?? "" }];
      }
      const wanted = query.value.trim().toLowerCase();
      return wanted
        ? catalog.filter(entry => `${entry.title} ${entry.artist}`.toLowerCase().includes(wanted))
        : catalog;
    });
    // Group the library by artist, so each artist is named once and the list reads as a shelf.
    const sections = computed(() => {
      const byArtist = new Map<string, typeof tracks.value>();
      for (const entry of tracks.value) byArtist.set(entry.artist, [...(byArtist.get(entry.artist) ?? []), entry]);
      const library = [...byArtist.entries()].map(([artist, entries]) => ({ artist, entries, links: false }));
      const librarySection = { name: "library", groups: library };
      return linked.value.length && !props.only
        ? [{ name: "links", groups: [{ artist: "From your links", entries: linked.value, links: true }] }, librarySection]
        : [librarySection];
    });

    // Pasting a SoundCloud link adds that song to the list and chooses it, so it continues as any song does.
    const link = ref("");
    const linkError = ref("");
    const linking = ref(false);
    watch(link, () => { linkError.value = ""; });
    async function addLink() {
      if (linking.value || pending.value) return;
      if (!link.value.trim()) {
        linkError.value = "Paste a link to a song on SoundCloud.";
        return;
      }
      linking.value = true;
      const result = await trackFromLink(link.value);
      linking.value = false;
      if (typeof result === "string") {
        linkError.value = result;
        return;
      }
      link.value = "";
      if (!catalog.some(entry => entry.track === result.track)) {
        linked.value = [result, ...linked.value.filter(entry => entry.track !== result.track)];
      } else {
        query.value = "";
      }
      if (!props.taken[result.track]) await choose(result.track);
      else linkError.value = `${result.title}: ${props.taken[result.track]}.`;
    }
    // The starting picks alone are not the person's work, so leaving with only those asks nothing.
    const dirty = computed(() => !!note.value.trim() || (picked.value.length > 0 && !untouched.value));
    warnBeforeLeaving(dirty);

    async function choose(track: string) {
      chosen.value = track;
      picked.value = starting(track);
      error.value = "";
      await nextTick();
      root.value?.querySelector<HTMLElement>(".song-form .chip, .song-form textarea")?.focus();
    }

    function unchoose() {
      chosen.value = null;
      picked.value = [];
      note.value = "";
      error.value = "";
    }

    async function send() {
      if (pending.value || !chosen.value) return;
      pending.value = true;
      error.value = "";
      const failure = await props.submit(chosen.value, picked.value, note.value.trim());
      pending.value = false;
      if (failure) {
        error.value = failure;
        return;
      }
      picked.value = [];
      note.value = "";
      if (props.only) emit("close");
      else chosen.value = null;
    }

    return {
      id, sections, query, chosen, picked, untouched, note, pending, error, root, showFilter, tracks, choose, unchoose, send, MAX_NOTE,
      link, linkError, linking, addLink,
    };
  },
  template: `
    <section ref="root" class="picker" :aria-labelledby="id">
      <div class="picker-head">
        <h3 :id="id">{{ heading }}</h3>
        <button class="action" type="button" :disabled="pending" @click="$emit('close')">Done</button>
      </div>
      <slot name="intro"></slot>
      <form v-if="!only" class="paste-link" novalidate @submit.prevent="addLink" :aria-busy="linking">
        <label :for="id + '-link'">Paste a SoundCloud track link</label>
        <div class="link-row">
          <input :id="id + '-link'" v-model="link" type="url" inputmode="url" placeholder="https://soundcloud.com/artist/track" autocomplete="off"
            spellcheck="false" :readonly="linking" :aria-invalid="linkError ? 'true' : undefined" :aria-describedby="linkError ? id + '-link-error' : undefined">
          <button class="action" :disabled="linking || pending">{{ linking ? 'Finding…' : 'Add link' }}</button>
        </div>
        <p v-if="linkError" :id="id + '-link-error'" class="error" role="alert">{{ linkError }}</p>
      </form>
      <template v-for="section in sections" :key="section.name">
        <div v-if="section.name === 'library' && showFilter" class="field library-filter">
          <label :for="id + '-filter'">Filter the song library</label>
          <input :id="id + '-filter'" v-model="query" class="search" type="search" placeholder="Track title or artist" autocomplete="off">
          <p role="status" class="meta"><template v-if="!tracks.length">No library tracks match “{{ query.trim() }}”. Try a different title or artist, or paste a SoundCloud track link above.</template></p>
        </div>
        <section v-for="group in section.groups" :key="group.artist" class="artist-group" :aria-label="group.artist">
          <p v-if="!only" class="section-label artist-name" aria-hidden="true">{{ group.artist }}</p>
          <ul class="songs">
            <li v-for="entry in group.entries" :key="entry.track" class="song" :class="{ 'is-chosen': chosen === entry.track }">
              <TrackPlayer :track="entry.track" :show-artist="!!only || group.links">
                <span v-if="taken[entry.track]" class="audience">{{ taken[entry.track] }}</span>
                <button v-else-if="chosen !== entry.track" class="text-button choose" type="button" :disabled="pending" @click="choose(entry.track)">
                  Choose<span class="visually-hidden"> {{ entry.title }}</span>
                </button>
              </TrackPlayer>
              <form v-if="chosen === entry.track" class="song-form" @submit.prevent="send" :aria-busy="pending">
                <p v-if="withQualities && untouched" class="field-hint starting-picks">
                  Picked to start, change any ·
                  <button class="text-button" type="button" :disabled="pending" @click="picked = []">Clear</button>
                </p>
                <QualityPicker v-if="withQualities" v-model="picked" :disabled="pending" />
                <div class="field">
                  <label :for="id + '-note'">{{ noteLabel }} <span class="optional">optional</span></label>
                  <textarea :id="id + '-note'" v-model="note" :maxlength="MAX_NOTE" rows="2" :readonly="pending"></textarea>
                </div>
                <p v-if="error" class="error" role="alert">{{ error }}</p>
                <div class="form-actions">
                  <button class="primary" :disabled="pending">{{ pending ? committing : commit }}</button>
                  <button v-if="!only" class="action" type="button" :disabled="pending" @click="unchoose">Choose a different song</button>
                </div>
              </form>
            </li>
          </ul>
        </section>
      </template>
    </section>
  `,
});
