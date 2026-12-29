import { expect, test } from "@playwright/test";
import { atRest, wallAtTop } from "./at-rest.js";
import { addByHand } from "./by-hand.js";
import { stubSearch } from "./catalog.js";
import { choose, createPlaylist, lists, listNamed, newName, openList, openLists, sortBy, sortedBy } from "./lists.js";

const grid = (page, name) => page.getByRole("list", { name, exact: true });
const names = (page, name) => grid(page, name).getByRole("heading");
const card = (page, name) => page.getByRole("dialog", { name });
const choice = (page, name) => page.getByRole("group", { name: "Playlists" }).getByRole("checkbox", { name });

test("a playlist is created, filled, renamed, deleted and brought back from the keyboard", async ({ page }) => {
  await stubSearch(page, () => [{ id: 1, name: "Overcooked", year: 2016, platforms: ["PC"], genres: [], cover: null }]);
  await page.goto("/");
  await addByHand(page, "Hades");
  await listNamed(page, "Library").press("Enter");
  await newName(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Enter a name.")).toBeVisible();
  await expect(newName(page)).toBeFocused();

  await page.keyboard.type("Co-op");
  await page.keyboard.press("Enter");
  await expect(listNamed(page, "Co-op")).toBeFocused();
  await expect(lists(page)).toBeHidden();
  await openLists(page);
  await expect(newName(page)).toHaveValue("");
  // The focus takes the menu away with it, so that it never lies over what has the focus.
  await page.getByRole("button", { name: "More for Co-op" }).focus();
  await expect(lists(page)).toBeHidden();
  await expect(page.getByText("This playlist is empty")).toBeVisible();

  await page.getByLabel("Search games").fill("over");
  await page.getByRole("button", { name: "Add Overcooked (2016)" }).press("Enter");
  await expect(page.getByRole("button", { name: "In playlist: Overcooked (2016)" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Search games")).toBeFocused();
  await addByHand(page, "Portal 2");
  await expect(names(page, "Co-op")).toHaveText(["Portal 2", "Overcooked"]);

  await choose(page, "Rename");
  const field = page.getByRole("textbox", { name: "Playlist name" });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Co-op");
  await page.keyboard.type(" with Bob");
  await page.keyboard.press("Enter");
  await expect(listNamed(page, "Co-op with Bob")).toBeFocused();

  await choose(page, "Delete playlist");
  await expect(names(page, "Library")).toHaveText(["Portal 2", "Overcooked", "Hades"]);
  await expect(page.getByRole("button", { name: "Undo" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(listNamed(page, "Co-op with Bob")).toBeFocused();
  await expect(names(page, "Co-op with Bob")).toHaveText(["Portal 2", "Overcooked"]);

  await page.getByRole("button", { name: "Remove Portal 2 from Co-op with Bob" }).press("Enter");
  await expect(names(page, "Co-op with Bob")).toHaveText(["Overcooked"]);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Remove Portal 2 from Co-op with Bob" })).toBeFocused();

  await page.reload();
  await expect(names(page, "Library")).toHaveText(["Portal 2", "Overcooked", "Hades"]);
  await expect((await openLists(page)).getByRole("button", { name: "Co-op with Bob 2" })).toBeVisible();
});

test("in its card a game is put into playlists by mouse, touch and keyboard, and into a new one", async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true });
  await page.goto("/");
  await addByHand(page, "Hades", "Celeste");
  for (const name of ["Co-op", "Solo", "Short"]) await createPlaylist(page, name);
  await openList(page, "Library");
  await page.getByRole("button", { name: "Open Hades" }).click();
  await card(page, "Hades").getByRole("button", { name: "Add to a playlist" }).click();

  await choice(page, "Co-op").click();
  await choice(page, "Solo").tap();
  await choice(page, "Short").press("Space");
  for (const name of ["Co-op", "Solo", "Short"]) await expect(choice(page, name)).toBeChecked();
  await expect(choice(page, "Short")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(choice(page, "Short")).not.toBeChecked();

  await page.keyboard.press("Tab");
  await page.keyboard.type("solo");
  await page.keyboard.press("Enter");
  const field = card(page, "Hades").getByRole("textbox", { name: "New playlist" });
  await expect(card(page, "Hades").getByText("You already have a playlist with this name.")).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("solo");
  await field.fill("Weekend");
  await page.keyboard.press("Enter");
  await expect(choice(page, "Weekend")).toBeChecked();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");

  await page.keyboard.press("Escape");
  await expect(card(page, "Hades").getByRole("button", { name: "In Co-op, Solo, Weekend" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Open Hades" })).toBeFocused();
  await openLists(page);
  for (const name of ["Co-op 1", "Solo 1", "Short 0", "Weekend 1"]) await expect(lists(page).getByRole("button", { name })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open Celeste" }).click();
  await card(page, "Celeste").getByRole("button", { name: "Add to a playlist" }).click();
  await expect(choice(page, "Weekend")).not.toBeChecked();
  await page.close();
});

test("each list has a sort and an order of its own, and a drag in a playlist leaves the library alone", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 2400 });
  await page.goto("/");
  await createPlaylist(page, "Co-op");
  await addByHand(page, "One", "Two", "Three");
  await sortBy(page, "Manual");
  await wallAtTop(page);
  await atRest(page);
  const at = async (name, x) => {
    const box = await grid(page, "Co-op").getByRole("listitem").filter({ hasText: name }).boundingBox();
    return [box.x + box.width * x, box.y + box.height * 0.3];
  };
  await page.mouse.move(...await at("Three", 0.5));
  await page.mouse.down();
  await page.mouse.move(...await at("One", 0.7), { steps: 15 });
  // Sortable looks where the pointer is every 50 ms.
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect(names(page, "Co-op")).toHaveText(["Two", "One", "Three"]);

  await openList(page, "Library");
  await expect(sortedBy(page, "Recently added")).toBeVisible();
  await expect(names(page, "Library")).toHaveText(["Three", "Two", "One"]);
  await sortBy(page, "Title");
  await openList(page, "Co-op 3");
  await expect(sortedBy(page, "Manual")).toBeVisible();
  await expect(names(page, "Co-op")).toHaveText(["Two", "One", "Three"]);
  await page.reload();
  await expect(sortedBy(page, "Title")).toBeVisible();
  await openList(page, "Co-op 3");
  await expect(names(page, "Co-op")).toHaveText(["Two", "One", "Three"]);
});

test("another tab's change to playlists leaves a half-typed name alone, and a deletion there opens the library here", async ({ context }) => {
  const [one, two] = [await context.newPage(), await context.newPage()];
  await one.goto("/");
  await createPlaylist(one, "Co-op");
  await addByHand(one, "Hades");
  await two.goto("/");
  await openList(two, "Co-op 1");
  await choose(two, "Rename");
  const field = two.getByRole("textbox", { name: "Playlist name" });
  await field.fill("Friends");
  await addByHand(one, "Celeste");
  await expect(names(two, "Co-op")).toHaveText(["Celeste", "Hades"]);
  await expect(field).toHaveValue("Friends");
  await field.press("Enter");
  await expect(listNamed(one, "Friends")).toBeVisible();

  await choose(one, "Delete playlist");
  await expect(two.getByRole("status")).toHaveText("Friends was deleted in another tab");
  await expect(names(two, "Library")).toHaveText(["Celeste", "Hades"]);
  await one.getByRole("button", { name: "Undo" }).click();
  await expect((await openLists(two)).getByRole("button", { name: "Friends 2" })).toBeVisible();
});
