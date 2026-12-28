import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const field = (page) => page.getByLabel("Game name");
const names = (page) => page.getByRole("list", { name: "Library" }).getByRole("heading");
const add = async (page, name) => {
  await field(page).fill(name);
  await field(page).press("Enter");
};
const saved = (page) => page.evaluate(() => localStorage.getItem("gamelist"));

test("two tabs show each other's changes and keep both sides of simultaneous ones", async ({ context }) => {
  // Lets the test hold back the news, as in a busy tab. Before the page's own listener: the window calls them in order.
  await context.addInitScript(() => addEventListener("storage", (event) => window.busy && event.stopImmediatePropagation()));
  const [one, two] = [await context.newPage(), await context.newPage()];
  await Promise.all([one.goto("/"), two.goto("/")]);

  await test.step("a game added in one tab appears in the other, around what is being typed there", async () => {
    await field(two).fill("Half-typed");
    await add(one, "Hades");
    await expect(names(two)).toHaveText(["Hades"]);
    await expect(field(two)).toHaveValue("Half-typed");
  });

  await test.step("a tab that has not heard of the other's save yet does not lose it", async () => {
    await two.evaluate(() => { window.busy = true; });
    await add(one, "Celeste");
    await one.getByRole("button", { name: "Remove Hades" }).click();
    await expect(names(two)).toHaveText(["Hades"]);
    await add(two, "Portal 2");
    await expect(names(two)).toHaveText(["Portal 2", "Celeste"]);
    await expect(names(one)).toHaveText(["Portal 2", "Celeste"]);
    await two.evaluate(() => { window.busy = false; });
  });

  await test.step("saves at the same instant end with every game in both tabs", async () => {
    const rounds = 15;
    const start = await one.evaluate(() => Date.now() + 300);
    const addAll = (page, prefix) => page.evaluate(async ({ prefix, rounds, start }) => {
      const input = document.getElementById("game-name");
      for (let round = 0; round < rounds; round++) {
        await new Promise((resolve) => setTimeout(resolve, start + round * 40 - Date.now() - 4));
        while (Date.now() < start + round * 40);
        input.value = `${prefix}${round}`;
        input.form.requestSubmit();
      }
    }, { prefix, rounds, start });
    await Promise.all([addAll(one, "one-"), addAll(two, "two-")]);

    const all = ["Celeste", "Portal 2"];
    for (let round = 0; round < rounds; round++) all.push(`one-${round}`, `two-${round}`);
    all.sort();
    const shown = async (page) => (await names(page).allTextContents()).sort();
    await expect.poll(() => shown(one)).toEqual(all);
    await expect.poll(() => shown(two)).toEqual(all);
    await one.reload();
    await expect.poll(() => shown(one)).toEqual(all);
  });
});

test("a save the browser refuses is announced, and the game is saved once there is space", async ({ page }) => {
  const warning = page.getByRole("alert").filter({ hasText: "refused to save" });
  await page.goto("/");
  await add(page, "Hades");
  await page.evaluate(() => {
    for (let size = 1 << 20; size >= 1; size = Math.floor(size / 2)) {
      for (let n = 0; ; n++) {
        try { localStorage.setItem(`filler-${size}-${n}`, "x".repeat(size)); } catch { break; }
      }
    }
  });
  const before = await saved(page);

  await add(page, "Celeste");
  await expect(warning).toBeInViewport();
  await expect(names(page)).toHaveText(["Celeste", "Hades"]);
  expect(await saved(page)).toBe(before);

  await page.getByRole("button", { name: "Try again" }).click();
  await expect(warning).toBeVisible();

  await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("filler")).forEach((key) => localStorage.removeItem(key)));
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(warning).toHaveCount(0);
  await expect(page.locator("main")).toBeFocused();
  await page.reload();
  await expect(names(page)).toHaveText(["Celeste", "Hades"]);
});

test("a saved list that cannot be read stays as it is and can be downloaded", async ({ page }) => {
  const damaged = `{"schema":4,"entries":[{"id":"a1","game":{"name":"Hades é"`;
  await page.goto("/");
  await page.evaluate((text) => localStorage.setItem("gamelist", text), damaged);
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("could not be read");

  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download the saved data" }).click()]);
  expect(await readFile(await file.path(), "utf8")).toBe(damaged);
  expect(await saved(page)).toBe(damaged);
});
