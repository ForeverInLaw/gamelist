import { expect, test } from "@playwright/test";
import { addByHand } from "./by-hand.js";
import { stubSearch } from "./catalog.js";

const game = (id, name) => ({ id, name, year: 2020, platforms: ["PC"], genres: [], cover: null });
const search = (page) => page.getByLabel("Search games");
const found = (page) => page.getByRole("list", { name: "Search results" }).getByRole("heading");
/** The line above the results, which screen readers read out. */
const says = (page, text) => page.getByRole("search").getByText(text).first();
const library = (page) => page.getByRole("list", { name: "Library" }).getByRole("heading");

test("the search waits for a pause in typing, and a late answer never replaces a newer one", async ({ page }) => {
  const asked = [];
  let releaseFirst;
  const firstMayGo = new Promise((resolve) => { releaseFirst = resolve; });
  await stubSearch(page, async (text) => {
    asked.push(text);
    if (text === "ведь") await firstMayGo;
    return [game(asked.length, `Found by ${text}`)];
  });
  await page.goto("/");

  await search(page).pressSequentially("ведь", { delay: 40 });
  await expect.poll(() => asked).toEqual(["ведь"]);
  await search(page).pressSequentially("мак", { delay: 40 });
  await expect(found(page)).toHaveText(["Found by ведьмак"]);

  const late = page.waitForResponse((response) => response.url().endsWith(new URLSearchParams({ q: "ведь" })));
  releaseFirst();
  await (await late).finished();
  // One more round trip through the page, so that the late answer has been dealt with.
  await page.getByRole("button", { name: "Add Found by ведьмак (2020)" }).click();
  await expect(page.getByRole("button", { name: "In library: Found by ведьмак (2020)" })).toBeVisible();
  expect(asked).toEqual(["ведь", "ведьмак"]);
  await expect(search(page)).toHaveValue("ведьмак");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(search(page)).toHaveValue("");
  await expect(library(page)).toHaveText(["Found by ведьмак"]);
});

test("a game that is not found is typed in by hand", async ({ page }) => {
  await stubSearch(page, () => []);
  await page.goto("/");
  await search(page).fill("My own game");
  await expect(says(page, "No games found")).toBeVisible();
  await page.getByRole("button", { name: "Add it by hand" }).click();
  await expect(page.getByLabel("Game name")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(library(page)).toHaveText(["My own game"]);
});

// The site under test has no keys, so this answer comes from the real server.
test("without the catalog the search says so and the library goes on working", async ({ page }) => {
  await page.goto("/");
  await search(page).fill("hades");
  await expect(says(page, "Search is unavailable right now")).toBeVisible();
  await page.keyboard.press("Escape");

  await addByHand(page, "Hades");
  await expect(library(page)).toHaveText(["Hades"]);
  await page.reload();
  await expect(library(page)).toHaveText(["Hades"]);

  await stubSearch(page, () => [game(1, "Hades")]);
  await search(page).fill("hades");
  await expect(found(page)).toHaveText(["Hades"]);
});

test("a server that cannot be reached is told apart from an empty answer, and trying again helps", async ({ page }) => {
  await page.route("**/api/search?*", (route) => route.abort());
  await page.goto("/");
  await search(page).fill("hades");
  await expect(says(page, "Search is unavailable right now")).toBeVisible();
  await page.unroute("**/api/search?*");
  await stubSearch(page, () => [game(1, "Hades")]);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(found(page)).toHaveText(["Hades"]);
  await expect(search(page)).toBeFocused();
});
