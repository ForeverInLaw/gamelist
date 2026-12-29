// Asks the server for games. What the answer means is decided in client/search.blood and client/shared.blood.
const LONGEST_WAIT = 10_000;

/** `question` is "search" or "games". Resolves to `{ status, body }`; the status is 0 when no answer came. */
export async function askCatalog(question, parameters) {
  try {
    const response = await fetch(`/api/${question}?${new URLSearchParams(parameters)}`, { signal: AbortSignal.timeout(LONGEST_WAIT) });
    return { status: response.status, body: await response.text() };
  } catch {
    return { status: 0, body: "" };
  }
}
