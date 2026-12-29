import { choose } from "./lists.js";

/** The field for the name of a game typed in by hand. The form around it is closed until it is asked for. */
export async function nameField(page) {
  const field = page.getByLabel("Game name");
  if (!await field.isVisible()) await choose(page, "Add by hand");
  return field;
}

export async function addByHand(page, ...names) {
  const field = await nameField(page);
  for (const name of names) {
    await field.fill(name);
    await field.press("Enter");
  }
}
