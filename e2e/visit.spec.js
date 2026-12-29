import { expect, test } from "@playwright/test";
import { addByHand, nameField } from "./by-hand.js";
import { stubGames, stubSearch } from "./catalog.js";
import { phone } from "./phone.js";

const MARKUP = `<img src=x onerror="alert(1)"> & "quotes"`;

test("a visitor finds games, adds them, reloads, and survives a crash of the client", async ({ page }) => {
  const problems = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("dialog", (dialog) => problems.push(`dialog: ${dialog.message()}`));
  page.on("console", (line) => line.type() === "error" && problems.push(line.text()));
  await page.addInitScript(makeCrashable);

  const field = page.getByLabel("Game name");
  const library = page.getByRole("list", { name: "Library" });
  const names = library.getByRole("heading");
  const add = async (name) => {
    await nameField(page);
    await field.pressSequentially(name);
    await field.press("Enter");
  };

  await stubSearch(page, () => [
    { id: 1, name: "Hades", year: 2020, platforms: ["PC", "Switch"], genres: ["Indie"], cover: null },
    { id: 2, name: "Celeste", year: 2018, platforms: ["PC"], genres: ["Platform"], cover: null },
  ]);
  await stubGames(page, []);
  await page.goto("/");

  await test.step("games are found and added from the keyboard", async () => {
    await page.getByLabel("Search games").pressSequentially("es");
    await expect(page.getByText("2 games found")).toBeVisible();
    await expect(page.getByRole("list", { name: "Search results" }).getByRole("listitem").first()).toContainText("2020 PC, Switch");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "In library: Hades (2020)" })).toBeFocused();
  });

  await test.step("a new tile leaves the other elements and the focus alone", async () => {
    const input = await page.getByRole("button", { name: "Add Celeste (2018)" }).elementHandle();
    const first = await page.locator("#library > li").first().elementHandle();

    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "In library: Celeste (2018)" })).toBeFocused();
    expect(await input.evaluate((node) => node.isConnected && node === document.activeElement)).toBe(true);
    expect(await first.evaluate((node) => node === document.querySelector("#library").lastElementChild)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(names).toHaveText(["Celeste", "Hades"]);
  });

  await test.step("a name with markup is text", async () => {
    await add(MARKUP);
    await expect(names.first()).toHaveText(MARKUP);
    await expect(page.locator("#library img")).toHaveCount(0);
  });

  await test.step("the games are there after a reload", async () => {
    await page.reload();
    await expect(names).toHaveText([MARKUP, "Celeste", "Hades"]);
  });

  await test.step("a removed game comes back to its place, all from the keyboard", async () => {
    await page.getByRole("button", { name: "Remove Celeste" }).press("Enter");
    await expect(names).toHaveText([MARKUP, "Hades"]);
    await expect(page.getByRole("status")).toHaveText("Removed Celeste");
    await expect(page.getByRole("button", { name: "Undo" })).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(names).toHaveText([MARKUP, "Celeste", "Hades"]);
    await expect(page.getByRole("button", { name: "Remove Celeste" })).toBeFocused();
  });

  expect(problems).toEqual([]);

  await test.step("an inline script is refused by the policy", async () => {
    await page.evaluate(() => {
      const script = document.createElement("script");
      script.textContent = "window.inlineRan = true";
      document.body.append(script);
    });
    expect(await page.evaluate(() => window.inlineRan)).toBeUndefined();
  });

  await test.step("after a trap the page goes on from the saved games", async () => {
    await nameField(page);
    await page.evaluate(() => { window.crashNext = true; });
    await add("Lost");
    await expect(page.getByRole("alert")).toContainText("the last change was lost");
    await expect(names).toHaveText([MARKUP, "Celeste", "Hades"]);

    await field.fill("");
    await add("Portal 2");
    await expect(names).toHaveText(["Portal 2", MARKUP, "Celeste", "Hades"]);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});

test("a cover from another site is shown, and one that fails gives way to the name", async ({ page }) => {
  const image = `<svg xmlns="http://www.w3.org/2000/svg" width="3" height="4"/>`;
  await page.route("https://covers.example/**", (route) =>
    route.request().url().includes("missing") ? route.abort() : route.fulfill({ contentType: "image/svg+xml", body: image }));
  const add = async (name, cover) => {
    await (await nameField(page)).fill(name);
    await page.getByLabel("Cover link").fill(cover);
    await page.getByRole("button", { name: "Add game" }).click();
  };
  const tile = (name) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });

  await page.goto("/");
  await add("Hades", "https://covers.example/hades.svg");
  await add("Celeste", "https://covers.example/missing cover.jpg?a=1&b='2'");

  const box = (name) => tile(name).locator(".cover").boundingBox();
  await expect(tile("Celeste").locator("img")).toHaveCount(0);
  await expect(tile("Celeste").locator(".cover")).toHaveText("Celeste");
  await expect.poll(() => tile("Hades").locator("img").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  // Both have come to rest by then.
  await expect(async () => {
    const [shown, replaced] = [await box("Hades"), await box("Celeste")];
    expect(replaced.width).toBeCloseTo(shown.width, 0);
    expect(replaced.height).toBeCloseTo(shown.height, 0);
  }).toPass();
});

test.describe("statuses", () => {
  test.use({ hasTouch: true });

  test("a status is changed by keyboard, mouse and touch, and the focus is never lost", async ({ page }) => {
    const names = page.getByRole("list", { name: "Library" }).getByRole("heading");
    const status = (name) => page.getByRole("button", { name: `Status of ${name}` });
    const choice = (name) => page.getByRole("group", { name: `Status of ${name}` });
    const filter = (name) => page.getByRole("navigation").getByRole("button", { name });

    await page.goto("/");
    await addByHand(page, "Hades", "Celeste", "Portal");
    await filter("Want to play 3").click();

    await status("Celeste").press("Enter");
    await expect(choice("Celeste").getByRole("button", { name: "Want to play" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(choice("Celeste")).toBeHidden();
    await expect(status("Celeste")).toBeFocused();

    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(names).toHaveText(["Portal", "Hades"]);
    await expect(page.getByRole("status")).toHaveText("Moved Celeste to Playing");
    await expect(status("Hades")).toBeFocused();

    await filter("All 3").click();
    await status("Hades").click();
    await choice("Hades").getByRole("button", { name: "On hold" }).click();
    await expect(choice("Hades")).toBeHidden();
    await expect(status("Hades")).toHaveText("On hold");
    await expect(status("Hades")).toBeFocused();

    await status("Portal").tap();
    await choice("Portal").getByRole("button", { name: "Dropped" }).tap();
    await expect(status("Portal")).toHaveText("Dropped");
    await expect(filter("Dropped 1")).toBeVisible();

    await page.reload();
    await expect(status("Celeste")).toHaveText("Playing");
  });
});

test("on a phone the navigation is folded away, and everything is done with a finger", async ({ browser, browserName }) => {
  const page = await browser.newPage(phone(browserName));
  const views = page.getByRole("button", { name: /^All/ });
  const filter = (name) => page.getByRole("navigation").getByRole("button", { name });
  await page.goto("/");
  await addByHand(page, "Hades", "Celeste");

  await page.getByRole("button", { name: "Open Hades" }).tap();
  const card = page.getByRole("dialog", { name: "Hades" });
  await card.getByRole("button", { name: "Playing" }).tap();
  await card.getByRole("radio", { name: "9", exact: true }).tap();
  await card.getByRole("button", { name: "Close" }).tap();
  await expect(card).toHaveCount(0);

  await expect(filter("Playing 1")).toBeHidden();
  await views.tap();
  await filter("Playing 1").tap();
  await expect(filter("Want to play 1")).toBeHidden();
  await expect(page.getByRole("list", { name: "Library" }).getByRole("heading")).toHaveText(["Hades"]);
  await expect(page.getByRole("button", { name: /^Playing 1/ })).toBeInViewport();
  // Nothing sticks out to the side, not even where a page is as narrow as WCAG asks for.
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.close();
});

/** Lets the test set `crashNext`: from the next event on, this client traps on every call, as it does after a real trap. */
function makeCrashable() {
  const Instance = WebAssembly.Instance;
  WebAssembly.Instance = function (...args) {
    const { exports } = new Instance(...args);
    let dead = false;
    const gl_send = (session, at, length) => {
      dead ||= window.crashNext;
      window.crashNext = false;
      // The module traps on a session it never opened.
      return exports.gl_send(dead ? 12345n : session, at, length);
    };
    return { exports: { ...exports, gl_send } };
  };
}
