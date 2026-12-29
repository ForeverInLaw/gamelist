// The menus of the list on the page.
import { atRest } from "./at-rest.js";

/** Playwright scrolls the page when it has to wait for a button that moves, and the open menu goes along from under the mouse. */
async function open(page, button) {
  await button.click();
  await atRest(page);
}

const title = (page) => page.getByRole("heading", { level: 2 }).getByRole("button");
export const lists = (page) => page.getByRole("navigation", { name: "Playlists" });
export const listNamed = (page, name) => page.getByRole("heading", { level: 2 }).getByRole("button", { name, exact: true });
export const sortedBy = (page, name) => page.getByRole("button", { name: `Sort by: ${name}` });

/** Opens the choice of lists and leaves it open. Each button there has the number of games in its name. */
export async function openLists(page) {
  // One that is on its way out is still visible.
  if (await page.locator("#lists:popover-open").count() === 0) await open(page, title(page));
  return lists(page);
}

export async function openList(page, name) {
  await (await openLists(page)).getByRole("button", { name }).click();
}

export const newName = (page) => lists(page).getByRole("textbox", { name: "New playlist" });

export async function createPlaylist(page, name) {
  await openLists(page);
  await newName(page).fill(name);
  await newName(page).press("Enter");
}

/** Something from the menu with all that can be done to the open list. */
export async function choose(page, name) {
  await open(page, page.getByRole("button", { name: /^More for/ }));
  await page.getByRole("group", { name: /^More for/ }).getByRole("button", { name, exact: true }).click();
}

export async function sortBy(page, name) {
  await open(page, page.getByRole("button", { name: /^Sort by/ }));
  await page.getByRole("group", { name: "Sort by" }).getByRole("radio", { name }).click();
}
