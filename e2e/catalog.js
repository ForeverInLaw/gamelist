/** Answers searches in place of the server: `answer(text)` returns the games, or a promise of them. */
export const stubSearch = (page, answer) =>
  page.route("**/api/search?*", async (route) => {
    const text = new URL(route.request().url()).searchParams.get("q");
    await route.fulfill({ json: await answer(text) });
  });

/** Answers questions for games by their ids in place of the server. Returns the lists of ids asked for so far. */
export async function stubGames(page, games) {
  const asked = [];
  await page.route("**/api/games?*", async (route) => {
    const ids = new URL(route.request().url()).searchParams.get("ids");
    asked.push(ids);
    await route.fulfill({ json: games.filter((game) => ids.split(",").includes(String(game.id))) });
  });
  return asked;
}
