// Connects the page to the client. The rules, the state and the HTML live in client/*.blood.
import { Idiomorph } from "./vendor/idiomorph-0.8.0/idiomorph.esm.js";
import { loadModule, startClient } from "./client.js";
import { runCommand } from "./commands.js";
import { dragIn, isHeld } from "./drag.js";
import { Motion } from "./motion/motion.js";
import { onDocumentChange, readDocument, takeChange } from "./storage.js";

const root = document.getElementById("app");
const motion = new Motion(root);

let module;
let send;

// The form that was filled in since it was last sent, if it sends itself.
let unsent;
let timer;
// The form whose fields must not be updated now.
let kept;
// The page as it should be by now, if a tile being dragged keeps it from changing.
let waiting;
// The page as it was last put there, or nothing after a drag has moved a tile of it.
let shown;
// The frame that adds the rest of a long list.
let late;
// More tiles than fit on a screen.
const FIRST_SCREEN = 60;

const message = (event) => ({ event, context: { newId: crypto.randomUUID(), now: Date.now() } });

/** Starts a client from the saved document. */
function open(afterCrash) {
  send = startClient(module);
  apply(send(message({ type: "opened", stored: readDocument(), after_crash: afterCrash, fragment: location.hash })));
}

function apply({ html, commands }) {
  const carryOut = () => commands.map((command) => runCommand(command, report)).filter(Boolean);
  let answers;
  if (isHeld()) {
    waiting = html;
    answers = carryOut();
  } else {
    // Only another view of the library asks for the top.
    const isNewView = commands.some(({ type }) => type === "scrollToTop");
    motion.follow(() => {
      render(html, isNewView);
      answers = carryOut();
    });
  }
  answers.forEach(deliver);
}

function render(html, isNewView = false) {
  waiting = undefined;
  // The answer to a save rarely changes anything, and comparing the text of the page is much cheaper than its elements.
  if (html === shown) return;
  // Fields that are being filled in do not get all of it.
  shown = kept ? undefined : html;
  cancelAnimationFrame(late);
  // In a document of its own: what enters this one starts to load its images, even if it never gets to the page.
  // Parsed inside a copy of the root, because moving thousands of elements into one takes as long as parsing them.
  const [opening, closing] = root.cloneNode().outerHTML.split(/(?=<\/)/);
  const next = new DOMParser().parseFromString(opening + html + closing, "text/html").body.firstElementChild;
  if (isNewView) showLater([...next.querySelectorAll("#library > li")].slice(FIRST_SCREEN));
  // Elements keep their identity by `id`.
  Idiomorph.morph(root, next, {
    morphStyle: "outerHTML",
    callbacks: {
      beforeAttributeUpdated: (name, element, change) => {
        if (motion.owns(name)) return false;
        if (kept && element.form === kept) return false;
        // Set by `aim`.
        if (name === "aria-labelledby" && element.popover) return false;
        // A field without a `value` in the HTML belongs to the visitor, so an update leaves its text alone.
        // Whether a dialog is `open` is the browser's business.
        return !(change === "remove" && (name === "value" || name === "open"));
      },
      // Most of the page stays the same. Skipping those parts whole keeps a large library quick.
      beforeNodeMorphed: (element, next) => {
        if (element.isEqualNode(next)) return false;
        if (!element.matches?.("[data-wall]")) return true;
        exchangeTiles(element, next);
        return !element.isEqualNode(next);
      },
    },
  });
  dragIn(root.querySelector("[data-drop]"), release);
}

/** Adds the tiles far down a long list once the first screen of it is there: the press gets its answer sooner. */
function showLater(tiles) {
  if (tiles.length === 0) return;
  for (const tile of tiles) tile.remove();
  let shown = 0;
  // Each time as many as there are already, so that no frame has to wait for all of them.
  const more = () => {
    const part = tiles.slice(shown, shown + FIRST_SCREEN + shown);
    shown += part.length;
    document.getElementById("library").append(...part);
    motion.watch(part);
    if (shown < tiles.length) late = requestAnimationFrame(more);
  };
  // A frame is painted before the first of them.
  late = requestAnimationFrame(() => { late = requestAnimationFrame(more); });
}

/**
 * Makes the tiles of a list those of `next`, in its order; what is in them follows later. Idiomorph would look for each
 * new tile among all old ones and import it, which takes many seconds when a backup exchanges thousands: `importNode`
 * needs 2 ms for a tile in Chromium, `cloneNode` a hundredth of that.
 */
function exchangeTiles(list, next) {
  const tiles = new Map([...list.children].map((tile) => [tile.id, tile]));
  const wanted = [...next.children].map((tile) => tiles.get(tile.id) ?? tile.cloneNode(true));
  const staying = new Set(wanted);
  for (const tile of tiles.values()) if (!staying.has(tile)) tile.remove();
  const settled = longestRun(wanted, new Map([...list.children].map((tile, at) => [tile, at])));
  const focused = document.activeElement;
  let place = null;
  for (const tile of wanted.reverse()) {
    if (!settled.has(tile)) {
      // A tile that is moved keeps the focus and what it plays, where the browser can do that.
      if (tile.isConnected && list.moveBefore) list.moveBefore(tile, place);
      else list.insertBefore(tile, place);
    }
    place = tile;
  }
  if (list.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

/** The most tiles that can stay where they are: `places` says where each one is now, and new ones are not in it. */
function longestRun(tiles, places) {
  // `ends[n]` ends the run of n + 1 tiles whose last place is the first possible.
  const ends = [];
  const before = new Map();
  for (const tile of tiles) {
    const place = places.get(tile);
    if (place === undefined) continue;
    let [from, to] = [0, ends.length];
    while (from < to) {
      const middle = (from + to) >> 1;
      if (places.get(ends[middle]) < place) from = middle + 1;
      else to = middle;
    }
    before.set(tile, ends[from - 1]);
    ends[from] = tile;
  }
  const run = new Set();
  for (let tile = ends.at(-1); tile; tile = before.get(tile)) run.add(tile);
  return run;
}

/** A tile was let go; `drop` is the event if it is in another place now. */
function release(drop) {
  shown = undefined;
  guard(() => {
    if (drop) dispatch(drop);
    else if (waiting !== undefined) keeping(unsent, () => motion.follow(() => render(waiting)));
  });
}

/**
 * Sends an event, after what another tab has saved since. Two tabs can still save at the same instant;
 * then each hears of the other's document, and the client saves the two together.
 */
function dispatch(event) {
  settle();
  deliver(event);
}

/**
 * Tells the client all it does not know yet. What another tab saved goes first, so that nothing is saved
 * over it; until the form follows, only its fields have what the visitor did.
 */
function settle() {
  const form = unsent;
  unsent = undefined;
  clearTimeout(timer);
  keeping(form, catchUp);
  if (form) deliver(eventOf(form));
}

function keeping(form, work) {
  kept = form;
  try {
    work();
  } finally {
    kept = undefined;
  }
}

/** Delivers an answer that took its time. What is being typed meanwhile waits for its own pause. */
const report = (event) => guard(() => keeping(unsent, () => deliver(event)));

function sendUnsent() {
  if (unsent) guard(settle);
}

function catchUp() {
  const change = takeChange();
  if (change) deliver({ type: "stored", document: change.document });
}

function deliver(event) {
  let reply;
  try {
    reply = send(message(event));
  } catch (error) {
    if (!(error instanceof WebAssembly.RuntimeError)) throw error;
    // A trap leaves the client unusable. The saved document is intact, so start again from it.
    console.error(error);
    open(true);
    return;
  }
  apply(reply);
}

/** Runs `work`; if even that fails, says so with the text already in the page. */
function guard(work) {
  try {
    work();
  } catch (error) {
    document.getElementById("failure").hidden = false;
    throw error;
  }
}

const eventOf = (form, submitter) => ({ type: form.dataset.event, ...Object.fromEntries(new FormData(form, submitter)) });

// A form marked `data-event="name"` sends that event with its fields.
root.addEventListener("submit", (submit) => {
  if (!submit.target.dataset.event) return;
  submit.preventDefault();
  // A choice closes its popover. The focus returns to the button that opened it, before the page changes.
  // One marked `data-stay` leaves that to a command.
  if (!("stay" in submit.target.dataset)) submit.submitter?.closest("[popover]")?.hidePopover();
  guard(() => dispatch(eventOf(submit.target, submit.submitter)));
});

/**
 * Many tiles share one menu. The button that opens it says which tile it is about: its `value` goes into the field of
 * the same `name`, and its label becomes that of the menu.
 */
function aim(button) {
  const menu = button.popoverTargetElement;
  const field = button.name && menu.querySelector(`input[name="${button.name}"]`);
  if (!field) return;
  field.value = button.value;
  menu.setAttribute("aria-labelledby", button.id);
}

root.addEventListener("click", ({ target }) => {
  const button = target.closest("button[popovertarget]");
  if (button) aim(button);
}, true);

// While the button of a popover has the focus, a key named in `aria-keyshortcuts` presses that choice.
root.addEventListener("keydown", (key) => {
  if (key.altKey || key.ctrlKey || key.metaKey || key.shiftKey) return;
  const choices = key.target.popoverTargetElement ?? key.target.closest("[popover]");
  const choice = [...choices?.querySelectorAll("[aria-keyshortcuts]") ?? []]
    .find((button) => button.getAttribute("aria-keyshortcuts").split(" ").includes(key.key));
  if (!choice) return;
  key.preventDefault();
  if (key.target.popoverTargetElement) aim(key.target);
  choice.click();
});

// A menu that the focus has left is done with. The browser closes it only for a press outside.
root.addEventListener("focusin", ({ target }) => {
  for (const menu of root.querySelectorAll(":popover-open")) {
    if (!menu.contains(target) && target.popoverTargetElement !== menu) menu.hidePopover();
  }
});

// Escape in a part of the page marked `data-escape="name"` sends that event, unless it closes a popover or a dialog, or
// ends the input of a character.
root.addEventListener("keydown", (key) => {
  if (key.key !== "Escape" || key.isComposing || document.querySelector(":popover-open, dialog[open]")) return;
  const part = key.target.closest("[data-escape]");
  if (!part) return;
  key.preventDefault();
  guard(() => dispatch({ type: part.dataset.escape }));
});

// A press on one of several choices is final and closes their menu. The arrow keys only try them out: such a click has
// no `detail`.
root.addEventListener("click", ({ target, detail }) => {
  if (detail > 0 && target.type === "radio") target.closest("[popover]")?.hidePopover();
});

// A form that is also marked `data-autosend` needs no button. It goes in a pause of typing, on leaving a
// field, before any other event, and when the page is left.
const PAUSE = 300;
root.addEventListener("input", ({ target }) => {
  if (!target.form?.matches("[data-autosend]")) return;
  unsent = target.form;
  clearTimeout(timer);
  timer = setTimeout(sendUnsent, PAUSE);
});
root.addEventListener("change", sendUnsent);
addEventListener("pagehide", sendUnsent);
document.addEventListener("visibilitychange", () => document.hidden && sendUnsent());

// A file field marked `data-event="name"` sends that event once a file is chosen. The client then asks for the file.
root.addEventListener("change", ({ target }) => {
  const file = target.type === "file" && target.files[0];
  if (file) guard(() => dispatch({ type: target.dataset.event, size: file.size }));
});

// A dialog marked `data-event="name"` sends that event once it is closed. `close` does not bubble, and it
// comes a little later: by then the dialog may be open again.
root.addEventListener("close", ({ target }) => {
  if (target.dataset.event && !target.open) guard(() => dispatch({ type: target.dataset.event }));
}, true);

// The second press of a double click falls on whatever the first one has put under the pointer. In a dialog that has just
// opened that could be anything, such as the button that removes the game.
let clickedIn = null;
root.addEventListener("click", (click) => {
  const dialog = click.target.closest("dialog");
  if (click.detail > 1 && dialog !== clickedIn) {
    click.preventDefault();
    click.stopImmediatePropagation();
  } else clickedIn = dialog;
}, true);

// A press outside a dialog closes it. Both ends of the press count: selecting text may end outside.
let pressed;
root.addEventListener("pointerdown", ({ target }) => { pressed = target; });
root.addEventListener("click", ({ target }) => {
  if (target instanceof HTMLDialogElement && target === pressed) target.close();
});

// `error` does not bubble, but it can be captured on the way down.
root.addEventListener("error", ({ target }) => {
  if (target instanceof HTMLImageElement) guard(() => dispatch({ type: "coverFailed", url: target.getAttribute("src") }));
}, true);

// Only the fragment tells a shared list from the visitor's own, so one page serves both, and going back and forward
// between them loads nothing.
const followAddress = () => guard(() => dispatch({ type: "addressChanged", fragment: location.hash }));

const loading = await loadModule().catch((error) => error);
guard(() => {
  if (loading instanceof Error) throw loading;
  module = loading;
  open(false);
  onDocumentChange(() => guard(settle));
  addEventListener("hashchange", followAddress);
});
