// Carries out what the client asks for. One function per variant of `Command` in client/command.blood.
import { saveDocument } from "./storage.js";

const commands = {
  save: ({ document }) => ({ type: saveDocument(document) ? "saved" : "saveFailed" }),
  download: ({ name, text }) => download(name, new Blob([text], { type: "application/json" })),
  resetForm: ({ id }) => document.getElementById(id)?.reset(),
  showModal: ({ id }) => document.getElementById(id)?.showModal(),
  focus: ({ id }) => {
    const element = document.getElementById(id);
    element?.focus();
    // An element that has the focus already may have moved out of sight with it.
    element?.scrollIntoView({ block: "nearest" });
  },
};

function download(name, blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  // The browser needs the address until it has started the download, and does not say when that is.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Returns the event that tells the client how it went, if the command has one. */
export const runCommand = (command) => commands[command.type](command);
