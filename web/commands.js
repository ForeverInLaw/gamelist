// Carries out what the client asks for. One function per variant of `Command` in client/command.blood.
import { askCatalog } from "./search.js";
import { saveDocument } from "./storage.js";

const commands = {
  save: ({ document }) => ({ type: saveDocument(document) ? "saved" : "saveFailed" }),
  download: ({ name, text }) => download(name, new Blob([text], { type: "application/json" })),
  readBackup: ({ id }, report) => {
    const field = document.getElementById(id);
    const [file] = field.files;
    file.text().catch(() => null).then((text) => report({ type: "backupRead", name: file.name, text }));
    // Otherwise the same file could not be chosen again.
    field.value = "";
  },
  search: ({ request, text }, report) => {
    askCatalog("search", { q: text }).then((answer) => report({ type: "searchAnswered", request, ...answer }));
  },
  fetchGames: ({ request, ids }, report) => {
    askCatalog("games", { ids }).then((answer) => report({ type: "gamesAnswered", request, ...answer }));
  },
  copyLink: ({ fragment }, report) => {
    const link = location.origin + location.pathname + fragment;
    copyText(link).then((copied) => report(copied ? { type: "linkCopied" } : { type: "linkRefused", link }));
  },
  fill: ({ id, text }) => { document.getElementById(id).value = text; },
  resetForm: ({ id }) => document.getElementById(id)?.reset(),
  showModal: ({ id }) => document.getElementById(id)?.showModal(),
  scrollToTop: () => { scrollTo({ top: 0, behavior: "instant" }); },
  focus: ({ id }) => focus(document.getElementById(id)),
};

function focus(element) {
  // What is in a closed popover cannot take the focus, but the button that opens it can.
  const popover = element?.closest("[popover]:not(:popover-open)");
  const target = popover?.checkVisibility() === false ? document.querySelector(`[popovertarget="${popover.id}"]`) : element;
  target?.focus();
  if (target?.readOnly) target.select();
  // An element that has the focus already may have moved out of sight with it.
  target?.scrollIntoView({ block: "nearest" });
}

/** Resolves to false when the browser refuses, or offers no clipboard because the page came over plain HTTP. */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function download(name, blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  // The browser needs the address until it has started the download, and does not say when that is.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Returns the event that tells the client how it went, if there is one already. A later one goes to `report`. */
export const runCommand = (command, report) => commands[command.type](command, report);
