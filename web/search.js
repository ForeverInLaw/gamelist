// Asks the server for games. What the answer means is decided in client/search.blood.
const LONGEST_WAIT = 10_000;

/** Resolves to `{ status, body }`; the status is 0 when no answer came. */
export async function askCatalog(text) {
  try {
    const response = await fetch(`/api/search?${new URLSearchParams({ q: text })}`, { signal: AbortSignal.timeout(LONGEST_WAIT) });
    return { status: response.status, body: await response.text() };
  } catch {
    return { status: 0, body: "" };
  }
}
