// Connects the page to the client. The rules, the state and the HTML live in client/*.blood.
import { Idiomorph } from "./vendor/idiomorph-0.8.0/idiomorph.esm.js";
import { loadModule, startClient } from "./client.js";
import { runCommand } from "./commands.js";
import { onDocumentChange, readDocument, takeChange } from "./storage.js";

const root = document.getElementById("app");

let module;
let send;

const message = (event) => ({ event, context: { newId: crypto.randomUUID(), now: Date.now() } });

/** Starts a client from the saved document. */
function open(afterCrash) {
  send = startClient(module);
  apply(send(message({ type: "opened", stored: readDocument(), after_crash: afterCrash })));
}

function apply({ html, commands }) {
  // Elements keep their identity by `id`.
  Idiomorph.morph(root, html, {
    morphStyle: "innerHTML",
    callbacks: {
      // A field without a `value` in the HTML belongs to the visitor, so an update leaves its text alone.
      beforeAttributeUpdated: (name, _element, change) => !(name === "value" && change === "remove"),
      // Most of the page stays the same. Skipping those parts whole keeps a large library quick.
      beforeNodeMorphed: (element, next) => !element.isEqualNode(next),
    },
  });
  commands.map((command) => runCommand(command, report)).filter(Boolean).forEach(deliver);
}

/**
 * Sends an event, after what another tab has saved since. Two tabs can still save at the same instant;
 * then each hears of the other's document, and the client saves the two together.
 */
function dispatch(event) {
  catchUp();
  deliver(event);
}

/** Sends an event that did not start on the page. */
const report = (event) => guard(() => dispatch(event));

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

const TYPING_PAUSE = 250;
let typing;
const isLive = (form) => form?.hasAttribute("data-live");

const sendForm = (form, button) =>
  dispatch({ type: form.dataset.event, ...Object.fromEntries(new FormData(form, button)) });

// A form marked `data-event="name"` sends that event with its fields.
root.addEventListener("submit", (submit) => {
  if (!submit.target.dataset.event) return;
  submit.preventDefault();
  if (isLive(submit.target)) clearTimeout(typing);
  // A choice closes its popover. The focus returns to the button that opened it, before the page changes.
  submit.submitter?.closest("[popover]")?.hidePopover();
  guard(() => sendForm(submit.target, submit.submitter));
});

// One marked `data-live` also sends it after a pause in typing.
root.addEventListener("input", ({ target: { form } }) => {
  if (!isLive(form)) return;
  clearTimeout(typing);
  typing = setTimeout(() => guard(() => sendForm(form)), TYPING_PAUSE);
});

// `error` does not bubble, but it can be captured on the way down.
root.addEventListener("error", ({ target }) => {
  if (target instanceof HTMLImageElement) guard(() => dispatch({ type: "coverFailed", url: target.getAttribute("src") }));
}, true);

const loading = await loadModule().catch((error) => error);
guard(() => {
  if (loading instanceof Error) throw loading;
  module = loading;
  open(false);
  onDocumentChange(() => guard(catchUp));
});
