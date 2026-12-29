import { expect, test } from "@playwright/test";
import { atRest, wallAtTop } from "./at-rest.js";
import { addByHand } from "./by-hand.js";
import { sortBy, sortedBy } from "./lists.js";
import { phone } from "./phone.js";

// Everything is on screen, so that the mouse can reach it. The tests that are about scrolling have a smaller screen.
test.use({ viewport: { width: 1000, height: 2400 } });

const library = (page) => page.getByRole("list", { name: "Library" });
const names = (page) => library(page).getByRole("heading");
const tile = (page, name) => library(page).getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });
const handle = (page, name) => page.getByRole("button", { name: `Move ${name}`, exact: true });
const said = (page) => page.getByRole("status");

/** The newest game first, in the manual order. */
async function start(page, ...added) {
  await page.goto("/");
  await addByHand(page, ...added);
  await sortBy(page, "Manual");
  await wallAtTop(page);
  await atRest(page);
}

async function pointIn(page, name, x = 0.5, y = 0.5) {
  const box = await tile(page, name).boundingBox();
  return [box.x + box.width * x, box.y + box.height * y];
}

/** Drags a tile with the mouse to a point inside another one, and lets go unless told to hold on. */
async function drag(page, name, target, at = 0.5, { hold = false } = {}) {
  await page.mouse.move(...await pointIn(page, name, 0.5, 0.3));
  await page.mouse.down();
  await page.mouse.move(...await pointIn(page, target, at, 0.3), { steps: 15 });
  // Sortable looks where the pointer is every 50 ms.
  await page.waitForTimeout(150);
  if (!hold) await page.mouse.up();
}

/** A finger, through the browser's own input, so that the browser decides between a scroll, a tap and a drag. */
async function finger(page) {
  const client = await page.context().newCDPSession(page);
  const touch = (type, ...point) => client.send("Input.dispatchTouchEvent", { type, touchPoints: point.length ? [{ x: point[0], y: point[1] }] : [] });
  let at;
  return {
    down: (x, y) => touch("touchStart", ...(at = [x, y])),
    async move(x, y) {
      const [fromX, fromY] = at;
      for (let step = 1; step <= 10; step++) {
        await touch("touchMove", fromX + (x - fromX) * step / 10, fromY + (y - fromY) * step / 10);
        await page.waitForTimeout(16);
      }
      at = [x, y];
    },
    up: () => touch("touchEnd"),
  };
}

test("a sort is chosen by keyboard and mouse, and is there after a reload together with the manual order", async ({ page }) => {
  await start(page, "Portal", "Celeste", "Hades");
  await drag(page, "Portal", "Hades");
  await expect(names(page)).toHaveText(["Portal", "Hades", "Celeste"]);

  await sortBy(page, "Title");
  await expect(page.getByRole("group", { name: "Sort by" })).toBeHidden();
  await expect(names(page)).toHaveText(["Celeste", "Hades", "Portal"]);
  await expect(page.getByRole("button", { name: /^Move/ })).toHaveCount(0);
  await page.reload();
  await expect(sortedBy(page, "Title")).toBeVisible();
  await expect(names(page)).toHaveText(["Celeste", "Hades", "Portal"]);

  await sortedBy(page, "Title").press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: "Manual" })).toBeFocused();
  await expect(names(page)).toHaveText(["Portal", "Hades", "Celeste"]);
  await page.keyboard.press("Escape");
  await expect(sortedBy(page, "Manual")).toBeFocused();
});

test("a game is dragged by its cover with the mouse, stays the same element, and its card does not open", async ({ page }) => {
  await start(page, "One", "Two", "Three", "Four");
  const element = await tile(page, "Four").elementHandle();
  await drag(page, "Four", "Two");
  await expect(names(page)).toHaveText(["Three", "Two", "Four", "One"]);
  await expect(said(page)).toHaveText("Four is now 3 of 4");
  expect(await element.evaluate((node) => node === document.querySelectorAll("#library > li")[2])).toBe(true);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(library(page).getByRole("listitem")).toHaveCount(4);

  await page.getByRole("button", { name: "Open Four" }).press("Enter");
  await expect(page.getByRole("dialog", { name: "Four" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open One" }).click();
  await expect(page.getByRole("dialog", { name: "One" })).toBeVisible();
});

test("a finger drags a game after a short hold; without it the page scrolls and a tap opens the card, and at the edge the page scrolls along", async ({ browser, browserName }) => {
  test.skip(browserName !== "chromium", "No other browser lets a test touch the screen the way a finger does");
  const page = await browser.newPage(phone(browserName, { width: 400, height: 700 }));
  // Enough of them for a page to scroll through.
  const added = ["One", "Two", ...Array.from({ length: 16 }, (_, at) => `Game ${at + 3}`)];
  await start(page, ...added);
  /** Scrolls until the grid starts this far below the top of the screen. Returns where the page is then. */
  const gridAt = (top) => library(page).evaluate((list, top) => {
    scrollTo(0, scrollY + list.getBoundingClientRect().top - top);
    return scrollY;
  }, top);
  const scrolled = () => page.evaluate(() => scrollY);
  const first = await gridAt(150);
  const touch = await finger(page);
  const order = added.toReversed();
  const onScreen = async () => {
    for (const name of order) {
      const [x, y] = await pointIn(page, name);
      if (y > 250 && y < 600) return [name, x, y];
    }
  };

  const [name, x, y] = await onScreen();
  await touch.down(x, y);
  await touch.move(x, y - 200);
  await touch.up();
  await expect.poll(scrolled).toBeGreaterThan(first + 100);
  await expect(names(page)).toHaveText(order);

  await handle(page, name).scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: `Open ${name}` }).tap();
  await page.getByRole("dialog", { name }).getByRole("button", { name: "Close" }).tap();

  await tile(page, "Two").scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const before = await scrolled();
  await touch.down(...await pointIn(page, "Two"));
  await page.waitForTimeout(350);
  await touch.move(...await pointIn(page, "One"));
  await page.waitForTimeout(150);
  await touch.up();
  await expect(names(page)).toHaveText([...order.slice(0, -2), "One", "Two"]);
  expect(await scrolled()).toBe(before);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const last = await gridAt(250);
  const [held, heldX, heldY] = await onScreen();
  await touch.down(heldX, heldY);
  await page.waitForTimeout(350);
  await touch.move(heldX, 690);
  await expect.poll(scrolled).toBeGreaterThan(last + 150);
  // Off the edge and off the bar with the last message.
  await touch.move(heldX, 400);
  await page.waitForTimeout(150);
  await touch.up();
  await expect(said(page)).toContainText(`${held} is now`);
  await page.close();
});

test("the keyboard moves a game, says where it is now, and stays with it", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  const added = Array.from({ length: 30 }, (_, at) => `Game ${at + 1}`);
  await start(page, ...added);
  const button = handle(page, "Game 30");
  await button.focus();
  await page.keyboard.press("ArrowRight");
  await expect(said(page)).toHaveText("Game 30 is now 2 of 30");
  await page.keyboard.press("ArrowDown");
  await expect(said(page)).toHaveText("Game 30 is now 3 of 30");
  await page.keyboard.press("ArrowLeft");
  await expect(said(page)).toHaveText("Game 30 is now 2 of 30");
  await page.keyboard.press("End");
  await expect(names(page).last()).toHaveText("Game 30");
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport();

  await page.keyboard.press("Enter");
  const choice = page.getByRole("group", { name: "Move Game 30" });
  await choice.getByRole("button", { name: "First" }).press("Enter");
  await expect(names(page).first()).toHaveText("Game 30");
  await expect(choice).toBeHidden();
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport();
});

test("a drag goes on when another tab saves, and both changes are there in the end", async ({ context }) => {
  const [one, two] = [await context.newPage(), await context.newPage()];
  await start(one, "One", "Two", "Three", "Four");
  await two.goto("/");
  await drag(one, "Four", "Two", 0.5, { hold: true });
  await two.getByRole("button", { name: "Remove Three" }).click();
  await handle(two, "One").press("Home");
  await expect(names(two)).toHaveText(["One", "Four", "Two"]);
  await expect(one.locator("#library > li:not(.sortable-drag)")).toHaveCount(4);
  await one.mouse.up();
  for (const page of [one, two]) await expect(names(page)).toHaveText(["One", "Two", "Four"]);
  await handle(two, "Four").press("Home");
  await expect(names(one)).toHaveText(["Four", "One", "Two"]);
});

/** Tiles of different sizes, as in a wall of covers. Not through the style sheet, which must not matter here. */
const wall = (page) => page.evaluate(() => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    #library { display: grid; grid-template-columns: repeat(6, 1fr); }
    #library > li { grid-column: span 2; height: 300px; overflow: hidden; }
    #library > li:nth-child(5n + 1) { grid-column: span 4; }
    #library > li:nth-child(5n + 4) { grid-column: span 6; height: 200px; }`);
  document.adoptedStyleSheets.push(sheet);
});

test("in a wall of uneven tiles a game goes to where the pointer is and settles there", async ({ page }) => {
  await start(page, "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight");
  await wall(page);
  await wallAtTop(page);
  const order = async () => (await names(page).allTextContents()).join(" ");
  for (const [name, target] of [["Eight", "Four"], ["Two", "Six"], ["Five", "One"], ["Three", "Seven"], ["Seven", "Six"]]) {
    const before = await order();
    await drag(page, name, target, 0.5, { hold: true });
    const held = () => page.evaluate(() => [...document.querySelectorAll("#library > li:not(.sortable-drag)")].map((li) => li.dataset.id).join(" "));
    // The tiles that made way have come to rest.
    await page.waitForTimeout(300);
    const settled = await held();
    for (let look = 0; look < 6; look++) {
      await page.waitForTimeout(70);
      expect(await held(), `${name} over ${target}`).toBe(settled);
    }
    await page.mouse.up();
    expect(await order()).not.toBe(before);
    expect((await order()).split(" ").sort()).toEqual(before.split(" ").sort());
  }
});
