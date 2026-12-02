import { defineComponent, onBeforeUnmount, onMounted, ref, type PropType } from "vue/dist/vue.esm-bundler.js";

let count = 0;

/**
 * A short explanation kept off the page until it is wanted: it appears on hover or keyboard focus,
 * and on a tap for a control that calls `toggle` (one that does nothing else). The control comes
 * from the slot, which receives the id to name in its `aria-describedby`. Escape or a press
 * elsewhere hides it. Same behavior as the word page's help button.
 */
export default defineComponent({
  props: {
    text: { type: String, required: true },
    align: { type: String as PropType<"start" | "end">, default: "start" },
  },
  setup() {
    const id = `tip-${++count}`;
    const root = ref<HTMLElement | null>(null);
    const shownBy = ref<"hover" | "focus" | "tap" | null>(null);

    // Pressing the control hides a hover tip, so it never covers what the press shows next (an error,
    // a toast). It stays hidden until the pointer leaves and comes back. A tap tip opens after this.
    let pressed = false;
    const enter = (event: PointerEvent) => { if (event.pointerType !== "touch" && !shownBy.value && !pressed) shownBy.value = "hover"; };
    const leave = () => {
      pressed = false;
      if (shownBy.value === "hover") shownBy.value = null;
    };
    const press = () => {
      pressed = true;
      if (shownBy.value === "hover" || shownBy.value === "focus") shownBy.value = null;
    };
    const focus = (event: FocusEvent) => {
      if (shownBy.value !== "tap" && (event.target as HTMLElement).matches(":focus-visible")) shownBy.value = "focus";
    };
    const blur = () => { if (shownBy.value === "focus") shownBy.value = null; };
    const toggle = () => { shownBy.value = shownBy.value === "tap" ? null : "tap"; };

    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") shownBy.value = null; };
    const outside = (event: PointerEvent) => { if (!root.value?.contains(event.target as Node)) shownBy.value = null; };
    onMounted(() => {
      document.addEventListener("keydown", escape);
      document.addEventListener("pointerdown", outside);
    });
    onBeforeUnmount(() => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside);
    });

    return { id, root, shownBy, enter, leave, press, focus, blur, toggle };
  },
  template: `
    <span ref="root" class="tip" :class="'is-' + align" @pointerenter="enter" @pointerleave="leave" @pointerdown="press" @focusin="focus" @focusout="blur">
      <slot :describedby="id" :toggle="toggle" :shown="!!shownBy"></slot>
      <span v-show="shownBy" :id="id" class="tip-bubble" role="tooltip">{{ text }}</span>
    </span>
  `,
});
