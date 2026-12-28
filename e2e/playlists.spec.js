import { expect, test } from "@playwright/test";
import { stubSearch } from "./catalog.js";

const playlists = (page) => page.getByRole("navigation", { name: "Playlists" });
const opener = (page, name) => playlists(page).getByRole("button", { name });
const newName = (page) => playlists(page).getByRole("textbox", { name: "New playlist" });
const grid = (page, name) => page.getByRole("list", { name, exact: true });
const names = (page, name) => grid(page, name).getByRole("heading");
const card = (page, name) => page.getByRole("dialog", { name });
const choice = (page, name) => page.getByRole("group", { name: "Playlists" }).getByRole("checkbox", { name });
const sort = (page, name) => page.getByRole("group", { name: "Sort by" }).getByRole("radio", { name });

async function add(page, ...games) {
  for (const name of games) {
    await page.getByLabel("Game name").fill(name);
    await page.getByLabel("Game name").press("Enter");
  }
}

async function create(page, name) {
  await newName(page).fill(name);
  await newName(page).press("Enter");
}

test("a playlist is created, filled, renamed, deleted and brought back from the keyboard", async ({ page }) => {
  await stubSearch(page, () => [{ id: 1, name: "Overcooked", year: 2016, platforms: ["PC"], genres: [], cover: null }]);
  await page.goto("/");
  await add(page, "Hades");
  await newName(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Enter a name.")).toBeVisible();
  await expect(newName(page)).toBeFocused();

  await page.keyboard.type("Co-op");
  await page.keyboard.press("Enter");
  await expect(opener(page, "Co-op 0")).toBeFocused();
  await expect(newName(page)).toHaveValue("");
  await expect(page.getByText("This playlist is empty")).toBeVisible();

  await page.getByLabel("Search games").fill("over");
  await page.getByRole("button", { name: "Add Overcooked (2016)" }).press("Enter");
  await expect(page.getByRole("button", { name: "In playlist: Overcooked (2016)" })).toBeFocused();
  await add(page, "Portal 2");
  await expect(names(page, "Co-op")).toHaveText(["Portal 2", "Overcooked"]);

  await page.getByRole("button", { name: "Rename" }).press("Enter");
  const field = page.getByRole("textbox", { name: "Playlist name" });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Co-op");
  await page.keyboard.type(" with Bob");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Co-op with Bob" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Rename" })).toBeFocused();

  await page.getByRole("button", { name: "Delete playlist" }).press("Enter");
  await expect(names(page, "Library")).toHaveText(["Portal 2", "Overcooked", "Hades"]);
  await expect(page.getByRole("button", { name: "Undo" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(opener(page, "Co-op with Bob 2")).toBeFocused();
  await expect(names(page, "Co-op with Bob")).toHaveText(["Portal 2", "Overcooked"]);

  await page.getByRole("button", { name: "Remove Portal 2 from Co-op with Bob" }).press("Enter");
  await expect(names(page, "Co-op with Bob")).toHaveText(["Overcooked"]);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Remove Portal 2 from Co-op with Bob" })).toBeFocused();

  await page.reload();
  await expect(names(page, "Library")).toHaveText(["Portal 2", "Overcooked", "Hades"]);
  await expect(opener(page, "Co-op with Bob 2")).toBeVisible();
});

test("in its card a game is put into playlists by mouse, touch and keyboard, and into a new one", async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true });
  await page.goto("/");
  await add(page, "Hades", "Celeste");
  for (const name of ["Co-op", "Solo", "Short"]) await create(page, name);
  await opener(page, "Library").click();
  await page.getByRole("button", { name: "Open Hades" }).click();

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
  await expect(page.getByRole("button", { name: "Open Hades" })).toBeFocused();
  for (const name of ["Co-op 1", "Solo 1", "Short 0", "Weekend 1"]) await expect(opener(page, name)).toBeVisible();
  await page.getByRole("button", { name: "Open Celeste" }).click();
  await expect(choice(page, "Weekend")).not.toBeChecked();
  await page.close();
});

test("each list has a sort and an order of its own, and a drag in a playlist leaves the library alone", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 2400 });
  await page.goto("/");
  await create(page, "Co-op");
  await add(page, "One", "Two", "Three");
  await sort(page, "Manual").check();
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

  await opener(page, "Library").click();
  await expect(sort(page, "Recently added")).toBeChecked();
  await expect(names(page, "Library")).toHaveText(["Three", "Two", "One"]);
  await sort(page, "Title").check();
  await opener(page, "Co-op 3").click();
  await expect(sort(page, "Manual")).toBeChecked();
  await expect(names(page, "Co-op")).toHaveText(["Two", "One", "Three"]);
  await page.reload();
  await expect(sort(page, "Title")).toBeChecked();
  await opener(page, "Co-op 3").click();
  await expect(names(page, "Co-op")).toHaveText(["Two", "One", "Three"]);
});

test("another tab's change to playlists leaves a half-typed name alone, and a deletion there opens the library here", async ({ context }) => {
  const [one, two] = [await context.newPage(), await context.newPage()];
  await one.goto("/");
  await create(one, "Co-op");
  await add(one, "Hades");
  await two.goto("/");
  await opener(two, "Co-op 1").click();
  await two.getByRole("button", { name: "Rename" }).click();
  const field = two.getByRole("textbox", { name: "Playlist name" });
  await field.fill("Friends");
  await add(one, "Celeste");
  await expect(names(two, "Co-op")).toHaveText(["Celeste", "Hades"]);
  await expect(field).toHaveValue("Friends");
  await field.press("Enter");
  await expect(opener(one, "Friends 2")).toBeVisible();

  await one.getByRole("button", { name: "Delete playlist" }).click();
  await expect(two.getByRole("status")).toHaveText("Friends was deleted in another tab");
  await expect(names(two, "Library")).toHaveText(["Celeste", "Hades"]);
  await one.getByRole("button", { name: "Undo" }).click();
  await expect(opener(two, "Friends 2")).toBeVisible();
});
