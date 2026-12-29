// Connects the page to the client. The rules, the state and the HTML live in client/*.blood.
import { loadModule, startClient } from "./client.js";
import { runCommand } from "./commands.js";
import { guardDialogs } from "./dialogs.js";
import { dragIn, isHeld } from "./drag.js";
import { runMenus } from "./menus.js";
import { Motion } from "./motion/motion.js";
import { Page } from "./page.js";
import { onDocumentChange, readDocument, takeChange } from "./storage.js";

const root = document.getElementById("app");
const motion = new Motion(root);
const page = new Page(root, motion);

let module;
let send;

// The form that was filled in since it was last sent, if it sends itself.
let unsent;
let timer;
// The form whose fields must not be updated now.
let kept;
// The page as it should be by now, if a tile being dragged keeps it from changing.
let waiting;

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

function render(html, isNewView) {
  waiting = undefined;
  page.render(html, { isNewView, kept });
  dragIn(root.querySelector("[data-drop]"), release);
}

/** A tile was let go; `drop` is the event if it is in another place now. */
function release(drop) {
  page.forget();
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

// Escape in a part of the page marked `data-escape="name"` sends that event, unless it closes a popover or a dialog, or
// ends the input of a character.
root.addEventListener("keydown", (key) => {
  if (key.key !== "Escape" || key.isComposing || document.querySelector(":popover-open, dialog[open]")) return;
  const part = key.target.closest("[data-escape]");
  if (!part) return;
  key.preventDefault();
  guard(() => dispatch({ type: part.dataset.escape }));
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

// The menus first: a press that is not to count must still have told its menu which tile it is about.
runMenus(root);
guardDialogs(root);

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
