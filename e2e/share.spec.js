import { expect, test } from "@playwright/test";
import { addByHand } from "./by-hand.js";
import { stubGames, stubSearch } from "./catalog.js";
import { choose } from "./lists.js";

const hades = { id: 113112, name: "Hades", year: 2020, platforms: ["PC"], genres: ["Indie"], cover: null };
const doom = { id: 7351, name: "Doom", year: 2016, platforms: ["PC"], genres: ["Shooter"], cover: null };
const library = (page) => page.getByRole("list", { name: "Library" }).getByRole("heading");
const shared = (page) => page.getByRole("list", { name: "Shared games" });
const status = (page) => page.getByRole("status");

/** A library with a rated game from the catalog and one typed in by hand, that has a note. */
async function fill(page) {
  await stubSearch(page, () => [hades, doom]);
  await page.goto("/");
  await page.getByLabel("Search games").fill("a game");
  for (const name of ["Add Doom (2016)", "Add Hades (2020)"]) await page.getByRole("button", { name }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await addByHand(page, "My own game");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open Hades" }).click();
  await page.getByRole("radio", { name: "9" }).check();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Open My own game" }).click();
  await page.getByLabel("Note").fill("Only for me");
  await page.getByRole("button", { name: "Close" }).click();
}

test("a copied link opens the list in another browser, where its games can be taken over", async ({ browser, browserName }) => {
  // Only Chromium can give a test leave to read the clipboard.
  const isReal = browserName === "chromium";
  const mine = await browser.newContext(isReal ? { permissions: ["clipboard-read", "clipboard-write"] } : {});
  if (!isReal) await mine.addInitScript(keepCopies);
  const page = await mine.newPage();
  await fill(page);
  await choose(page, "Copy link to library");
  await expect(status(page)).toHaveText("Link copied. Your notes are not in it.");
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const theirs = await browser.newContext();
  const friend = await theirs.newPage();
  const sent = [];
  friend.on("request", (request) => sent.push(`${request.url()} ${JSON.stringify(request.headers())} ${request.postData() ?? ""}`));
  const asked = await stubGames(friend, [doom, hades]);
  await friend.goto("/");
  await addByHand(friend, "Celeste");
  await friend.goto(link);

  // The list came with the address and went no further: the server was asked for the ids and for nothing else.
  await expect(shared(friend).getByRole("heading")).toHaveText(["My own game", "Hades", "Doom"]);
  await expect(shared(friend).getByRole("listitem").filter({ hasText: "Hades" })).toContainText("Want to play · 9/10");
  await expect(friend.getByText("Only for me")).toHaveCount(0);
  expect(asked).toEqual(["113112,7351"]);
  expect(sent.filter((request) => request.includes("list=") || request.includes(link.split("#list=")[1]))).toEqual([]);

  await friend.reload();
  await expect(shared(friend).getByRole("heading")).toHaveText(["My own game", "Hades", "Doom"]);
  await friend.getByRole("button", { name: "Add Doom (2016)" }).press("Enter");
  await expect(friend.getByRole("button", { name: "In library: Doom (2016)" })).toBeFocused();
  await friend.getByRole("button", { name: "Add 2 missing games" }).press("Enter");
  await expect(friend.getByRole("button", { name: "Undo" })).toBeFocused();
  await friend.keyboard.press("Enter");
  await expect(friend.getByRole("button", { name: "Add 2 missing games" })).toBeFocused();

  await friend.getByRole("link", { name: "Go to your library" }).click();
  await expect(library(friend)).toHaveText(["Doom", "Celeste"]);
  await friend.goBack();
  await expect(shared(friend).getByRole("heading")).toHaveCount(3);
  await friend.goForward();
  await expect(library(friend)).toHaveText(["Doom", "Celeste"]);
  await friend.reload();
  await expect(library(friend)).toHaveText(["Doom", "Celeste"]);
  await Promise.all([mine.close(), theirs.close()]);
});

test("without the clipboard the link is there, selected, to copy by hand", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await page.goto("/");
  await addByHand(page, "Hades");
  await choose(page, "Copy link to library");
  const field = page.getByRole("textbox", { name: "Link", exact: true });
  await expect(field).toBeFocused();
  const link = await field.inputValue();
  expect(await page.evaluate(() => getSelection().toString())).toBe(link);
  await page.goto(link);
  await expect(shared(page).getByRole("heading")).toHaveText(["Hades"]);
});

/** A clipboard that only this page has. */
function keepCopies() {
  let copy = "";
  navigator.clipboard.writeText = async (text) => { copy = text; };
  navigator.clipboard.readText = async () => copy;
}
