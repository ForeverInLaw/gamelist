/** Answers searches in place of the server: `answer(text)` returns the games, or a promise of them. */
export const stubSearch = (page, answer) =>
  page.route("**/api/search?*", async (route) => {
    const text = new URL(route.request().url()).searchParams.get("q");
    await route.fulfill({ json: await answer(text) });
  });
