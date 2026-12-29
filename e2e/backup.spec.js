import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { addByHand } from "./by-hand.js";
import { choose as act } from "./lists.js";

const names = (page) => page.getByRole("list", { name: "Library" }).getByRole("heading");
const button = (page, name) => page.getByRole("button", { name, exact: true });
const saved = (page) => page.evaluate(() => localStorage.getItem("gamelist"));
const load = (page, file) => page.getByLabel("Load backup").setInputFiles(file);
const downloadBy = async (page, press) => {
  const [file] = await Promise.all([page.waitForEvent("download"), press()]);
  return file;
};

test("a list is downloaded, loaded in another browser, and merged, replaced and undone", async ({ page, browser }) => {
  await page.goto("/");
  for (const name of ["Hades é", "Celeste"]) await addByHand(page, name);
  await page.keyboard.press("Escape");
  await button(page, "Open Celeste").click();
  await page.getByLabel("Note").fill("from Ann");
  await button(page, "Close").click();
  const file = await downloadBy(page, () => act(page, "Download backup"));
  expect(file.suggestedFilename()).toBe("gamelist.json");

  const context = await browser.newContext();
  const [one, two] = [await context.newPage(), await context.newPage()];
  await Promise.all([one.goto("/"), two.goto("/")]);
  await test.step("an empty browser takes the file as it is", async () => {
    await load(one, await file.path());
    await expect(one.getByText("2 games and 0 playlists")).toBeVisible();
    await expect(button(one, "Load")).toBeFocused();
    await one.keyboard.press("Enter");
    await expect(names(one)).toHaveText(["Celeste", "Hades é"]);
    await expect(names(two)).toHaveText(["Celeste", "Hades é"]);
    expect(JSON.parse(await saved(one)).entries).toEqual(JSON.parse(await saved(page)).entries);
  });

  await test.step("the same file can be chosen again and brings back only what is missing", async () => {
    await button(one, "Remove Hades é").click();
    await addByHand(one, "Fez");
    await load(one, await file.path());
    await button(one, "Merge with your list").click();
    await expect(names(one)).toHaveText(["Fez", "Celeste", "Hades é"]);
  });

  await test.step("undo of a replacement returns the list in both tabs and after a reload", async () => {
    const before = ["Fez", "Celeste", "Hades é"];
    await load(one, await file.path());
    await button(one, "Replace your list").click();
    await expect(names(two)).toHaveText(["Celeste", "Hades é"]);
    await expect(button(one, "Undo")).toBeFocused();
    await one.keyboard.press("Enter");
    await expect(names(one)).toHaveText(before);
    await expect(names(two)).toHaveText(before);
    await one.reload();
    await expect(names(one)).toHaveText(before);
  });

  await test.step("a file that is not a backup changes nothing", async () => {
    const before = await saved(one);
    await load(one, { name: "photo.json", mimeType: "application/json", buffer: Buffer.from([0xff, 0xd8, 0, 0x7b]) });
    await expect(one.getByRole("alert")).toContainText("not a gamelist backup");
    // Deeper than the client can follow.
    await load(one, { name: "deep.json", mimeType: "application/json", buffer: Buffer.from(`{"schema":8,"entries":[],"x":${"[".repeat(1e6)}`) });
    await expect(one.getByRole("alert")).toContainText("not a gamelist backup");
    await load(one, { name: "large.json", mimeType: "application/json", buffer: Buffer.alloc(16_000_001) });
    await expect(one.getByRole("alert")).toContainText("too large");
    expect(await saved(one)).toBe(before);
  });
  await context.close();
});

test("damaged data gives way to an empty list, is downloaded first, and can be put back", async ({ page }) => {
  const damaged = `{"schema":8,"entries":[{"id":"a1"`;
  await page.goto("/");
  await page.evaluate((text) => localStorage.setItem("gamelist", text), damaged);
  await page.reload();
  const file = await downloadBy(page, () => button(page, "Start with an empty list").click());
  expect(await readFile(await file.path(), "utf8")).toBe(damaged);
  await expect(page.getByText("What will you play next?")).toBeVisible();
  await button(page, "Undo").click();
  await expect(page.getByRole("alert")).toContainText("could not be read");
  expect(await saved(page)).toBe(damaged);
});
