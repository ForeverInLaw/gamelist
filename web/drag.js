// Dragging the tiles of a list marked `data-drop="eventName"`. The event tells which tile was let go, and
// before or after which other one; where that puts it is up to the client. A tile names itself in `data-id`.
import { EASE_OUT, isCalm } from "./motion/motion.js";
import Sortable from "./vendor/sortablejs-1.15.7/sortable.esm.js";

let sortable;
let drop;
// From the first move of a drag to the next press.
let dragged = false;

/** True from the press on a tile until it is let go. The list must not change in between. */
export const isHeld = () => Boolean(Sortable.dragged);

/** Makes `list` the one to drag in, or none. Calls `onRelease(event)` each time a tile is let go, without an event if it stayed. */
export function dragIn(list, onRelease) {
  if (sortable?.el === list) return;
  sortable?.destroy();
  sortable = list && new Sortable(list, {
    direction,
    // The browser's own dragging does not work by touch, nor on buttons in Firefox.
    forceFallback: true,
    fallbackTolerance: 5,
    animation: isCalm() ? 0 : 220,
    easing: EASE_OUT,
    // A finger that moves at once scrolls the page.
    delay: 200,
    delayOnTouchOnly: true,
    touchStartThreshold: 5,
    onStart: () => { dragged = true; },
    onUpdate: ({ item, oldIndex, newIndex }) => {
      const [side, target] = newIndex > oldIndex ? ["after", item.previousElementSibling] : ["before", item.nextElementSibling];
      drop = { type: list.dataset.drop, id: item.dataset.id, side, target: target.dataset.id };
    },
    // Comes first of all the calls at the end of a press. Sortable has finished when the microtask runs.
    onUnchoose: () => queueMicrotask(() => {
      const event = drop;
      drop = undefined;
      onRelease(event);
    }),
  });
}

/** Whether the halves of a tile that mean before and after are left and right, or top and bottom. */
function direction(_event, target) {
  // Between the tiles, for example while they make way. Sortable then asks whether the pointer is past the last one, and
  // taken for a column, a list whose last line is short would be past already in the lines above it.
  if (target === sortable.el) return "horizontal";
  const { left, right } = target.getBoundingClientRect();
  const besides = [target.previousElementSibling, target.nextElementSibling].some((tile) => {
    if (!tile || tile === Sortable.ghost) return false;
    const other = tile.getBoundingClientRect();
    return other.left >= right || other.right <= left;
  });
  return besides ? "horizontal" : "vertical";
}

// Letting go of a tile is not a click on what is under the pointer. A click from the keyboard has no `detail`.
addEventListener("pointerdown", () => { dragged = false; }, true);
addEventListener("click", (click) => {
  if (!dragged || click.detail === 0) return;
  click.preventDefault();
  click.stopImmediatePropagation();
}, true);

// The menu of a long press would take the finger away.
addEventListener("contextmenu", (menu) => { if (isHeld()) menu.preventDefault(); });
