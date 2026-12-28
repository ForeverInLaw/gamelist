// Carries out what the client asks for. One function per variant of `Command` in client/command.blood.
const DOCUMENT_KEY = "gamelist";

export const readDocument = () => localStorage.getItem(DOCUMENT_KEY);

const commands = {
  save: ({ document }) => localStorage.setItem(DOCUMENT_KEY, document),
  resetForm: ({ id }) => document.getElementById(id).reset(),
  focus: ({ id }) => document.getElementById(id)?.focus(),
};

export const runCommand = (command) => commands[command.type](command);
