/** Lets `hold` keep the news of other tabs from the pages of this context, as in a busy tab. Call it before they open. */
// Before the page's own listener: the window calls them in order.
export const holdable = (context) =>
  context.addInitScript(() => addEventListener("storage", (event) => window.busy && event.stopImmediatePropagation()));

export const hold = (page) => page.evaluate(() => { window.busy = true; });
export const letGo = (page) => page.evaluate(() => { window.busy = false; });
