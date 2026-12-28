// The saved document in localStorage, and what other tabs do to it.
const KEY = "gamelist";

// As this tab last read or wrote it.
let seen = null;

/** The document, or null when there is none or the browser does not let this site keep anything. */
export function readDocument() {
  try {
    seen = localStorage.getItem(KEY);
  } catch {
    seen = null;
  }
  return seen;
}

/** Returns false when the browser refuses; what was saved before stays. */
export function saveDocument(document) {
  try {
    localStorage.setItem(KEY, document);
  } catch {
    return false;
  }
  seen = document;
  return true;
}

/** `{ document }` if it is not what this tab last saw, otherwise undefined. */
export function takeChange() {
  const before = seen;
  const document = readDocument();
  return document === before ? undefined : { document };
}

/** Calls `check` whenever another tab may have changed the document. */
export function onDocumentChange(check) {
  addEventListener("storage", check);
  // A page kept for the Back button hears nothing while it is away.
  addEventListener("pageshow", ({ persisted }) => persisted && check());
}
